(function () {
  'use strict';

  // ---------- Prisar (frå gardsbutikk-analysen og kjøtkasse-sida) ----------
  var MVA = 15;   // standard: matvarer. Andre varer får eigen sats med «mva» i PROD (t.d. 25 for kjølebag)
  var FLASKE = 20; // glasflaske: kjøpt éin gong, deretter byte tom mot full (ikkje pant, ingen kontantar tilbake, 15 % mva)
  var PROD = {
    deig:      { namn: 'Kjøtdeig',       kg: 219,  vekt: true,  tekst: 'Storfe frå garden, laus vekt' },
    familie:   { namn: 'Familiekasse',   pris: 2890, tekst: 'ca. 10 kg, blanda stykningsdelar' },
    halv:      { namn: 'Halv kasse',     pris: 1490, tekst: 'Halv familiekasse' },
    deigpakke: { namn: 'Kjøtdeigpakke',  pris: 1090, tekst: '5 kg · 218 kr/kg' },
    helg:      { namn: 'Helgepakke',     pris: 990,  tekst: 'ca. 2 kg · biff, entrecôte, ytrefilet' },
    egg12:     { namn: 'Egg, 12 stk',    pris: 65,   tekst: 'Frå eigne høner' },
    egg30:     { namn: 'Egg, brett 30',  pris: 150,  tekst: 'Frå eigne høner' },
    mjolk:     { namn: 'Heilmjølk 1 l',   pris: 45,   tekst: 'Pasteurisert, tappa på garden', pant: true },
    kjolebag:  { namn: 'Kjølebag 20 l',  pris: 179,  tekst: 'Held kjøtet kaldt på vegen heim', mva: 25 },
    // Stykningsdelar (laus vekt). Kiloprisen blir sett på etikettskrivaren og ligg i koden (kr), så kg er null her.
    morbrad:   { namn: 'Mørbrad',        kg: null, vekt: true, tekst: 'Storfe frå garden' },
    ytrefilet: { namn: 'Ytrefilet',      kg: null, vekt: true, tekst: 'Storfe frå garden' },
    entrecote: { namn: 'Entrecôte',      kg: null, vekt: true, tekst: 'Storfe frå garden' },
    flatbiff:  { namn: 'Flatbiff',       kg: null, vekt: true, tekst: 'Storfe frå garden' },
    rundstek:  { namn: 'Rundstek',       kg: null, vekt: true, tekst: 'Storfe frå garden' },
    hogrygg:   { namn: 'Høgrygg',        kg: null, vekt: true, tekst: 'Storfe frå garden' },
    bogstek:   { namn: 'Bogstek',        kg: null, vekt: true, tekst: 'Storfe frå garden' },
    grytekjot: { namn: 'Grytekjøt',      kg: null, vekt: true, tekst: 'Storfe frå garden' },
    karbonade: { namn: 'Karbonadedeig',  kg: null, vekt: true, tekst: 'Storfe frå garden' },
    suppekjot: { namn: 'Suppekjøt',      kg: null, vekt: true, tekst: 'Storfe frå garden' }
  };
  // Kilopris frå PROD. For stykningsdelar står kiloprisen berre på etiketten (koden har vekt og pris, ikkje kilopris).
  function kgPris(p) { return p.kg != null ? p.kg : null; }
  var HYLLE = ['egg12', 'egg30', 'mjolk', 'kjolebag'];
  // Demo-pakkar (det vekta og etikettskrivaren lagar i den ferdige løysinga)
  var PAKKAR = [
    { id: 'P1001', p: 'deig', g: 512 },
    { id: 'P1002', p: 'deig', g: 498 },
    { id: 'P1003', p: 'deig', g: 1006 },
    { id: 'P2001', p: 'familie', g: 0 },
    { id: 'P2002', p: 'halv', g: 0 },
    { id: 'P2003', p: 'deigpakke', g: 0 },
    { id: 'P2004', p: 'helg', g: 0 }
  ];
  var PAKKA = '181126', BESTFOR = '241126', PARTI = 'B2611';

  // ---------- Kode: F1.<pakke>.<produkt>.<gram>.<kr>.<dato>.<parti>.<sjekk> ----------
  // Prototype: enkel sjekksum. I den ferdige løysinga signerer Huben koden (HMAC) og sjekkar på serveren.
  function sjekk(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1296; return h.toString(36); }
  function pris(p, g) { return p.vekt ? Math.round(p.kg * g / 1000) : p.pris; }
  function lagKode(pk) {
    var p = PROD[pk.p];
    var s = ['F1', pk.id, pk.p, pk.g, pris(p, pk.g), PAKKA, PARTI].join('.');
    return s + '.' + sjekk(s);
  }
  function hylleKode(pid) { var s = 'F1.H.' + pid; return s + '.' + sjekk(s); }
  function base() { return location.href.split('#')[0]; }
  function url(kode) { return base() + '#v=' + encodeURIComponent(kode); }

  function lesKode(txt) {
    if (!txt) return null;
    var m = txt.match(/#v=([^&]+)/); if (m) txt = decodeURIComponent(m[1]);
    var d = txt.split('.'); if (d[0] !== 'F1') return null;
    var sig = d.pop(); if (sjekk(d.join('.')) !== sig) return { feil: 'Ukjend eller endra kode' };
    if (d[1] === 'H') { var hp = PROD[d[2]]; if (!hp) return null; return { hylle: true, pid: d[2], namn: hp.namn, kr: hp.pris, pant: !!hp.pant }; }
    var p = PROD[d[2]]; if (!p) return null;
    return { id: d[1], pid: d[2], namn: p.namn, g: +d[3], kr: +d[4], kg: kgPris(p), vekt: !!p.vekt, tekst: p.tekst, dato: d[5], parti: d[6] };
  }

  // ---------- Lagring ----------
  var mem = {};
  function hent(k, def) { try { var v = localStorage.getItem('fh_' + k); return v ? JSON.parse(v) : def; } catch (e) { return k in mem ? mem[k] : def; } }
  function lagre(k, v) { mem[k] = v; try { localStorage.setItem('fh_' + k, JSON.stringify(v)); } catch (e) {} }
  // Kvar pakke med eigen kode finst berre éin gong (eldre korger kunne ha fleire av same kode)
  var korg = hent('korg2', []).map(function (l) { if (l.id) l.n = 1; return l; });
  var seld = hent('seld2', []);
  // «lagra» er korga slik ho var før siste endring, så ei skanning kan angrast
  var lagra = JSON.stringify(korg), angreKorg = null;
  function gloymAngre() { angreKorg = null; if ($('#angre')) $('#toast').className = ''; }
  function lagreKorg() { gloymAngre(); lagra = JSON.stringify(korg); lagre('korg2', korg); }

  // ---------- Server ----------
  // Utan adresse går sida som prototype med F1-kodar. Med adresse eig serveren pris, lager og ordrar (F2-kodar).
  // Adressa blir sett når sida blir bygd (FH_API i build.py), aldri frå lenkja kunden opnar.
  var API = document.querySelector('meta[name="fh-api"]').content;
  if (API) korg = korg.filter(function (l) { return l.kode || l.gave; });
  function api(sti, data) {
    return fetch(API + '/api/' + sti, data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {})
      .catch(function () { throw { melding: 'Får ikkje kontakt med butikken. Sjekk nettet og prøv igjen.' }; })
      .then(function (r) {
        return r.json().catch(function () { throw { melding: 'Noko gjekk gale. Prøv igjen.' }; })
          .then(function (d) { if (!r.ok) throw d; return d; });
      });
  }
  function apiFeil(e) { toast(esc((e && e.melding) || 'Noko gjekk gale. Prøv igjen.'), true); }

  // ---------- Hjelparar ----------
  function kr(n) { return krDes(n); }
  function krDes(n) { var t = Number.isInteger(n) ? String(n) : n.toFixed(2); var d = t.split('.'); return d[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (d[1] ? ',' + d[1] : '') + ' kr'; }
  function vekt(g) { return (g / 1000).toFixed(3).replace('.', ',') + ' kg'; }
  function dato(d) { return d.slice(0, 2) + '.' + d.slice(2, 4) + '.20' + d.slice(4); }
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sum() { return korg.reduce(function (t, l) { return t + l.kr * (l.n || 1); }, 0); }
  // Mva per sats: [{ sats, kr }]. Satsen høyrer til vara, ikkje til handlekorga.
  function mvaSats(l) { var p = PROD[l.pid]; return p && p.mva != null ? p.mva : MVA; }
  function mva() {
    var s = {};
    korg.forEach(function (l) { if (l.gave) return; var m = l.mva != null ? l.mva : mvaSats(l); s[m] = (s[m] || 0) + l.kr * (l.n || 1); });
    return Object.keys(s).map(Number).sort(function (a, b) { return a - b; }).map(function (m) { return { sats: m, kr: Math.round(s[m] * m / (100 + m)) }; });
  }
  function antal() { return korg.reduce(function (t, l) { return l.pantLinje ? t : t + (l.n || 1); }, 0); }
  // Tal på pakkar av same vare (vektvarer ligg som éi linje per pakke)
  function talAv(pid) { return korg.reduce(function (t, l) { return l.pid === pid && !l.hylle && !l.pantLinje ? t + (l.n || 1) : t; }, 0); }
  function varer(n) { return n + (n === 1 ? ' vare' : ' varer'); }

  var toastT;
  function toast(html, feil, ms) {
    var t = $('#toast'); t.innerHTML = html; t.className = 'on' + (feil ? ' feil' : '');
    clearTimeout(toastT); toastT = setTimeout(function () { t.className = ''; t.innerHTML = ''; }, ms || 2600);
  }

  // ---------- Legg til ----------
  function auk(match, ny) {
    var l = korg.find(match);
    if (l) l.n++; else korg.push(ny);
  }
  function pantLinje(delta) {
    var l = korg.find(function (x) { return x.pantLinje; });
    if (!l && delta > 0) korg.push(mjolkVare
      ? { pantLinje: true, kode: mjolkVare.flaske.kode, namn: mjolkVare.flaske.namn, kr: mjolkVare.flaske.pris_ore / 100, mva: mjolkVare.flaske.mva, n: delta }
      : { pantLinje: true, namn: 'Glasflaske', kr: FLASKE, n: delta });
    else if (l) { l.n += delta; if (l.n <= 0) korg.splice(korg.indexOf(l), 1); }
  }
  var ventarPaPant = false;
  function leggTil(txt) {
    if (ventarPaPant) return false;
    if (API) return leggTilFraServer(txt);
    // F2-kodar høyrer til serveren. Etikettane peikar på framsida, så dei held når framsida sjølv går over.
    if (/#v=F2\./.test(txt)) { location.href = 'server.html' + txt.slice(txt.indexOf('#v=')); return true; }
    var v = lesKode(txt);
    if (!v) { toast('Kjenner ikkje att denne koden.', true); return false; }
    if (v.feil) { toast(v.feil + '.', true); return false; }
    if (v.hylle && v.pant) { ventarPaPant = true; $('#pantDlg').showModal(); return true; }
    if (v.hylle) {
      auk(function (x) { return x.hylle && x.pid === v.pid; }, { hylle: true, pid: v.pid, namn: v.namn, kr: v.kr, n: 1 });
    } else {
      if (seld.indexOf(v.id) >= 0) { toast('Denne pakken er alt seld. Ta kontakt med oss.', true); return false; }
      var finst = korg.find(function (x) { return x.id === v.id; });
      if (finst && v.vekt) { toast(esc(v.namn) + ' ' + vekt(v.g) + ' ligg alt i korga. Har du fleire pakkar, skann kvar av dei – vekta er ulik.'); return false; }
      if (finst) { toast(esc(v.namn) + ' ligg alt i korga. Har du fleire, skann koden på kvar av dei.'); return false; }
      korg.push({ id: v.id, pid: v.pid, namn: v.namn, g: v.g, kg: v.kg, vekt: v.vekt, tekst: v.tekst, kr: v.kr, dato: v.dato, parti: v.parti, n: 1 });
    }
    lagtTil(v.namn + (v.vekt ? ' ' + vekt(v.g) : ''), v.kr);
    return true;
  }
  // Gir eit løfte om true når vara vart lagd i korga
  function leggTilFraServer(txt) {
    var m = String(txt).match(/F2\.[A-Za-z0-9_~-]+\.[A-Za-z0-9_-]+/);
    if (!m) { toast(/F1\./.test(txt) ? 'Dette er ein gammal testetikett.' : 'Kjenner ikkje att denne koden.', true); return Promise.resolve(false); }
    var berreSaldo = saldoModus;
    return api('vare/' + encodeURIComponent(m[0])).then(function (v) {
      if (ventarPaPant) return false;
      if (v.type === 'gavekort_bruk' && v.pin) return opnePin(m[0], v.nr, berreSaldo);
      if (berreSaldo && v.type === 'gavekort_bruk') return visSaldo(m[0], v);
      if (berreSaldo && v.type !== 'gavekort_kjop') { toast('Dette er ikkje eit gåvekort.', true); return false; }
      if (berreSaldo) { toast(v.status === 'uttak' ? 'Dette gåvekortet er sperra.' : 'Dette gåvekortet er ikkje betalt enno.', true, 5000); return false; }
      if (v.type === 'gavekort_bruk') return leggTilKort(m[0], v);
      if (v.type === 'gavekort_kjop') {
        if (v.status === 'seld') { toast('Dette gåvekortet er alt betalt.', true); return false; }
        if (v.status === 'uttak') { toast('Dette gåvekortet er sperra.', true); return false; }
        if (korg.some(function (x) { return x.gave && x.kode === m[0]; })) { toast('Gåvekortet ligg alt i korga.'); return false; }
        opneGave({ kode: m[0], nr: v.gavekort_nr }); return true;
      }
      if (v.status === 'seld') { toast('Denne pakken er alt seld. Ta kontakt med oss.', true); return false; }
      if (v.status === 'uttak' || v.status === 'svinn') { toast(esc(v.namn) + ' er teken ut av sal.', true); return false; }
      var l = { kode: m[0], pid: v.produkt_id, namn: v.namn, tekst: v.tekst, kr: v.pris_ore / 100, mva: v.mva, n: 1 };
      if (v.pakke_id) {
        if (korg.some(function (x) { return x.id === v.pakke_id; })) { toast(esc(v.namn) + ' ligg alt i korga. Har du fleire, skann koden på kvar av dei.'); return false; }
        l.id = v.pakke_id; l.g = v.gram; l.vekt = v.gram != null; l.kg = v.kilopris_ore != null ? v.kilopris_ore / 100 : null;
        korg.push(l);
      } else {
        l.hylle = true;
        if (v.tillegg) { ventarPaPant = true; mjolkVare = { l: l, flaske: v.tillegg }; pantTekst(v.tillegg.pris_ore / 100); $('#pantDlg').showModal(); return true; }
        auk(function (x) { return x.kode === l.kode; }, l);
      }
      lagtTil(l.namn + (l.vekt ? ' ' + vekt(l.g) : ''), l.kr);
      return true;
    }).catch(function (e) { apiFeil(e); return false; });
  }
  var mjolkVare = null;
  function pantTekst(pris) {
    $('#pantTekst').textContent = 'Set att den tomme flaska og ta ei full. Utan flaske kjøper du ei ny for ' + krDes(pris) + ', som du byter inn neste gong.';
    $('#medPant').textContent = 'Nei, kjøp flaske (+ ' + krDes(pris) + ')';
  }
  function lagtTil(tekst, pris) {
    var forrige = lagra;
    lagreKorg(); angreKorg = forrige;
    if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) {}
    toast('<span class="lagt"><span><b>' + esc(tekst) + '</b><strong>' + kr(pris) + '</strong></span><button type="button" id="angre">Angre</button></span>' +
      '<small>I korga: ' + varer(antal()) + ' · ' + kr(sum()) + '</small>', false, 5000);
    teikn();
  }
  function angre() {
    if (!angreKorg) return;
    korg = JSON.parse(angreKorg); lagreKorg(); teikn(); toast('Vara er teken ut att.');
  }
  function mjolk(medPant) {
    var p = PROD.mjolk;
    if (mjolkVare) p = { namn: mjolkVare.l.namn };
    auk(function (x) { return x.hylle && x.pid === 'mjolk'; }, mjolkVare ? mjolkVare.l : { hylle: true, pid: 'mjolk', namn: p.namn, kr: p.pris, n: 1 });
    var prisMjolk = mjolkVare ? mjolkVare.l.kr + (medPant ? mjolkVare.flaske.pris_ore / 100 : 0) : p.pris + (medPant ? FLASKE : 0);
    if (medPant) pantLinje(1);
    $('#pantDlg').close(); ventarPaPant = false; mjolkVare = null;
    lagtTil(p.namn + (medPant ? ' + ny flaske' : ', byte flaske'), prisMjolk);
  }

  // ---------- Gåvekort (berre med server) ----------
  // Kjøp: ei linje i korga med «gave». Fysisk kort har kode frå QR-en på kortet, digitalt kort har ikkje.
  // Fysiske kort har same QR for kjøp og bruk. Etter kjøpet krev serveren i tillegg pin-en som står skriven på kortet.
  // Bruk: korta kunden har skanna ligg i «kort» [{ kode, nr, saldo, utloper, maks, pin }] og blir trekte frå summen.
  // «maks» er sett når kunden vil bruke berre litt av kortet.
  var kort = API ? hent('kort', []) : [], gave = null;
  function lagreKort() { lagre('kort', kort); }
  function opneGave(k) {
    gave = k || {}; ventarPaPant = true;
    $('#gaveTekst').textContent = k ? ('Vel beløpet som skal stå på kort nr. ' + k.nr + '. Når det er betalt, får du ein kode som du skriv på kortet.') : 'Vel beløp. Gåvekortet kjem på skjermen når det er betalt, klart til å sende eller skrive ut.';
    $('#gaveTekst').textContent += ' Gjeld i eitt år frå i dag.';
    $('#gaveBelop').value = ''; gaveHint(); $('#gaveDlg').showModal();
    if (!prisar) hentPrisar().then(gaveHint).catch(function () {});
  }
  function lukkGave() { gave = null; ventarPaPant = false; if ($('#gaveDlg').open) $('#gaveDlg').close(); }
  // Største kjøtkassa beløpet held til, etter prisane som gjeld no
  function gaveHint() {
    var n = +$('#gaveBelop').value;
    document.querySelectorAll('[data-belop]').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.belop === n); });
    var k = prisar && prisar.pakkar.filter(function (p) { return p.type === 'kasse' && p.til_ore <= n * 100; }).sort(function (a, b) { return b.til_ore - a.til_ore; })[0];
    $('#gaveHint').textContent = k ? krDes(n) + ' held til: ' + k.namn + ' (' + krDes(k.til_ore / 100) + ')' : '';
  }
  function leggGave() {
    var n = +$('#gaveBelop').value;
    if (!Number.isInteger(n) || n < 100 || n > 5000) { $('#gaveHint').textContent = 'Skriv eit beløp mellom 100 og 5 000 kr, i heile kroner.'; return; }
    korg.push({ gave: true, id: 'g' + (gave.nr || nyNokkel()), kode: gave.kode, nr: gave.nr, pid: 'gavekort', namn: 'Gåvekort', kr: n, mva: 0, n: 1 });
    lukkGave(); vis('#korg'); lagtTil('Gåvekort', n);
  }
  // ---- Pin på fysiske kort ----
  var pinKort = null;
  function opnePin(kode, nr, berreSaldo) {
    if (!berreSaldo && kort.some(function (k) { return k.kode === kode; })) { toast('Gåvekortet er alt lagt til.'); return false; }
    pinKort = { kode: kode, berreSaldo: berreSaldo }; ventarPaPant = true;
    $('#pinTekst').textContent = 'Skriv den firesifra koden som står på gåvekort nr. ' + nr + '.';
    $('#pin').value = ''; $('#pinHint').textContent = ''; $('#pinDlg').showModal(); return true;
  }
  function lukkPin() { pinKort = null; ventarPaPant = false; if ($('#pinDlg').open) $('#pinDlg').close(); }
  function sendPin() {
    var p = $('#pin').value.trim(), k = pinKort;
    if (!/^\d{4}$/.test(p)) { $('#pinHint').textContent = 'Koden har fire siffer.'; return; }
    $('#pinOk').disabled = true;
    api('gavekort', { kode: k.kode, pin: p }).then(function (v) {
      if (pinKort !== k) return;
      lukkPin(); if (k.berreSaldo) visSaldo(k.kode, v, p); else leggTilKort(k.kode, v, p);
    }, function (e) { $('#pin').value = ''; $('#pinHint').textContent = (e.melding || 'Noko gjekk gale. Prøv igjen').replace(/[.]?$/, '.'); })
      .then(function () { $('#pinOk').disabled = false; });
  }
  function leggTilKort(kode, v, pin) {
    if (kort.some(function (k) { return k.kode === kode; })) { toast('Gåvekortet er alt lagt til.'); return false; }
    if (!v.saldo_ore) { toast('Gåvekortet er brukt opp.', true); return false; }
    if (kort.length >= 5) { toast('Du kan bruke fem gåvekort om gongen.', true); return false; }
    kort.push({ kode: kode, nr: v.nr, saldo: v.saldo_ore / 100, utloper: v.utloper, pin: pin }); lagreKort(); teikn();
    toast('<b>Gåvekort på ' + krDes(v.saldo_ore / 100) + '</b> er lagt til.', false, 4000);
    return true;
  }
  // Same rekning som serveren: korta blir brukte i rekkjefølgje, og aldri på nye gåvekort
  function trekk() {
    var rest = korg.reduce(function (t, l) { return l.gave ? t : t + l.kr * (l.n || 1); }, 0);
    return kort.map(function (k) { var b = Math.min(rest, k.saldo, k.maks || Infinity); rest -= b; return b; });
  }
  function aBetale() { return Math.round((sum() - trekk().reduce(function (a, b) { return a + b; }, 0)) * 100) / 100; }
  function teiknKort() {
    var t = trekk();
    $('#korta').innerHTML = kort.map(function (k, i) {
      return '<div class="gk-rad"><div><b>Gåvekort nr. ' + k.nr + '</b><small>' + (t[i] ? (k.maks ? 'Brukar ' : 'Dekkjer ') + krDes(t[i]) + ' · att på kortet: ' + krDes(k.saldo - t[i]) : krDes(k.saldo) + ' å bruke · gjeld til ' + isoDato(k.utloper)) +
        '</small></div><div class="gk-val"><button class="fjern" data-delkort="' + i + '">Vel beløp</button><button class="fjern" data-kort="' + i + '">Fjern</button></div></div>';
    }).join('');
  }
  // ---- Bruke berre litt av kortet ----
  var delKort = null;
  function opneDel(i) {
    delKort = kort[i];
    $('#delTekst').textContent = 'Det er ' + krDes(delKort.saldo) + ' på kortet. Resten av handelen betaler du med Vipps.';
    $('#delBelop').value = delKort.maks || ''; $('#delHint').textContent = ''; $('#delDlg').showModal();
  }
  function brukDel(alt) {
    var n = +$('#delBelop').value;
    if (alt) delete delKort.maks;
    else if (!Number.isInteger(n) || n < 1 || n > delKort.saldo) { $('#delHint').textContent = 'Skriv heile kroner, frå 1 til ' + krDes(Math.floor(delKort.saldo)) + '.'; return; }
    else delKort.maks = n;
    $('#delDlg').close(); lagreKort(); teikn();
  }
  // ---- Sjekke saldo utan å handle: skannaren viser saldoen, og kortet blir ikkje lagt til ----
  var saldoModus = false, saldoKort = null;
  function visSaldo(kode, v, pin) {
    saldoKort = { kode: kode, v: v, pin: pin }; lukkSkannar();
    $('#saldoNr').textContent = 'Gåvekort nr. ' + v.nr; $('#saldoSum').textContent = krDes(v.saldo_ore / 100);
    $('#saldoTekst').textContent = v.saldo_ore ? 'Att på kortet. Gjeld til ' + isoDato(v.utloper) + '.' : 'Kortet er brukt opp.';
    $('#saldoBruk').hidden = !v.saldo_ore || kort.some(function (k) { return k.kode === kode; });
    if (!$('#saldoDlg').open) $('#saldoDlg').showModal();
    return true;
  }
  // Ein annan kan ha brukt av kortet sidan sist. Ikkje når ein ordre er i gang, for då er beløpet halde av til han.
  function friskKort() {
    if (!kort.length || ordre) return;
    var saldo = function () { return JSON.stringify(kort.map(function (k) { return k.saldo; })); }, for_ = saldo();
    hentKort().then(function () { if (saldo() !== for_) toast('Saldoen på gåvekortet er oppdatert.', false, 4000); }).catch(function () {});
  }
  function hentKort() {
    return Promise.all(kort.map(function (k) {
      return (k.pin ? api('gavekort', { kode: k.kode, pin: k.pin }) : api('vare/' + encodeURIComponent(k.kode))).then(function (v) { k.saldo = v.saldo_ore / 100; return k; }, function (e) { if (!e.feil) throw e; return null; });
    })).then(function (l) {
      kort = l.filter(function (k) { return k && k.saldo > 0; }); lagreKort(); teikn();
    });
  }
  function oppdaterKort() {
    return hentKort().then(function () { toast('Gåvekortet er endra. Sjå over summen før du betaler.', true, 4000); }).catch(apiFeil);
  }
  // Digitale kort på kvitteringa: QR-koden er sjølve kortet
  function teiknGavekorta(o) {
    var l = o.linjer.filter(function (x) { return x.gavekort_url; });
    var f = o.linjer.filter(function (x) { return x.pin; }); // fysiske kort: kjøparen skriv pin-en på kortet
    $('#gavekorta').innerHTML = f.map(function (x) {
      return '<article class="gk"><p>Skriv denne koden på gåvekort nr. ' + x.gavekort_nr + ':</p><p class="gk-pin">' + esc(x.pin) + '</p><p>Kortet på ' + krDes(x.sum_ore / 100) + ' kan ikkje brukast utan. Koden står òg på kvitteringa.</p></article>';
    }).join('') + l.map(function (x) {
      return '<article class="gk"><p class="caps">Fredheim gard · Gardsbutikken</p><h2>Gåvekort</h2><p class="gk-sum">' + krDes(x.sum_ore / 100) + '</p>' +
        '<div class="gk-qr">' + qrSvg(x.gavekort_url, 4) + '</div><p>Skann koden i gardsbutikken når du skal betale.</p>' +
        '<p><small>Kort nr. ' + x.gavekort_nr + ' · gjeld til ' + isoDato(x.gavekort_utloper) + (o.test ? ' · TEST, utan verdi' : '') + '</small></p></article>' +
        '<div class="gk-kn"><button class="btn solid" data-del="' + esc(x.gavekort_url) + '" data-sum="' + krDes(x.sum_ore / 100) + '">Del gåvekortet</button><button class="btn" data-skrivgave>Skriv ut</button></div>';
    }).join('') + (l.length ? '<p class="gk-obs">Den som har koden, kan bruke kortet. Send det berre til den som skal ha det.</p>' : '');
  }
  function delGave(b) {
    var t = 'Gåvekort på ' + b.dataset.sum + ' til gardsbutikken på Fredheim gard. Opne lenkja når du skal betale i butikken:', u = b.dataset.del;
    if (navigator.share) navigator.share({ title: 'Gåvekort', text: t, url: u }).catch(function () {});
    else navigator.clipboard.writeText(t + ' ' + u).then(function () { toast('Lenkja er kopiert.'); }, function () { toast('Fekk ikkje kopiert lenkja. Skriv ut kortet i staden.', true); });
  }
  function isoDato(d) { return d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4); }

  // ---------- Varer og prisar ----------
  var prisar = null;
  function hentPrisar() {
    var p = API ? api('varer') : Promise.resolve({ // prototypen har berre prislista i sida
      hylle: HYLLE.map(function (id) { var v = PROD[id]; return { id: id, namn: v.namn, tekst: v.tekst, pris_ore: v.pris * 100 }; }),
      pakkar: Object.keys(PROD).filter(function (id) { return HYLLE.indexOf(id) < 0 && (PROD[id].kg || PROD[id].pris); }).map(function (id) {
        var v = PROD[id], o = (v.pris || 0) * 100;
        return { id: id, namn: v.namn, tekst: v.tekst, type: v.vekt ? 'vekt' : 'kasse', fra_ore: o, til_ore: o, kilo_fra_ore: v.kg ? v.kg * 100 : null, kilo_til_ore: v.kg ? v.kg * 100 : null };
      })
    });
    return p.then(function (d) { prisar = d; return d; });
  }
  function spenn(a, b) { return a === b ? krDes(a / 100) : krDes(a / 100).replace(/\skr$/, '') + '–' + krDes(b / 100); }
  function visVarer() {
    vis('#varer'); $('#vareliste').innerHTML = '<p>Hentar varer …</p>';
    hentPrisar().then(function (d) {
      function rad(namn, under, pris) { return '<li><div><b>' + esc(namn) + '</b><small>' + under + '</small></div><span class="pris">' + pris + '</span></li>'; }
      function gruppe(tittel, l) { return l.length ? '<h2>' + tittel + '</h2><ul class="vl">' + l.join('') + '</ul>' : ''; }
      function tal(p) { return p.antal ? ' · ' + p.antal + (p.antal === 1 ? ' pakke' : ' pakkar') + ' i frysaren' : ''; }
      $('#vareliste').innerHTML =
        gruppe('Kjøt etter vekt', d.pakkar.filter(function (p) { return p.type === 'vekt'; }).map(function (p) {
          return rad(p.namn, (p.fra_ore ? 'Pakkar til ' + spenn(p.fra_ore, p.til_ore) : esc(p.tekst || '')) + tal(p), spenn(p.kilo_fra_ore, p.kilo_til_ore)+ '/kg');
        })) +
        gruppe('Kjøtkasser', d.pakkar.filter(function (p) { return p.type === 'kasse'; }).map(function (p) { return rad(p.namn, esc(p.tekst || '') + tal(p), spenn(p.fra_ore, p.til_ore)); })) +
        gruppe('Egg, mjølk og anna', d.hylle.map(function (p) { return rad(p.namn, esc(p.tekst || ''), krDes(p.pris_ore / 100)); })) || '<p>Butikken er tom akkurat no.</p>';
    }).catch(function (e) { $('#vareliste').innerHTML = '<p>' + esc(e.melding || 'Fekk ikkje henta prisane.') + '</p>'; });
  }

  // ---------- Visning ----------
  function vis(id) {
    ['#korg', '#takk', '#varer', '#etikettar', '#lager'].forEach(function (s) { $(s).hidden = s !== id; });
    document.body.dataset.vis = id.slice(1);
    window.scrollTo(0, 0);
  }

  function linjeMeta(l) {
    if (l.gave) return l.nr ? 'Kort nr. ' + l.nr + ', koden får du når det er betalt' : 'Digitalt, kjem på kvitteringa';
    if (l.pantLinje) return kr(l.kr) + ' per flaske · neste gong byter du tom mot full';
    if (l.hylle) return kr(l.kr) + ' per stk';
    if (l.vekt) return vekt(l.g) + (l.kg != null ? ' · ' + krDes(l.kg) + '/kg' : '') + (talAv(l.pid) > 1 ? ' · éin av ' + talAv(l.pid) + ' pakkar' : '');
    return esc(l.tekst || '');
  }
  function teikn() {
    var tom = korg.length === 0;
    $('#tom').hidden = !tom; $('#fylt').hidden = tom;
    $('#botn').hidden = tom;
    teiknKort();
    $('#siste').hidden = !hent('siste', null);
    if (tom) return;
    $('#linjer').innerHTML = korg.map(function (l, i) {
      // Stk-varer (egg, mjølk, flaske) har − og +. Pakkar med eigen kode (vektvarer og kasser) har berre «Fjern».
      var n = l.n || 1;
      var ctrl = l.id
        ? '<button class="fjern" data-fjern="' + i + '">Fjern</button>'
        : '<div class="tal"><button data-minus="' + i + '" aria-label="' + (n === 1 ? 'Fjern' : 'Ein færre') + '">−</button><span>' + n + '</span>' +
          '<button data-pluss="' + i + '" aria-label="Ein til">+</button></div>';
      return '<li' + (l.pantLinje ? ' class="pant"' : '') + '><div><b>' + esc(l.namn) + '</b><small>' + linjeMeta(l) + '</small>' + ctrl + '</div><span class="pris">' + kr(l.kr * (l.n || 1)) + '</span></li>';
    }).join('');
    var s = sum(), b = aBetale(), m = mva();
    $('#sum').textContent = kr(b);
    $('#sumNamn').textContent = b < s ? 'Å betale' : 'Sum';
    $('#gkTrekk').textContent = b < s ? 'Varer ' + krDes(s) + ' · gåvekort −' + krDes(Math.round((s - b) * 100) / 100) : '';
    $('#mva').textContent = m.length ? 'Herav mva. ' + m.map(function (m) { return m.sats + ' %: ' + kr(m.kr); }).join(' · ') : '';
    if (!opptattOrdre) $('#betal').textContent = b ? 'Betal ' + krDes(b) + ' med Vipps' : 'Betal med gåvekort';
    $('#tal').textContent = varer(antal());
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,a'); if (!t) return;
    var d = t.dataset;
    if (d.fjern != null) { korg.splice(+d.fjern, 1); lagreKorg(); teikn(); }
    else if (d.pluss != null) {
      var lp = korg[+d.pluss];
      if (lp.pid === 'mjolk') leggTil(lp.kode || hylleKode('mjolk'));
      else { lp.n = (lp.n || 1) + 1; lagreKorg(); teikn(); }
    }
    else if (d.minus != null) {
      var l = korg[+d.minus];
      l.n = (l.n || 1) - 1;
      if (l.n <= 0) korg.splice(+d.minus, 1);
      if (l.pid === 'mjolk') { var pl = korg.find(function (x) { return x.pantLinje; }); var mj = l.n > 0 ? l.n : 0; if (pl && pl.n > mj) pantLinje(mj - pl.n); }
      lagreKorg(); teikn();
    }
    else if (d.test != null) { lukkTest(); leggTil(d.test); }
    else if (t.id === 'angre') angre();
    else if (d.delkort != null) opneDel(+d.delkort);
    else if (t.id === 'delOk') brukDel(false);
    else if (t.id === 'delAlt') brukDel(true);
    else if (t.id === 'delAvbryt') $('#delDlg').close();
    else if (t.id === 'sjekkSaldo') { opneSkannar(); saldoModus = true; $('#skTittel').textContent = 'Skann koden på gåvekortet'; }
    else if (t.id === 'saldoBruk') { $('#saldoDlg').close(); leggTilKort(saldoKort.kode, saldoKort.v, saldoKort.pin); }
    else if (t.id === 'pinOk') sendPin();
    else if (t.id === 'pinAvbryt') lukkPin();
    else if (t.id === 'saldoLukk') $('#saldoDlg').close();
    else if (d.kort != null) { kort.splice(+d.kort, 1); lagreKort(); teikn(); }
    else if (d.belop != null) { $('#gaveBelop').value = d.belop; gaveHint(); }
    else if (d.gave != null) opneGave();
    else if (t.id === 'gaveOk') leggGave();
    else if (t.id === 'gaveAvbryt') lukkGave();
    else if (d.del != null) delGave(t);
    else if (d.skrivgave != null) { document.body.classList.add('skrivgave'); try { window.print(); } catch (err) {} document.body.classList.remove('skrivgave'); }
    else if (t.id === 'siste') api('ordre/' + hent('siste')).then(teiknKvittering).catch(apiFeil);
    else if (t.id === 'medPant') mjolk(true);
    else if (t.id === 'utanPant') mjolk(false);
    else if (t.id === 'skann' || t.id === 'skann2') opneSkannar();
    else if (t.id === 'ferdig') lukkSkannar();
    else if (t.id === 'betal') { if (API) startOrdre(); else $('#vipps').showModal(); }
    else if (t.id === 'godkjenn') { $('#vipps').close(); if (API) testbetal(); else fullfoer(); }
    else if (t.id === 'avbryt') { $('#vipps').close(); if (API) avbrytOrdre(); }
    else if (t.id === 'opneTest' || t.id === 'opneTest2') { if (API) hentTestvarer(); $('#testvarer').showModal(); }
    else if (t.id === 'lukkTest') lukkTest();
    else if (t.id === 'skriv') { try { window.print(); } catch (err) {} }
    else if (t.id === 'nyHandel') { history.replaceState(null, '', base()); vis('#korg'); }
    else if (t.id === 'nullstill') { korg = []; seld = []; lager = { stk: {}, flaskerUte: 0, logg: [] }; lagreKorg(); lagre('seld2', seld); lagreLager(); teikn(); toast('Testdata nullstilt.'); }
  });
  $('#vipps').addEventListener('cancel', function (e) { if (API) { e.preventDefault(); $('#avbryt').click(); } });
  $('#gaveBelop').addEventListener('input', gaveHint);
  $('#pinDlg').addEventListener('cancel', function (e) { e.preventDefault(); lukkPin(); });
  $('#pin').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (!$('#pinOk').disabled) sendPin(); } });
  $('#delBelop').addEventListener('input', function () { $('#delHint').textContent = ''; });
  $('#gaveDlg').addEventListener('cancel', function (e) { e.preventDefault(); lukkGave(); });
  $('#pantDlg').addEventListener('cancel', function (e) { e.preventDefault(); });
  function lukkTest() { var dl = $('#testvarer'); if (dl.open) dl.close(); }

  // ---------- Betaling (simulert) ----------
  function fullfoer() {
    var s = sum(), nr = 'FH-' + Date.now().toString().slice(-6);
    korg.forEach(function (l) { if (l.id) seld.push(l.id); });
    trekkFraLager(korg);
    $('#ordre').textContent = 'Ordre ' + nr + ' · ' + new Date().toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' });
    $('#kvlinjer').innerHTML = korg.map(function (l) {
      var under = l.pantLinje ? '<small>Ta med flaska neste gong og byt ho mot ei full</small>'
        : l.vekt ? '<small>' + vekt(l.g) + ' · parti ' + esc(l.parti) + '</small>'
        : l.id ? '<small>Parti ' + esc(l.parti) + '</small>' : '';
      return '<tr><td>' + esc(l.namn) + ((l.n || 1) > 1 || l.hylle || l.pantLinje ? ' × ' + (l.n || 1) : '') + under + '</td><td>' + kr(l.kr * (l.n || 1)) + '</td></tr>';
    }).join('');
    $('#kvfot').innerHTML = '<tr><td>Sum</td><td>' + kr(s) + '</td></tr>' + mva().map(function (m) {
      return '<tr class="mvarad"><td>Herav mva. ' + m.sats + ' %</td><td>' + kr(m.kr) + '</td></tr>';
    }).join('');
    korg = []; lagreKorg(); lagre('seld2', seld); teikn();
    vis('#takk');
  }

  // ---------- Betaling via serveren ----------
  // «ordre» i lagringa: { nokkel, id, korg }. Nøkkelen blir lagra før kallet, så eit nytt forsøk etter
  // nettbrot gir same ordre. Er korga endra i mellomtida, ber vi serveren erstatte den gamle ordren.
  var ordre = hent('ordre', null), opptattOrdre = false;
  function lagreOrdre(o) { ordre = o; lagre('ordre', o); }
  function nyNokkel() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function laasBetal(pa) { opptattOrdre = pa; $('#betal').disabled = pa; if (pa) $('#betal').textContent = 'Vent litt …'; else teikn(); }
  // Det serveren skal ha. Endrar det seg, må ordren erstattast.
  function innhald() {
    return { varer: korg.map(function (l) { return l.gave ? { kode: l.kode, gavekort_ore: l.kr * 100 } : { kode: l.kode, antal: l.n || 1 }; }), gavekort: kort.map(function (k) { return k.maks || k.pin ? { kode: k.kode, pin: k.pin, maks_ore: k.maks ? k.maks * 100 : undefined } : k.kode; }) };
  }
  function startOrdre() {
    if (opptattOrdre) return;
    gloymAngre();
    var inn = innhald(), no = JSON.stringify(inn), erstattar;
    if (ordre && ordre.korg !== no) { erstattar = ordre.nokkel; ordre = null; }
    if (!ordre) lagreOrdre({ nokkel: nyNokkel(), korg: no, erstattar: erstattar });
    laasBetal(true);
    api('ordre', { nokkel: ordre.nokkel, varer: inn.varer, gavekort: inn.gavekort, sum_ore: Math.round(sum() * 100), betal_ore: Math.round(aBetale() * 100), erstattar: ordre.erstattar }).then(function (o) {
      if (o.status === 'betalt') return visKvittering(o);
      if (o.status === 'avbroten') { lagreOrdre(null); opptattOrdre = false; return startOrdre(); }
      ordre.id = o.id; lagreOrdre(ordre);
      laasBetal(false); visTestbetaling(o);
    }).catch(ordreFeil);
  }
  function visTestbetaling(o) {
    $('#vippsSum').textContent = 'Beløp: ' + krDes(o.betal_ore / 100) + '. Varene er haldne av til deg i 10 minutt.';
    $('#vipps').showModal();
  }
  function testbetal() {
    laasBetal(true);
    api('ordre/' + ordre.id + '/testbetal', {}).then(function (o) {
      if (o.status === 'betalt') return visKvittering(o);
      lagreOrdre(null); laasBetal(false); toast('Tida gjekk ut. Trykk betal ein gong til.', true);
    }).catch(ordreFeil);
  }
  function avbrytOrdre() {
    laasBetal(true);
    api('ordre/' + ordre.id + '/avbryt', {}).then(function (o) {
      if (o.status === 'betalt') return visKvittering(o); // godkjent i same augeblink
      lagreOrdre(null); laasBetal(false);
    }).catch(ordreFeil); // ordren blir ståande, og neste forsøk held fram med han
  }
  function ordreFeil(e) {
    if (e && e.feil === 'alt_betalt') return api('ordre/' + e.ordre).then(visKvittering).catch(ordreFeil);
    if (e && e.pakke && (e.feil === 'seld' || e.feil === 'ikkje_i_sal' || e.feil === 'gatt_ut')) {
      korg = korg.filter(function (l) { return l.id !== e.pakke; }); lagreKorg();
      e.melding += ' og er teken ut av korga';
    }
    laasBetal(false);
    if (e && e.feil === 'pris_endra') return oppdaterPrisar();
    if (e && (e.feil === 'saldo_endra' || e.feil === 'gavekort_ugyldig')) return oppdaterKort();
    if (e && e.melding && !/[.!?]$/.test(e.melding)) e.melding += '.';
    apiFeil(e);
  }
  function oppdaterPrisar() {
    Promise.all(korg.filter(function (l) { return !l.gave; }).map(function (l) {
      return api('vare/' + encodeURIComponent(l.kode)).then(function (v) {
        l.kr = v.pris_ore / 100; l.mva = v.mva; if (v.kilopris_ore != null) l.kg = v.kilopris_ore / 100;
      });
    })).then(function () { lagreKorg(); teikn(); toast('Ein pris er endra. Sjå over korga før du betaler.', true); }).catch(apiFeil);
  }
  function teiknKvittering(o) {
    $('#ordre').textContent = 'Ordre ' + o.id.slice(0, 8) + ' · ' + new Date(o.betalt).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }) + (o.test ? ' · TEST' : '');
    $('#kvlinjer').innerHTML = o.linjer.map(function (l) {
      var under = l.gavekort_nr ? 'Kort nr. ' + l.gavekort_nr + (l.pin ? ' · kode ' + l.pin : '') + ' · gjeld til ' + isoDato(l.gavekort_utloper)
        : l.produkt_id === 'flaske' ? 'Ta med flaska neste gong og byt ho mot ei full'
        : l.pakke_id ? (l.gram ? vekt(l.gram) + ' · ' : '') + 'Parti ' + esc(l.parti) : '';
      return '<tr><td>' + esc(l.namn) + (l.pakke_id || l.gavekort_nr ? '' : ' × ' + l.antal) + (under ? '<small>' + under + '</small>' : '') + '</td><td>' + krDes(l.sum_ore / 100) + '</td></tr>';
    }).join('');
    $('#kvfot').innerHTML = '<tr><td>Sum</td><td>' + krDes(o.sum_ore / 100) + '</td></tr>' + o.mva.map(function (m) {
      return '<tr class="mvarad"><td>Herav mva. ' + m.sats + ' %</td><td>' + krDes(m.ore / 100) + '</td></tr>';
    }).join('');
    $('#kvfot').innerHTML += (o.gavekort || []).map(function (g) {
      return '<tr><td>Betalt med gåvekort nr. ' + g.nr + '<small>Att på kortet: ' + krDes(g.saldo_ore / 100) + '</small></td><td>' + krDes(g.belop_ore / 100) + '</td></tr>';
    }).join('') + (o.gavekort.length && o.betal_ore ? '<tr><td>Betalt med Vipps</td><td>' + krDes(o.betal_ore / 100) + '</td></tr>' : '');
    $('#takkVipps').hidden = !o.betal_ore;
    teiknGavekorta(o);
    $('#gaveTips').hidden = o.linjer.some(function (l) { return l.gavekort_nr; });
    vis('#takk');
  }
  // Rett etter betaling: vis kvitteringa og tøm korga
  function visKvittering(o) {
    teiknKvittering(o);
    lagre('siste', o.id);
    var brukt = o.gavekort.map(function (g) { return g.nr; });
    kort = kort.filter(function (k) { return brukt.indexOf(k.nr) < 0; }); lagreKort();
    // Fjern berre det som er betalt. Kunden kan ha skanna meir etterpå.
    o.linjer.forEach(function (b) {
      var i = korg.findIndex(function (l) { return b.gavekort_nr ? l.gave && (b.digitalt ? !l.nr && l.kr * 100 === b.sum_ore : l.nr === b.gavekort_nr) : b.pakke_id ? l.id === b.pakke_id : !l.id && (l.pid || 'flaske') === b.produkt_id; });
      if (i < 0) return;
      korg[i].n = (korg[i].n || 1) - b.antal;
      if (b.pakke_id || b.gavekort_nr || korg[i].n <= 0) korg.splice(i, 1);
    });
    lagreOrdre(null); lagreKorg(); laasBetal(false);
  }
  // Sida vart lasta på nytt medan ein ordre var i gang
  function gjenoppta() {
    if (!ordre || !ordre.id) return;
    api('ordre/' + ordre.id).then(function (o) {
      if (o.status === 'betalt') visKvittering(o);
      else if (o.status === 'avbroten') lagreOrdre(null);
      else if (o.test && ordre.korg === JSON.stringify(innhald())) visTestbetaling(o);
    }).catch(function () {}); // neste trykk på «Betal» tek opp att same ordre
  }
  function hentTestvarer() {
    $('#testliste').innerHTML = '<li>Hentar varer …</li>';
    api('testvarer', {}).then(function (l) {
      $('#testliste').innerHTML = l.map(function (v) {
        return '<li><button class="btn" data-test="' + esc(v.kode) + '">' + esc(v.namn) + (v.gram ? ' ' + vekt(v.gram) : '') + '<span>' + krDes(v.pris_ore / 100) + '</span></button></li>';
      }).join('');
    }).catch(function (e) { $('#testliste').innerHTML = '<li>' + esc(e.melding || 'Fekk ikkje henta varene.') + '</li>'; });
  }

  // ---------- Skannar ----------
  // Les kodar på 20–40 cm: be om HD-video, les eit utsnitt rundt ramma i full oppløysing
  // (og annankvar gong heile biletet nedskalert). Brukar BarcodeDetector der nettlesaren har det.
  var straum = null, loop = null, sist = {}, rundar = 0, detektor = null;
  // Lys: Android (Chrome) og iPhone (iOS 17+) kan slå på lommelykta via kamerasporet.
  // Sida slår lyset på av seg sjølv når biletet er mørkt ei stund, og kunden kan slå det av og på.
  var skannarOkt = 0; // aukar kvar gong skannaren blir opna eller lukka
  var spor = null, harLys = false, lysPa = false, lysManuelt = false, morkeTeljar = 0;
  var lysC = document.createElement('canvas'), lysX = lysC.getContext('2d', { willReadFrequently: true });
  lysC.width = 48; lysC.height = 36;
  function visLys(pa) {
    lysPa = pa;
    var b = $('#lys'); b.className = pa ? 'pa' : ''; b.setAttribute('aria-pressed', pa ? 'true' : 'false');
    b.setAttribute('aria-label', pa ? 'Slå av lys' : 'Slå på lys');
  }
  function settLys(pa, manuelt) {
    if (!spor || leitar) return;
    var t = spor;
    ventPaLys(t, pa ? 1500 : 0).then(function () {
      return t.applyConstraints({ advanced: [{ torch: pa }] });
    }).then(function () {
      if (t !== spor) return;
      visLys(pa); harLys = true;
      if (pa) $('#morkt').hidden = true;
    }).catch(function (e) {
      if (t !== spor) return; // kameraet er bytt eller skannaren lukka i mellomtida
      harLys = false;
      if (!pa) return;
      if (manuelt || !provdAndre) { provdAndre = true; finnLyskamera(manuelt, e); }
    });
  }
  // Chrome på Android melder ofte lys først ei stund etter at kameraet har starta.
  // Set ein torch før det, feilar kallet med OverconstrainedError sjølv om kameraet har lys.
  function ventPaLys(t, ms) {
    var slutt = Date.now() + ms;
    return new Promise(function (ok) {
      (function sjekkIgjen() {
        if (kanLys(t) || Date.now() >= slutt || t.readyState === 'ended') return ok();
        setTimeout(sjekkIgjen, 100);
      })();
    });
  }
  // Mange Android-telefonar har fleire bakkamera, og berre eitt eller nokre av dei kan bruke lyset.
  // Kameraet i bruk må stoppast først: mange telefonar kan berre ha eitt ope om gongen.
  var provdAndre = false, leitar = false, lysInfo = '';
  function finnLyskamera(manuelt, feil) {
    if (!navigator.mediaDevices.enumerateDevices) return;
    var okt = skannarOkt, forId = spor.getSettings ? spor.getSettings().deviceId : '', logg = [(feil && feil.name) || 'ukjend'];
    function lukka() { return okt !== skannarOkt; }
    function stopp(s) { s.getTracks().forEach(function (x) { x.stop(); }); }
    leitar = true;
    if (manuelt) toast('Leitar etter kamera med lys …');
    navigator.mediaDevices.enumerateDevices().then(function (l) {
      var kam = bakkamera(l).filter(function (d) { return d.deviceId !== forId; }); // det i bruk er alt prøvd
      if (!kam.length) { ferdig(false); return; }
      stopp(straum);
      (function prov(i) {
        if (lukka()) return;
        if (i >= kam.length) return tilbake();
        var namn = (kam[i].label.match(/(\d+)(?!.*\d)/) || [i])[0];
        navigator.mediaDevices.getUserMedia(kamKrav(kam[i].deviceId)).then(function (s) {
          if (lukka()) return stopp(s);
          brukStraum(s);
          var t = spor;
          return ventPaLys(t, 1500).then(function () {
            return t.applyConstraints({ advanced: [{ torch: true }] });
          }).then(function () {
            if (lukka()) return;
            harLys = true; visLys(true); lagre('kam', kam[i].deviceId); ferdig(true);
          });
        }).catch(function (e) {
          logg.push(namn + ':' + ((e && e.name) || 'feil'));
          if (!lukka()) { if (straum) stopp(straum); prov(i + 1); }
        });
      })(0);
    }).catch(function () { if (!lukka()) ferdig(false); });
    // Ingen av kameraa kunne slå på lyset: opne det vi hadde
    function tilbake() {
      navigator.mediaDevices.getUserMedia(kamKrav(forId || null)).catch(function () {
        return navigator.mediaDevices.getUserMedia(kamKrav(null));
      }).then(function (s) {
        if (lukka()) return stopp(s);
        brukStraum(s); ferdig(false);
      }).catch(function () { if (!lukka()) { leitar = false; kamFeil(); } });
    }
    function ferdig(ok) {
      leitar = false;
      if (ok) { $('#morkt').hidden = true; return; }
      harLys = false; lysInfo = logg.join(' ');
      var m = $('#morkt'); m.textContent = 'Fekk ikkje slått på lyset. Slå på taklyset. (' + lysInfo + ')'; m.hidden = false;
    }
  }
  function kanLys(t) {
    try { return typeof t.getCapabilities === 'function' && !!t.getCapabilities().torch; } catch (e) { return false; }
  }
  // Snittlysstyrke 0–255 frå eit lite miniatyrbilete
  function lysstyrke(v) {
    lysX.drawImage(v, 0, 0, 48, 36);
    var d = lysX.getImageData(0, 0, 48, 36).data, sum = 0;
    for (var i = 0; i < d.length; i += 4) sum += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11;
    return sum / (d.length / 4);
  }
  // Mørkt bilete i ca. 1,5 s utan treff: slå på lys, eller gi eit tips
  function sjekkMorke(v) {
    var mork = lysstyrke(v) < 70;
    morkeTeljar = mork ? morkeTeljar + 1 : 0;
    if (morkeTeljar === 8) {
      if (!lysPa && !lysManuelt) settLys(true);
      if (!harLys && !leitar && !lysInfo) { var m = $('#morkt'); m.textContent = 'For mørkt? Slå på taklyset eller hald nærare.'; m.hidden = false; }
    }
    if (!mork && !leitar) $('#morkt').hidden = true;
  }
  $('#lys').addEventListener('click', function () { lysManuelt = true; settLys(!lysPa, true); });
  function treff(data) {
    var now = Date.now();
    // Same kode tel éin gong til han har vore ute av biletet. Elles kjem vara att med ein gong kunden angrar.
    var nyleg = sist[data] && now - sist[data] < 1500;
    sist[data] = now;
    if (nyleg) return;
    morkeTeljar = 0; $('#morkt').hidden = true;
    Promise.resolve(leggTil(data)).then(function (ok) {
      var ram = $('#ram'); ram.className = ok ? 'ok' : 'nei'; setTimeout(function () { ram.className = ''; }, 600);
    });
  }
  function rammeUtsnitt(v) {
    // Kvar ramma ligg i videobiletet (video er object-fit: cover over heile skjermen).
    var vw = v.videoWidth, vh = v.videoHeight, sw = window.innerWidth, sh = window.innerHeight;
    var s = Math.max(sw / vw, sh / vh), ox = (vw * s - sw) / 2, oy = (vh * s - sh) / 2;
    var r = $('#ram').getBoundingClientRect();
    var pad = r.width * 0.35; // litt rom utanfor ramma
    var x = (r.left - pad + ox) / s, y = (r.top - pad + oy) / s, w = (r.width + 2 * pad) / s;
    x = Math.max(0, Math.min(x, vw - w)); y = Math.max(0, Math.min(y, vh - w));
    return { x: x, y: y, w: Math.min(w, vw, vh) };
  }
  // Hovudkamera: telefonar med fleire linser gir ofte vidvinkel eller tele ved «environment».
  // Etter første løyve les vi kameranamna, vel hovudkameraet og hugsar valet til neste gong.
  function kamKrav(id) {
    var v = { width: { ideal: 1920 }, height: { ideal: 1080 } };
    if (id) v.deviceId = { exact: id }; else v.facingMode = 'environment';
    return { video: v, audio: false };
  }
  function bakkamera(liste) { // bakkamera, hovudkameraet først
    var bak = liste.filter(function (d) {
      return d.kind === 'videoinput' && d.label && !/front|user|framside|fremre|frontkamera|selfie|facetime/i.test(d.label);
    });
    var ikkjeHovud = /ultra|wide|vid|tele|zoom|dual|dobbel|triple|trippel|makro|macro|depth|dybde|\bir\b|infra/i;
    function poeng(d) {
      var m = d.label.match(/(\d+)(?!.*\d)/); // siste tal: «camera2 0, facing back» → 0
      return (ikkjeHovud.test(d.label) ? 1000 : 0) + (m ? +m[1] : 50);
    }
    bak.sort(function (a, b) { return poeng(a) - poeng(b); });
    return bak;
  }
  function hovudkamera(liste) { var b = bakkamera(liste); return b.length ? b[0].deviceId : null; }
  function brukStraum(s) {
    if (straum && straum !== s) straum.getTracks().forEach(function (t) { t.stop(); });
    straum = s; spor = s.getVideoTracks()[0]; harLys = kanLys(spor);
    var v = $('#video'); v.srcObject = s; v.setAttribute('playsinline', ''); var pl = v.play(); if (pl && pl.catch) pl.catch(function () {});
    setTimeout(function () { if (spor && !harLys) harLys = kanLys(spor); }, 800);
  }
  function byttTilHovudkamera() {
    if (!navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (l) {
      var id = hovudkamera(l); if (!id || !spor) return;
      var no = spor.getSettings ? spor.getSettings().deviceId : '';
      if (id === no) { lagre('kam', id); return; }
      navigator.mediaDevices.getUserMedia(kamKrav(id)).then(function (s) {
        if (!straum || leitar) { s.getTracks().forEach(function (t) { t.stop(); }); return; } // skannaren vart lukka
        brukStraum(s); lagre('kam', id);
      }).catch(function () {});
    }).catch(function () {});
  }
  function opneSkannar() {
    $('#skannar').hidden = false; document.body.classList.add('skannar');
    $('#kamfeil').hidden = true; $('#lys').hidden = true; $('#morkt').hidden = true;
    visLys(false); lysManuelt = false; morkeTeljar = 0; provdAndre = false; leitar = false; lysInfo = '';
    var okt = ++skannarOkt;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return kamFeil();
    var lagra = hent('kam', null);
    navigator.mediaDevices.getUserMedia(kamKrav(lagra)).catch(function () {
      lagra = null; return navigator.mediaDevices.getUserMedia(kamKrav(null));
    }).then(function (s) {
      if (okt !== skannarOkt) { s.getTracks().forEach(function (t) { t.stop(); }); return; } // lukka før kameraet kom
      brukStraum(s);
      $('#lys').hidden = false; // vis alltid: nokre telefonar melder ikkje lysstøtte før kameraet er i gang
      if (!lagra) byttTilHovudkamera();
      var v = $('#video');
      try { if ('BarcodeDetector' in window) detektor = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { detektor = null; }
      var c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), opptatt = false;
      loop = setInterval(function () {
        if (v.readyState < 2 || ventarPaPant || opptatt || leitar) return;
        rundar++;
        sjekkMorke(v);
        if (detektor) {
          opptatt = true;
          detektor.detect(v).then(function (r) { opptatt = false; if (r && r.length) treff(r[0].rawValue); })
            .catch(function () { opptatt = false; detektor = null; });
          return;
        }
        var w, h;
        if (rundar % 2) { // utsnitt rundt ramma i full oppløysing (maks 800 px)
          var u = rammeUtsnitt(v); w = h = Math.min(800, Math.round(u.w));
          c.width = w; c.height = h; x.drawImage(v, u.x, u.y, u.w, u.w, 0, 0, w, h);
        } else { // heile biletet, nedskalert
          w = 640; h = Math.round(v.videoHeight / v.videoWidth * w) || 480;
          c.width = w; c.height = h; x.drawImage(v, 0, 0, w, h);
        }
        var r = window.jsQR(x.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
        if (r && r.data) treff(r.data);
      }, 180);
    }).catch(function () { if (okt === skannarOkt) kamFeil(); });
  }
  function kamFeil() { $('#kamfeil').hidden = false; }
  function lukkSkannar() {
    skannarOkt++; leitar = false; saldoModus = false; $('#skTittel').textContent = 'Hald koden inne i ramma';
    clearInterval(loop); loop = null;
    if (straum) { straum.getTracks().forEach(function (t) { t.stop(); }); straum = null; }
    spor = null; lysPa = false;
    $('#skannar').hidden = true; document.body.classList.remove('skannar');
  }

  // ---------- Etikettar ----------
  function qrSvg(tekst, mod) {
    var q = window.qrcode(0, 'M'); q.addData(tekst); q.make();
    return q.createSvgTag({ cellSize: mod || 3, margin: 0, scalable: true });
  }
  function lagEtikettar() {
    var logo = $('#logo-src').innerHTML;
    var html = PAKKAR.map(function (pk) {
      var p = PROD[pk.p], k = lagKode(pk), pr = pris(p, pk.g);
      var linje = p.vekt ? vekt(pk.g) + ' · ' + kr(p.kg) + '/kg' : esc(p.tekst);
      return '<article class="etikett"><div class="et-topp">' + logo + '<span class="caps">Fredheim gard · Eidså</span></div>' +
        '<h3>' + esc(p.namn) + '</h3><p class="et-tekst">' + (p.vekt ? esc(p.tekst) : 'Skore, vakuumpakka og merkt') + '</p>' +
        '<div class="et-midt"><div><p class="et-pris">' + kr(pr) + '</p><p>' + linje + '</p>' +
        '<p class="et-sm">Pakka ' + dato(PAKKA) + ' · Best før ' + dato(BESTFOR) + '<br>Parti ' + PARTI + ' · Pakke ' + pk.id + '<br>Oppbevarast ved 0–4 °C</p></div>' +
        '<div class="et-qr">' + qrSvg(url(k)) + '<span>Skann for å kjøpe</span></div></div></article>';
    }).join('');
    html += HYLLE.map(function (pid) {
      var p = PROD[pid];
      var info = p.pant ? 'Har du med tom flaske, byter du. Ny flaske: + ' + kr(FLASKE) + '.' : 'Skann éin gong per vare du tek';
      return '<article class="etikett hylle"><div class="et-topp">' + logo + '<span class="caps">Hyllekode</span></div>' +
        '<h3>' + esc(p.namn) + '</h3><p class="et-tekst">' + esc(p.tekst) + '</p>' +
        '<div class="et-midt"><div><p class="et-pris">' + kr(p.pris) + '</p><p>' + info + '</p></div>' +
        '<div class="et-qr">' + qrSvg(url(hylleKode(pid))) + '<span>Skann for å kjøpe</span></div></div></article>';
    }).join('');
    $('#ark').innerHTML = html;
    $('#doer-qr').innerHTML = qrSvg(base(), 6);
    $('#testliste').innerHTML = PAKKAR.map(function (pk) {
      var p = PROD[pk.p];
      return '<li><button class="btn" data-test="' + esc(lagKode(pk)) + '">' + esc(p.namn) + (p.vekt ? ' ' + vekt(pk.g) : '') + '<span>' + kr(pris(p, pk.g)) + '</span></button></li>';
    }).join('') + HYLLE.map(function (pid) {
      return '<li><button class="btn" data-test="' + esc(hylleKode(pid)) + '">' + esc(PROD[pid].namn) + '<span>' + kr(PROD[pid].pris) + '</span></button></li>';
    }).join('');
  }


  // ---------- Lager ----------
  // Stk-varer (egg, mjølk) blir lagde inn med knappar, utan etikett. Vektpakkar har status per pakke.
  // Prototype: lagra på telefonen. I den ferdige løysinga ligg dette i databasen saman med betalinga.
  var lager = hent('lager2', { stk: {}, flaskerUte: 0, logg: [] });
  var EINING = { egg12: 'kartongar', egg30: 'brett', mjolk: 'flasker', kjolebag: 'stk' };
  function lagreLager() { lagre('lager2', lager); }
  function nar() { return new Date().toLocaleString('nb-NO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  function endreLager(pid, n, kvifor) {
    lager.stk[pid] = (lager.stk[pid] || 0) + n;
    lager.logg.unshift(nar() + ' · ' + PROD[pid].namn + ' ' + (n > 0 ? '+' : '') + n + ' (' + kvifor + ')');
    lager.logg = lager.logg.slice(0, 30);
    lagreLager();
  }
  function trekkFraLager(linjer) {
    linjer.forEach(function (l) {
      if (l.hylle) endreLager(l.pid, -(l.n || 1), 'sal');
      if (l.pantLinje) lager.flaskerUte += (l.n || 1);
    });
    lagreLager();
  }
  function teiknLager() {
    $('#lgStk').innerHTML = HYLLE.map(function (pid) {
      var n = lager.stk[pid] || 0, p = PROD[pid];
      var ekstra = pid === 'mjolk' ? '<small>Glasflasker hos kundar: ' + lager.flaskerUte + '</small>' : '';
      return '<div class="lg-kort"><div class="lg-topp"><div><b>' + esc(p.namn) + '</b><small>' + kr(p.pris) + ' · ' + EINING[pid] + ' i butikken</small>' + ekstra + '</div>' +
        '<span class="lg-tal' + (n < 0 ? ' neg' : '') + '">' + n + '</span></div>' +
        '<div class="lg-knappar"><button data-lg="' + pid + '" data-n="-1" aria-label="Ta ut éin">−1</button>' +
        '<button class="pluss" data-lg="' + pid + '" data-n="1">+1</button><button class="pluss" data-lg="' + pid + '" data-n="5">+5</button><button class="pluss" data-lg="' + pid + '" data-n="10">+10</button></div></div>';
    }).join('');
    var g = {};
    PAKKAR.forEach(function (pk) {
      var r = g[pk.p] || (g[pk.p] = { lager: 0, g: 0, seld: 0 });
      if (seld.indexOf(pk.id) >= 0) r.seld++; else { r.lager++; r.g += pk.g; }
    });
    $('#lgVekt').innerHTML = Object.keys(g).map(function (pid) {
      var r = g[pid];
      return '<tr><td>' + esc(PROD[pid].namn) + '</td><td>' + r.lager + '</td><td>' + (r.g ? (r.g / 1000).toFixed(1).replace('.', ',') : '–') + '</td><td>' + r.seld + '</td></tr>';
    }).join('');
    $('#lgLogg').innerHTML = lager.logg.length ? lager.logg.slice(0, 10).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') : '<li>Ingen endringar enno.</li>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-lg]'); if (!b) return;
    var n = +b.dataset.n, pid = b.dataset.lg;
    endreLager(pid, n, n > 0 ? 'lagt inn' : 'uttak/svinn');
    teiknLager();
    toast(esc(PROD[pid].namn) + ': ' + (n > 0 ? '+' : '') + n + ' · no ' + (lager.stk[pid] || 0) + ' ' + EINING[pid]);
  });

  // ---------- Ruting ----------
  function ruting() {
    var h = location.hash;
    if (h.indexOf('#v=') === 0) {
      history.replaceState(null, '', base()); vis('#korg'); leggTil(h); return;
    }
    // Etikettar og lager her er berre testdata på telefonen, så dei høyrer til prototypen
    if (h === '#varer') visVarer();
    else if (h === '#etikettar' && !API) vis('#etikettar');
    else if (h === '#lager' && !API) { teiknLager(); vis('#lager'); }
    else vis('#korg');
  }
  window.addEventListener('hashchange', ruting);

  pantTekst(FLASKE);
  document.querySelectorAll('[data-gave],#sjekkSaldo').forEach(function (b) { b.hidden = !API; });
  if (API) $('#protoLenkjer').hidden = true; else lagEtikettar();
  teikn();
  ruting();
  if (API) { friskKort(); gjenoppta(); }
})();
