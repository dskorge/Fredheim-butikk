#!/usr/bin/env python3
"""Byggjer index.html frå src/: shell.html med logo, QR-bibliotek og app.js lagt inn."""
import html, os, sys
from pathlib import Path
s = Path('src')
out = (s / 'shell.html').read_text()
for key, f in [('__LOGO__', 'logo.svg'), ('__QR__', 'qr.min.js'), ('__JSQR__', 'jsqr.min.js'), ('__APP__', 'app.js')]:
    out = out.replace(key, (s / f).read_text().strip())
# Serveradresse, t.d. FH_API=https://fredheim-butikk.<konto>.workers.dev python3 build.py. Tom = prototype utan server.
out = out.replace('__API__', html.escape(os.environ.get('FH_API', '').rstrip('/')), 1)
ut = Path(sys.argv[1] if len(sys.argv) > 1 else 'index.html')
ut.write_text(out)
print(f'{ut}:', len(out), 'byte')
