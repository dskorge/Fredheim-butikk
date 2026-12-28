"""Lagar PDF-ane i utskrift/ og fortrykket i trykkfiler/ på nytt etter endring i malane.

Krev playwright, pypdf og Chrome. Køyr frå rota av repoet:
  python3 -m http.server 8765 &
  python3 etikettar/test/lag_utskrift.py
«blekk_proveark_A4.pdf» kjem frå etikettstasjonen og blir ikkje laga her.
"""
import os, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from pypdf import PdfWriter

E = Path(__file__).resolve().parents[1]
LOKAL, LIVE = 'http://localhost:8765/etikettar/', 'https://dskorge.github.io/Fredheim-butikk/'
U, T = E / 'utskrift', E / 'trykkfiler'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium'), args=['--no-sandbox'])
    pg = b.new_page()
    for side in ['testskjema', 'testark', 'eggplakat']:
        pg.goto(f'{LOKAL}{side}.html?base={LIVE}'); pg.wait_for_selector('body[data-klar="1"]')
        pg.pdf(path=U / f'{side}_A4.pdf', prefer_css_page_size=True, print_background=True)
    pg.goto(LOKAL + 'testark.html'); pg.wait_for_selector('body[data-klar="1"]')
    for fn, namn in [('kjot', 'kjot_100x70'), ('kasse', 'kjotkasse_100x150'), ('mjolk', 'mjolk_80x100')]:
        et = pg.evaluate("""async fn => { const E = window.FH_ETIKETT, css = await E.lastFontCss('fonts/');
          const d = {kjot: 'morbrad', kasse: 'kasse', mjolk: 'mjolk'}[fn];
          const r = E[fn](window.FH_TEST[d], {modus: 'trykk', utfall: 2, fontCss: css}); return {svg: r.svg, w: r.w, h: r.h}; }""", fn)
        (T / f'{namn}_trykk.svg').write_text(et['svg'])
        s2 = b.new_page(); s2.set_content(f"<style>@page{{size:{et['w']+4}mm {et['h']+4}mm;margin:0}}body{{margin:0;line-height:0}}svg{{display:block}}</style>{et['svg']}")
        s2.evaluate('document.fonts.ready'); s2.pdf(path=T / f'{namn}_trykk_2mm-utfall.pdf', prefer_css_page_size=True, print_background=True); s2.close()
    b.close()
w = PdfWriter()
for side in ['testskjema', 'testark', 'eggplakat']: w.append(U / f'{side}_A4.pdf')
w.write(U / 'testpakke_A4.pdf')
print('testpakke:', len(w.pages), 'sider')
