"""Heile kjøpet i nettlesar mot ein lokal server.
Treng repoet fredheim-butikk-server ved sida av dette, med `npm install` køyrt. Køyr: python3 test/server_test.py"""
import json, os, pathlib, shutil, signal, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright

ROT = pathlib.Path(__file__).resolve().parent.parent
SRV = pathlib.Path(os.environ.get('SERVER_REPO', ROT.parent / 'fredheim-butikk-server'))
API, WEB = 'http://localhost:8787', 'http://localhost:8766'
tmp = pathlib.Path(tempfile.mkdtemp()); (tmp / 'web').mkdir()
env = {**os.environ, 'CI': '1', 'WRANGLER_SEND_METRICS': 'false'}
prosessar = []


def start(cmd, **k):
    p = subprocess.Popen(cmd, stdout=open(tmp / 'logg.txt', 'a'), stderr=subprocess.STDOUT, start_new_session=True, **k); prosessar.append(p)


def http(metode, sti, data=None):
    r = urllib.request.Request(API + '/api/' + sti, method=metode, data=json.dumps(data).encode() if data is not None else None,
                               headers={'Authorization': 'Bearer lokal-admin', 'Content-Type': 'application/json'})
    return json.load(urllib.request.build_opener(urllib.request.ProxyHandler({})).open(r, timeout=5))


def pakke(produkt, gram=None):
    return http('POST', 'admin/pakke', {'produkt': produkt, 'gram': gram, 'pakka': '2026-11-18', 'best_for': '2099-01-01', 'parti': 'B2611'})


