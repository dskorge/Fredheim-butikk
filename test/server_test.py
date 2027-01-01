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
            g.set_default_timeout(10000); g.on('pageerror', lambda e: feil.append(str(e))); g.goto(WEB + '/'); return g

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
        c.reload(); skann(c, kode); c.wait_for_function("document.querySelector('#linjer').textContent.includes('Mørbrad')"); print('OK  etikettstasjonen registrerer pakkar, og koden kan kjøpast')

        # Angre, prisoversikt og gåvekort
        d, k30 = ny(), http('GET', 'admin/hyllekode/egg30'); ko = pakke('deig', 800)
        skann(d, ko['url'], 1); assert 'Kjøtdeig 0,800 kg' in tekst(d, '#toast') and '175 kr' in tekst(d, '#toast'), tekst(d, '#toast')
        d.wait_for_timeout(300); d.screenshot(path='/tmp/s_angre.png')
        d.click('#angre'); d.wait_for_selector('#tom:not([hidden])'); toast(d, 'teken ut att')
        skann(d, k30['url'], 1); skann(d, mjolk['url']); d.click('#medPant'); d.wait_for_function("document.querySelectorAll('#linjer li').length === 3")
        d.click('#angre'); d.wait_for_function("document.querySelectorAll('#linjer li').length === 1")
        skann(d, k30['url']); toast(d, 'Egg'); assert d.inner_text('.tal span') == '2'; skann(d, k30['url']); d.wait_for_selector('#angre'); d.click('#angre'); assert d.inner_text('.tal span') == '2'
        print('OK  Angre tek bort berre siste skanning')
        d.click('#fylt a[href="#varer"]'); d.wait_for_selector('.vl li'); v = tekst(d, '#vareliste'); assert 'Kjøtdeig' in v and '219 kr/kg' in v and '155 kr' in v, v
        assert 'Gåvekort' not in v and not d.is_visible('#botn'); d.screenshot(path='/tmp/s_varer.png', full_page=True); d.click('#varer .btn.solid'); print('OK  varer og prisar')

        e = ny(); e.click('#tom [data-gave]'); e.click('[data-belop="1500"]'); e.wait_for_function("document.querySelector('#gaveHint').textContent.includes('Halv kasse') || document.querySelector('#gaveHint').textContent === ''")
        e.fill('#gaveBelop', '50'); e.click('#gaveOk'); assert '100 og 5' in tekst(e, '#gaveHint'); e.fill('#gaveBelop', '400'); e.screenshot(path='/tmp/s_gave.png')
        e.click('#gaveOk'); e.wait_for_function("document.querySelectorAll('#linjer li').length === 1"); e.click('#betal'); e.wait_for_selector('#vipps[open]'); assert '400 kr' in tekst(e, '#vippsSum')
        e.click('#godkjenn'); e.wait_for_selector('.gk'); lenkje = e.get_attribute('[data-del]', 'data-del'); assert '~G' in lenkje; e.screenshot(path='/tmp/s_gkv.png', full_page=True)
        assert e.evaluate("JSON.parse(localStorage.fh_korg2).length") == 0
        e.click('#nyHandel'); e.click('#siste'); e.wait_for_selector('.gk'); print('OK  kjøp av digitalt gåvekort, og kvitteringa kan hentast att')

        skann(d, lenkje); toast(d, 'Gåvekort på 400 kr'); skann(d, lenkje); toast(d, 'alt lagt til')  # korga: 2 brett à 155
        assert tekst(d, '#sum') == '0 kr' and 'Betal med gåvekort' in tekst(d, '#betal'), tekst(d, '#botn')
        skann(d, ko['url'], 2); assert tekst(d, '#sum') == '85 kr', tekst(d, '#sum'); d.wait_for_timeout(300); d.screenshot(path='/tmp/s_gkkorg.png', full_page=True)
        # Same kort på ein annan telefon imellom: saldoen er endra
        e.click('#nyHandel'); skann(e, lenkje); toast(e, 'Gåvekort på'); skann(e, egg['url'], 1); e.click('#betal'); e.wait_for_selector('#takk:not([hidden])'); assert 'Att på kortet: 320 kr' in tekst(e, '#kvfot'), tekst(e, '#kvfot')
        d.click('#betal'); toast(d, 'Sjå over summen'); assert tekst(d, '#sum') == '165 kr', tekst(d, '#sum')
        d.click('#betal'); d.wait_for_selector('#vipps[open]'); assert '165 kr' in tekst(d, '#vippsSum'); d.click('#avbryt'); d.wait_for_function("!document.querySelector('#betal').disabled")
        d.click('#betal'); d.wait_for_selector('#vipps[open]'); d.click('#godkjenn'); d.wait_for_selector('#takk:not([hidden])')
        t = tekst(d, '#kvfot'); assert 'Sum 485 kr' in t and '320 kr' in t and 'Betalt med Vipps 165 kr' in t, t; d.screenshot(path='/tmp/s_gkbruk.png', full_page=True)
        d.click('#nyHandel'); skann(d, lenkje); toast(d, 'brukt opp'); print('OK  bruk av gåvekort, endra saldo, avbryt og oppbrukt')

        # Fysisk kort: éin QR-kode, pin på kvitteringa. Sjekke saldo utan å handle, og bruke berre litt av kortet
        def pin(x, p): x.wait_for_selector('#pinDlg[open]'); x.fill('#pin', p); x.click('#pinOk')
        l2 = http('POST', 'admin/gavekort', {'antal': 1})['kort'][0]; s = ny(); s.click('#sjekkSaldo'); assert 'gåvekortet' in tekst(s, '#skTittel')
        skann(s, l2['url']); toast(s, 'ikkje betalt enno'); skann(s, egg['url']); toast(s, 'ikkje eit gåvekort'); assert s.locator('#linjer li').count() == 0
        s.click('#ferdig'); skann(s, l2['url']); s.wait_for_selector('#gaveDlg[open]'); assert 'eitt år' in tekst(s, '#gaveTekst'); s.fill('#gaveBelop', '300'); s.click('#gaveOk'); s.click('#betal'); s.click('#godkjenn'); s.wait_for_selector('.gk-pin')
        PIN = tekst(s, '.gk-pin'); assert len(PIN) == 4 and 'kode ' + PIN in tekst(s, '#kvlinjer'); s.screenshot(path='/tmp/s_pinkv.png', full_page=True); s.click('#nyHandel')
        FEIL = str((int(PIN) + 1) % 10000).zfill(4)
        s.click('#sjekkSaldo'); skann(s, l2['url']); pin(s, '12'); assert 'fire siffer' in tekst(s, '#pinHint'); s.fill('#pin', FEIL); s.click('#pinOk'); s.wait_for_function("document.querySelector('#pinHint').textContent.includes('4 forsøk att')"); s.screenshot(path='/tmp/s_pin.png')
        pin(s, PIN); s.wait_for_selector('#saldoDlg[open]'); assert tekst(s, '#saldoSum') == '300 kr' and not s.is_visible('#skannar'), tekst(s, '#saldoDlg')
        s.click('#saldoLukk'); assert s.locator('.gk-rad').count() == 0
        s.click('#sjekkSaldo'); skann(s, l2['url']); pin(s, PIN); s.click('#saldoBruk'); s.wait_for_selector('.gk-rad'); skann(s, egg['url']); toast(s, 'Egg, 12')  # 80 kr
        assert 'med gåvekort' in tekst(s, '#betal'); s.click('[data-delkort]'); s.fill('#delBelop', '301'); s.click('#delOk'); assert 'frå 1 til 300 kr' in tekst(s, '#delHint')
        s.fill('#delBelop', '50'); s.click('#delOk'); assert tekst(s, '#sum') == '30 kr' and 'Brukar 50 kr · att på kortet: 250 kr' in tekst(s, '.gk-rad'), tekst(s, '.gk-rad')
        s.reload(); s.wait_for_selector('.gk-rad'); assert tekst(s, '#sum') == '30 kr'
        s.click('#betal'); s.wait_for_selector('#vipps[open]'); assert '30 kr' in tekst(s, '#vippsSum'); s.click('#godkjenn'); s.wait_for_selector('#takk:not([hidden])'); assert 'Att på kortet: 250 kr' in tekst(s, '#kvfot')
        s.click('#nyHandel'); skann(s, l2['url']); pin(s, PIN); s.wait_for_selector('.gk-rad'); e.click('#nyHandel'); skann(e, l2['url']); pin(e, PIN); e.wait_for_selector('.gk-rad'); skann(e, egg['url']); toast(e, 'Egg, 12'); e.click('#betal'); e.wait_for_selector('#takk:not([hidden])')
        s.reload(); toast(s, 'er oppdatert'); assert '170 kr' in tekst(s, '.gk-rad'), tekst(s, '.gk-rad')
        # Ein som berre har teke bilete av QR-koden, kjem ingen veg
        skann(d, l2['url'])
        for _ in range(5): pin(d, FEIL); d.wait_for_function("!document.querySelector('#pinOk').disabled")
        assert 'låst' in tekst(d, '#pinHint'), tekst(d, '#pinHint'); pin(d, PIN); d.wait_for_function("!document.querySelector('#pinOk').disabled"); assert 'låst' in tekst(d, '#pinHint'); d.click('#pinAvbryt')
        g.goto(WEB + '/etikettar/gavekort.html'); g.click('[data-opne]'); g.click(f'[data-pin="{PIN}"]'); assert g.inner_text(f'[data-pin="{PIN}"]') == PIN
        http('POST', f"admin/gavekort/{l2['nr']}/sperr", {}); print('OK  fysisk kort med pin, saldo, litt av kortet, låsing og opning')

        g.goto(WEB + '/etikettar/gavekort.html'); g.wait_for_selector('#lag:not([hidden])'); g.fill('#antal', '9')
        with g.expect_response(lambda r: r.url.endswith('/admin/gavekort') and r.request.method == 'POST') as svar: g.click('#nye')
        g.wait_for_function("document.querySelectorAll('.ark').length === 2"); g.screenshot(path='/tmp/s_gkark.png', full_page=True); g.pdf(path='/tmp/s_gkark.pdf', prefer_css_page_size=True, print_background=True)
        k = svar.value.json()['kort'][0]
        # Alle QR-kodane på arket skal kunne lesast, også med lesaren i butikksida
        g.add_script_tag(path=str(ROT / 'src/jsqr.min.js'))
        lesne = g.evaluate('''async () => { const ut = []; for (const s of document.querySelectorAll('.ark svg')) {
            const i = new Image(); i.src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(s)], { type: 'image/svg+xml' })); await i.decode();
            const c = document.createElement('canvas'); c.width = 1680; c.height = 2376; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, 1680, 2376); x.drawImage(i, 0, 0, 1680, 2376);
            for (let r = 0; r < 4; r++) for (let k = 0; k < 2; k++) { const d = x.getImageData(k * 840, r * 594, 840, 594), q = jsQR(d.data, 840, 594); if (q) ut.push(q.data); } } return ut; }''')
        assert sorted(lesne) == sorted(x['url'] for x in svar.value.json()['kort']), lesne
        skann(d, k['url']); d.wait_for_selector('#gaveDlg[open]'); d.click('[data-belop="500"]'); d.click('#gaveOk'); toast(d, 'Gåvekort')
        d.click('#betal'); d.wait_for_selector('#vipps[open]'); d.click('#godkjenn'); d.wait_for_selector('.gk-pin'); P2 = tekst(d, '.gk-pin')
        d.click('#nyHandel'); skann(d, k['url']); pin(d, P2); toast(d, 'Gåvekort på 500 kr'); print('OK  kort frå det utskrivne arket')
        g.reload(); g.wait_for_selector('[data-sperr]'); assert 'Uteståande: 500 kr på 1 kort' in tekst(g, '#melding'), tekst(g, '#melding')
        g.goto(WEB + '/lager.html'); g.wait_for_selector('#gave .stor'); t = tekst(g, '#sal'); assert '+ Selde gåvekort 1 200 kr' in t and '− Betalt med gåvekort 530 kr' in t, t; assert '500 kr' in tekst(g, '#gave')
        g.locator('#sal').screenshot(path='/tmp/s_sal.png')
        g.goto(WEB + '/etikettar/prisliste.html'); g.wait_for_selector('body[data-klar="1"]'); t = tekst(g, '#plakat'); assert 'Kjøtdeig' in t and '219 kr per kg' in t, t
        for x in g.locator('#val input').all(): x.check()
        g.locator('#plakat').screenshot(path='/tmp/s_prisliste.png'); print('OK  gåvekortliste, sal og prisliste til frysaren')

        g.goto(WEB + '/etikettar/eggplakat.html'); g.wait_for_selector('body[data-klar="1"]')
        assert 'frå butikkserveren' in g.inner_text('#kjelde') and '155 kr' in g.inner_text('#plakat').replace('\xa0', ' '), g.inner_text('#plakat')
        g.screenshot(path='/tmp/s_plakat.png', full_page=True); print('OK  eggplakaten hentar pris og kode frå serveren')
        assert not feil, feil
        print('ALT OK'); b.close()
finally:
    for p in prosessar: os.killpg(p.pid, signal.SIGTERM)
    shutil.rmtree(tmp, ignore_errors=True)
