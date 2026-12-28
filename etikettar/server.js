// Kopling til butikkserveren for sidene vi brukar sjølve (etikettstasjon, eggplakat, lager).
// Nøkkelen er ADMIN_NOKKEL på serveren. Han blir skriven inn éin gong og ligg berre i denne nettlesaren.
window.FH_SERVER = (function () {
  'use strict';
  var ADRESSE = 'https://fredheim-butikk-server.dskorge.workers.dev', K = 'fh_admin';
  function nokkel() { try { return localStorage.getItem(K) || ''; } catch (e) { return ''; } }
  function sett(v) { try { if (v) localStorage.setItem(K, v); else localStorage.removeItem(K); } catch (e) {} }
  function api(sti, data, n) {
    return fetch(ADRESSE + '/api/admin/' + sti, {
      method: data ? 'POST' : 'GET', body: data ? JSON.stringify(data) : undefined,
      headers: Object.assign({ Authorization: 'Bearer ' + (n || nokkel()) }, data ? { 'Content-Type': 'application/json' } : {})
    }).catch(function () { throw new Error('Får ikkje kontakt med serveren. Sjekk nettet.'); })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (r.ok) return d;
          var e = new Error(r.status === 401 ? 'Feil nøkkel.' : d.melding || 'Serveren svara med feil ' + r.status + '.'); e.status = r.status; throw e;
        });
      });
  }
  return {
    aktiv: function () { return !!nokkel(); },
    api: api,
    loggInn: function (n) { n = n.trim(); return api('lager', null, n).then(function (d) { sett(n); return d; }); },
    loggUt: function () { sett(''); },
    // 96 tilfeldige bit, same form som serveren lagar
    nyId: function () { return btoa(String.fromCharCode.apply(null, crypto.getRandomValues(new Uint8Array(12)))).replace(/\+/g, '-').replace(/\//g, '_'); }
  };
})();
