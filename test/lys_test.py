# Køyr: for i in 0 1 2 3; do python3 test/lys_test.py '#skann' $i & done; wait
# Falske kamera: berre eitt ope om gongen, lys meldt seint, valfritt kva kamera som har lys
from playwright.sync_api import sync_playwright
import sys, pathlib
ROT = str(pathlib.Path(__file__).resolve().parent.parent)
MOCK='''(cfg)=>{let open=0;window.log=[];
const kam=[['a','camera2 1, facing front'],['b','camera2 0, facing back'],['c','camera2 2, facing back'],['d','camera2 3, facing back']];
const mk=id=>{if(cfg.eitt&&open>0)throw new DOMException('','NotReadableError');open++;log.push('open '+id);
const c=document.createElement('canvas');c.width=640;c.height=480;const x=c.getContext('2d');setInterval(()=>{x.fillStyle='#080808';x.fillRect(0,0,640,480)},50);
const s=c.captureStream(20),t=s.getVideoTracks()[0],t0=Date.now();const st=t.stop.bind(t);let on=true;t.stop=()=>{if(on){on=false;open--}st()};
const kan=()=>cfg.lys.includes(id)&&Date.now()-t0>cfg.sein;
t.getCapabilities=()=>kan()?{torch:true}:{};t.getSettings=()=>({deviceId:id});
t.applyConstraints=async c=>{if(!kan())throw new DOMException('','OverconstrainedError');log.push('torch '+id+' '+c.advanced[0].torch)};return s};
Object.defineProperty(navigator,'mediaDevices',{value:{enumerateDevices:async()=>kam.map(([d,l])=>({deviceId:d,label:l,kind:'videoinput'})),
getUserMedia:async k=>mk(k.video.deviceId?k.video.deviceId.exact:cfg.start)}});delete window.BarcodeDetector}'''
ok=True
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium',args=['--no-sandbox'])
    for namn,cfg,lagra,forventa in [
      ('sein melding, eitt om gongen',dict(eitt=True,lys=['b'],sein=700,start='b'),None,'torch b true'),
      ('gammalt lagra kamera utan lys',dict(eitt=True,lys=['b'],sein=300,start='c'),'c','torch b true'),
      ('berre kamera 3 har lys',dict(eitt=True,lys=['d'],sein=300,start='b'),None,'torch d true'),
      ('ingen har lys',dict(eitt=True,lys=[],sein=0,start='b'),None,None)][int(sys.argv[2])::4]:
        g=b.new_page(viewport={'width':390,'height':844}); er=[]; g.on('pageerror',lambda e:er.append(str(e)))
        g.add_init_script(f'({MOCK})({__import__("json").dumps(cfg)})')
        if lagra: g.add_init_script("localStorage.setItem('fh_kam','\"%s\"')"%lagra)
        g.goto('file://'+ROT+'/index.html'); g.evaluate("document.querySelector(SEL).click()".replace('SEL',repr(sys.argv[1])))
        g.wait_for_timeout(8000); l=g.evaluate('log'); pa=g.get_attribute('#lys','aria-pressed'); m=g.inner_text('#morkt') if g.is_visible('#morkt') else ''
        good=(forventa in l and pa=='true') if forventa else (pa=='false' and 'Fekk ikkje' in m and l[-1]=='open b')
        if forventa is None: g.screenshot(path='/tmp/lys.png')
        ok&=good and not er; print('OK ' if good else 'FEIL',namn,l,pa,m,er); g.close()
print('ALT OK' if ok else 'FEIL')