try:
    subprocess.run([sys.executable, 'build.py', str(tmp / 'web/index.html')], cwd=ROT, env={**env, 'FH_API': API}, check=True)
    (tmp / 'nokkel').write_text('HMAC_NOKKEL=lokal-hmac\nADMIN_NOKKEL=lokal-admin\n')
    subprocess.run(['npx', 'wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', str(tmp / 'db')], cwd=SRV, env=env, check=True, stdout=subprocess.DEVNULL)
    start(['npx', 'wrangler', 'dev', '--port', '8787', '--persist-to', str(tmp / 'db'), '--env-file', str(tmp / 'nokkel'),
           '--var', f'OPPHAV:{WEB}', '--var', f'BUTIKK_URL:{WEB}/'], cwd=SRV, env=env)
    start([sys.executable, '-m', 'http.server', '8766', '-d', str(tmp / 'web')])
    for _ in range(60):
        try: http('GET', 'admin/lager'); break
        except Exception: time.sleep(.5)
    else: sys.exit('Serveren starta ikkje:\n' + (tmp / 'logg.txt').read_text())

    with sync_playwright() as p:
        x = pathlib.Path('/opt/pw-browsers/chromium')
        b = p.chromium.launch(**({'executable_path': str(x)} if x.exists() else {}))
        feil = []

        def ny():
            g = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2).new_page()
            g.on('pageerror', lambda e: feil.append(str(e))); g.goto(WEB + '/'); return g

        def tekst(g, s): return ' '.join(g.inner_text(s).split())

        def skann(g, url, n=None):
            g.evaluate('u => { location.hash = u.split("#")[1] }', url)
            if n is not None: g.wait_for_function(f"document.querySelectorAll('#linjer li').length === {n}")

        def toast(g, t):  # tømmer etterpå, så neste sjekk ikkje ser den gamle meldinga
            g.wait_for_function('t => document.querySelector("#toast").textContent.includes(t)', arg=t)
            g.evaluate('document.querySelector("#toast").textContent = ""')

        deig, kasse = pakke('deig', 512), pakke('familie')
        mjolk, egg = http('GET', 'admin/hyllekode/mjolk'), http('GET', 'admin/hyllekode/egg12')
        a, c = ny(), ny()

        skann(a, deig['url'], 1); skann(a, deig['url']); toast(a, 'ligg alt i korga')
        skann(a, kasse['url'], 2); skann(a, egg['url'], 3); a.click('[data-pluss="2"]')
        skann(a, mjolk['url']); a.wait_for_selector('#pantDlg[open]'); a.click('#medPant'); a.wait_for_function("document.querySelectorAll('#linjer li').length === 5")
        assert tekst(a, '#sum') == '3 197 kr', tekst(a, '#sum')  # 112 + 2890 + 130 + 45 + 20
        a.wait_for_timeout(2700); a.screenshot(path='/tmp/s_korg.png', full_page=True)
        print('OK  korg med pris frå serveren')

        a.click('#betal'); a.wait_for_selector('#vipps[open]'); assert '3 197 kr' in tekst(a, '#vippsSum'); a.screenshot(path='/tmp/s_betal.png')
        skann(c, deig['url'], 1); c.click('#betal'); toast(c, 'nokon andre'); print('OK  andre kunde får beskjed om at pakken er oppteken')

        a.reload(); a.wait_for_selector('#vipps[open]'); print('OK  omlasting held fram med same ordre')
        a.click('#avbryt'); a.wait_for_function("!document.querySelector('#betal').disabled")
        c.click('#betal'); c.wait_for_selector('#vipps[open]'); print('OK  avbryt frigjer pakken')
        c.click('#godkjenn'); c.wait_for_selector('#takk:not([hidden])')
        assert tekst(c, '#kvfot').startswith('Sum 112 kr'), tekst(c, '#kvfot')
        a.click('#betal'); toast(a, 'teken ut av korga'); assert a.locator('#linjer li').count() == 4; print('OK  seld pakke går ut av korga')

        http('POST', 'admin/produkt/egg12', {'pris_ore': 8000}); a.click('#betal'); toast(a, 'pris er endra')
        assert tekst(a, '#sum') == '3 115 kr', tekst(a, '#sum'); print('OK  endra pris blir vist før betaling')  # 2890 + 160 + 45 + 20

        # Svaret forsvinn etter at ordren er laga. Nytt trykk skal gi same ordre.
        a.route('**/api/ordre', lambda r: (r.fetch(), r.abort())); a.click('#betal'); toast(a, 'Får ikkje kontakt'); a.unroute('**/api/ordre')
        a.click('#betal'); a.wait_for_selector('#vipps[open]'); print('OK  nytt forsøk etter nettbrot')
        # Same, men korga blir endra imellom
        a.click('#avbryt'); a.wait_for_function("!document.querySelector('#betal').disabled")
        a.route('**/api/ordre', lambda r: (r.fetch(), r.abort())); a.click('#betal'); toast(a, 'Får ikkje kontakt'); a.unroute('**/api/ordre')
        a.click('[data-minus="1"]'); a.click('#betal'); a.wait_for_selector('#vipps[open]'); print('OK  endra korg etter nettbrot')
        a.click('#godkjenn'); a.wait_for_selector('#takk:not([hidden])'); a.screenshot(path='/tmp/s_kvittering.png', full_page=True)
        assert '3 035 kr' in tekst(a, '#kvfot'), tekst(a, '#kvfot')
        assert a.evaluate("JSON.parse(localStorage.fh_korg2).length") == 0

        skann(a, WEB + '/#v=F2.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAA'); toast(a, 'Ukjend eller endra kode')
        skann(a, WEB + '/#v=F1.P1001.deig.512.1.181126.B2611.aa'); toast(a, 'gammal testetikett'); print('OK  falske og gamle kodar')
        c.click('#nyHandel'); pakke('deig', 700); c.click('#skann'); c.click('#opneTest2'); c.wait_for_selector('#testliste [data-test]')
        n = c.locator('#testliste [data-test]').count(); assert n >= 5, n; print('OK  testvarer frå serveren')

        lager = {h['id']: h['lager'] for h in http('GET', 'admin/lager')['hylle']}
        sal = http('GET', 'admin/sal')['linjer']; assert len(sal) == 5 and sum(l['sum_ore'] for l in sal) == 11200 + 303500, sal
        assert not feil, feil

        # Sidene vi brukar sjølve, med serveradressa bytt til den lokale
        shutil.copytree(ROT / 'etikettar', tmp / 'web/etikettar'); shutil.copytree(ROT / 'src', tmp / 'web/src'); shutil.copy(ROT / 'lager.html', tmp / 'web')
        sj = tmp / 'web/etikettar/server.js'; sj.write_text(sj.read_text().replace('https://fredheim-butikk-server.dskorge.workers.dev', API))
        subprocess.run([sys.executable, 'build.py', str(tmp / 'web/server.html')], cwd=ROT, env={**env, 'FH_API': API}, check=True)
        g = ny(); g.goto(WEB + '/lager.html'); g.fill('#nokkel', 'feil'); g.click('#inn button'); toast(g, 'Feil nøkkel')
        g.fill('#nokkel', 'lokal-admin'); g.click('#inn button'); g.wait_for_selector('#alt:not([hidden])')
        g.click('[data-hylle=egg30][data-n="10"]'); toast(g, 'no 10'); g.click('[data-hylle=egg30][data-n="-1"]'); toast(g, 'no 9')
        def deiglager(): return [x for x in http('GET', 'admin/lager')['pakkar'] if x['produkt_id'] == 'deig']
        n = len(deiglager()); assert n
        g.click('#kjot details[data-p=deig] summary'); g.locator('#kjot details[data-p=deig] [data-s=svinn]').first.click(); toast_ = g.locator('#toast button'); toast_.wait_for()
        assert len(deiglager()) == n - 1; toast_.click(); g.wait_for_function("document.querySelector('#toast').textContent.includes('tilbake')"); assert len(deiglager()) == n
        g.fill('#p_egg30', '155'); g.click('form[data-id=egg30] button'); toast(g, '155 kr'); g.wait_for_timeout(300)
        g.screenshot(path='/tmp/s_lager.png', full_page=True); print('OK  lagersida: innlogging, telling, svinn med angre, pris')

        g.goto(WEB + '/etikettar/skrivar.html'); g.wait_for_selector('body[data-klar="1"]'); assert 'innlogga' in g.inner_text('#srvTekst')
        g.select_option('#produkt', 'morbrad'); g.fill('#kgPris', '549'); g.fill('#gram', '1035')
        for k, v in dict(pKode='B2701', pRef='2701-1', pSlakta='2026-12-01', pFryst='2026-12-20', pBest='2027-12-20').items(): g.fill('#' + k, v)
        g.fill('#kopiar', '2'); g.click('#skriv'); g.wait_for_function("document.querySelectorAll('#ko [data-fjern]').length === 2")
        def mor(): return [x for x in http('GET', 'admin/lager')['pakkar'] if x['produkt_id'] == 'morbrad']
        m = mor(); assert len(m) == 2 and m[0]['pris_ore'] == 56800 and json.loads(m[0]['detaljar'])['ref'] == '2701-1', m
        g.click('[data-fjern="0"]'); g.wait_for_function("document.querySelectorAll('#ko [data-fjern]').length === 1"); assert len(mor()) == 1
        # Nettbrot, så endra vekt: den første pakken skal ikkje liggje att
        g.fill('#kopiar', '1'); g.fill('#gram', '500'); g.route('**/api/admin/pakke', lambda r: (r.fetch(), r.abort())); g.click('#skriv')
        g.wait_for_function("document.querySelector('#melding').textContent.includes('Får ikkje kontakt')"); g.unroute('**/api/admin/pakke'); assert len(mor()) == 2
        g.fill('#gram', '600'); g.click('#skriv'); g.wait_for_function("document.querySelectorAll('#ko [data-fjern]').length === 2")
        assert sorted(x['gram'] for x in mor()) == [600, 1035], mor(); g.wait_for_timeout(500)
        g.screenshot(path='/tmp/s_stasjon.png', full_page=True)
        kode = g.evaluate("JSON.parse(localStorage.fhe_ko)[0].d.kode")
        c.goto(WEB + '/#v=' + kode.split('#v=')[1]); c.reload(); c.wait_for_function("document.querySelector('#linjer').textContent.includes('Mørbrad')"); print('OK  etikettstasjonen registrerer pakkar, og koden kan kjøpast')

        g.goto(WEB + '/etikettar/eggplakat.html'); g.wait_for_selector('body[data-klar="1"]')
        assert 'frå butikkserveren' in g.inner_text('#kjelde') and '155 kr' in g.inner_text('#plakat').replace('\xa0', ' '), g.inner_text('#plakat')
        g.screenshot(path='/tmp/s_plakat.png', full_page=True); print('OK  eggplakaten hentar pris og kode frå serveren')
        assert not feil, feil
        print('ALT OK'); b.close()
finally:
    for p in prosessar: os.killpg(p.pid, signal.SIGTERM)
    shutil.rmtree(tmp, ignore_errors=True)
