/* Penyimpanan: jejak audit di basis data IndexedDB ('forensix', tabel 'history');
   bila IndexedDB tidak tersedia (mode privat, file://, kuota penuh) cadangan localStorage
   atau memori dipakai agar aplikasi tetap jalan. */
(function (FX) {
  'use strict';
  var S = { mode: 'memori', max: 300 };
  var db = null, mem = [], LS = 'forensix.history';

  function lsAvail() { try { localStorage.setItem('_fx', '1'); localStorage.removeItem('_fx'); return true; } catch (e) { return false; } }
  function fromLS() { try { var r = localStorage.getItem(LS); return r ? JSON.parse(r) : []; } catch (e) { return []; } }
  function toLS() { try { localStorage.setItem(LS, JSON.stringify(mem)); } catch (e) { /* kuota penuh: tetap di memori */ } }
  function sortAll(a) { return a.slice().sort(function (x, y) { return y.date - x.date; }); }

  S.init = function () {
    return new Promise(function (resolve) {
      var done = false;
      function finish() { if (!done) { done = true; resolve(S); } }
      setTimeout(finish, 3000); // IndexedDB menggantung → lanjut dengan mode memori
      if (!window.indexedDB) { S.fallback(); finish(); return; }
      var req;
      try { req = indexedDB.open('forensix', 1); } catch (e) { S.fallback(); finish(); return; }
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains('history')) d.createObjectStore('history', { keyPath: 'code' });
      };
      req.onsuccess = function () {
        db = req.result;
        db.onversionchange = function () { try { db.close(); } catch (e) { /* abaikan */ } db = null; };
        // uji tulis: pada beberapa browser mode privat membuat transaksi gagal
        S.add({ code: '__fx_probe', probe: true }).then(function () { return S.remove('__fx_probe'); }).then(function () {
          S.mode = 'indexeddb'; S.refresh().then(finish, finish);
        }, function () { db = null; S.fallback(); finish(); });
      };
      req.onerror = function () { S.fallback(); finish(); };
    });
  };
  S.fallback = function () { S.mode = lsAvail() ? 'localstorage' : 'memori'; mem = fromLS(); };
  S.refresh = function () {
    if (!db) return Promise.resolve(mem);
    return new Promise(function (res) {
      var t = db.transaction('history', 'readonly'), r = t.objectStore('history').getAll();
      r.onsuccess = function () { mem = sortAll(r.result || []); res(mem); };
      r.onerror = function () { res(mem); };
    });
  };
  function tx(mode, fn) {
    return new Promise(function (res, rej) {
      var t = db.transaction('history', mode), req = fn(t.objectStore('history'));
      t.oncomplete = function () { res(req && req.result); };
      t.onerror = function () { rej(t.error || new Error('transaksi gagal')); };
      t.onabort = function () { rej(t.error || new Error('transaksi dibatalkan')); };
    });
  }
  S.add = function (e) {
    if (db) {
      return tx('readwrite', function (st) { return st.put(e); }).then(function () { return S.refresh(); }).then(function () { return e; });
    }
    mem = mem.filter(function (x) { return x.code !== e.code; });
    mem.unshift(e);
    if (mem.length > S.max) mem.length = S.max;
    toLS();
    return Promise.resolve(e);
  };
  S.all = function () { return Promise.resolve(mem); };
  S.get = function (code) {
    if (db) return tx('readonly', function (st) { return st.get(code); });
    return Promise.resolve(mem.filter(function (x) { return x.code === code; })[0] || null);
  };
  S.remove = function (code) {
    if (db) return tx('readwrite', function (st) { return st.delete(code); }).then(function () { return S.refresh(); });
    mem = mem.filter(function (x) { return x.code !== code; });
    toLS();
    return Promise.resolve();
  };
  S.clear = function () {
    if (db) return tx('readwrite', function (st) { return st.clear(); }).then(function () { return S.refresh(); });
    mem = [];
    toLS();
    return Promise.resolve();
  };
  S.stats = function () {
    var audits = mem.length, findings = 0, sum = 0, scored = 0, last = null, i;
    for (i = 0; i < mem.length; i++) {
      findings += mem[i].findings || 0;
      if (mem[i].score != null) { sum += mem[i].score; scored++; }
      if (!last || mem[i].date > last) last = mem[i].date;
    }
    return { audits: audits, findings: findings, avg: scored ? Math.round(sum / scored) : null, last: last, mode: S.mode };
  };
  /* hasil analisis versi ringkas (tanpa larik skor per catatan) agar muat di basis data */
  // peta 3D dari riwayat: semua pencilan bila muat + contoh titik lain (maksimal ±900 titik)
  function vizLite(fo) {
    if (!fo || !fo.viz || !fo.scores || !fo.flag) return null;
    var v = fo.viz.v, pos = fo.viz.pos, pg = fo.viz.page, fl = fo.flag, sc = fo.scores, outs = [], rest = [], i;
    for (i = 0; i < v.length; i++) (fl[i] ? outs : rest).push(i);
    var pick = function (arr, max) { var st = arr.length > max ? arr.length / max : 1, o = []; for (var k = 0; k < arr.length && o.length < max; k += st) o.push(arr[k | 0]); return o; };
    var keep = pick(outs, 520).concat(pick(rest, 380));
    return { v: keep.map(function (k) { return v[k]; }), pos: keep.map(function (k) { return pos[k]; }), page: keep.map(function (k) { return pg[k]; }), flag: keep.map(function (k) { return fl[k]; }), score: keep.map(function (k) { return sc[k]; }) };
  }
  S.compact = function (res) {
    var b = res.benford;
    return {
      score: res.score, level: res.level, levelLabel: res.levelLabel, levelNote: res.levelNote,
      components: res.components, counts: res.counts, sens: res.sens, notes: res.notes || [],
      numbersTotal: res.numbersTotal, popCount: res.popCount,
      findings: res.findings.map(function (f) { return { id: f.id, sev: f.sev, title: f.title, detail: f.detail, evidence: f.evidence || [], rec: f.rec, rows: (f.rows || []).slice(0, 12) }; }),
      benford: b ? { n: b.n, digits: b.digits, second: b.second, mad: b.mad, chi2: b.chi2, p: b.p, noise: b.noise, ratio: b.ratio, label: b.label, two: b.two } : null,
      chain: res.chain ? { score: res.chain.score, note: res.chain.note, checks: (res.chain.checks || []).map(function (c) {
        var o = { violations: (c.violations || []).slice(0, 12) }, keep = ['key', 'kind', 'expr', 'evaluated', 'score', 'sev', 'rate', 'ok', 'page', 'col', 'y', 'x', 'strict', 'med', 'band', 'total', 'items', 'computed', 'actual', 'paid', 'tax', 'base', 'printed', 'lawful', 'top'], k2;
        for (k2 = 0; k2 < keep.length; k2++) if (c[keep[k2]] !== undefined) o[keep[k2]] = c[keep[k2]];
        return o;
      }) } : null,
      forest: res.forest ? { n: res.forest.n, psi: res.forest.psi, depth: res.forest.depth, trees: res.forest.trees, threshold: res.forest.threshold, cap: res.forest.cap, rate: res.forest.rate, meanScore: res.forest.meanScore, maxScore: res.forest.maxScore, score: res.forest.score, sens: res.forest.sens, weekend: res.forest.weekend, negative: res.forest.negative, round: res.forest.round, repaired: res.forest.repaired, features: res.forest.features, outliers: res.forest.outliers.slice(0, 15), vizLite: vizLite(res.forest) } : null,
      integ: res.integ ? { score: res.integ.score, note: res.integ.note } : null
    };
  };
  FX.S = S;
})(window.FX);
