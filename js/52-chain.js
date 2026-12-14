/* Relasi akun (data tabular): identitas baris (qty×harga=total, a±b=c), saldo berjalan,
   konsistensi rasio antarperiode (±5% adaptif), dan tarif PPN. */
(function (FX) {
  'use strict';
  var C = {};
  var EPS = 1e-9;

  function V(row, j) {
    var c = row.c[j];
    return c && c.v != null && isFinite(c.v) && !c.pct ? c.v : null;
  }
  function close(x, y, rel) { return Math.abs(x - y) <= Math.max(1, (rel || 0.005) * Math.abs(y)); }
  function rowText(row) {
    var out = [], i;
    for (i = 0; i < row.c.length && out.length < 4; i++) if (row.c[i] && row.c[i].raw !== '') out.push(row.c[i].raw);
    return out.join(' · ');
  }
  function colName(ds, j) { return ds.columns[j] ? ds.columns[j].name : ('kolom ' + (j + 1)); }
  function numCols(ds) {
    var out = [], j;
    for (j = 0; j < ds.columns.length; j++) if (ds.columns[j].role === 'amount') out.push({ j: j, name: ds.columns[j].name });
    return out;
  }
  function fmt(id) {
    var n = function (a) { return 'kolom "' + a.name + '"'; };
    return id.kind === 'mul' ? n(id.a) + ' × ' + n(id.b) + ' = ' + n(id.c)
      : id.kind === 'add' ? n(id.a) + ' + ' + n(id.b) + ' = ' + n(id.c)
        : id.kind === 'sub' ? n(id.a) + ' − ' + n(id.b) + ' = ' + n(id.c) : n(id.b) + ' − ' + n(id.a) + ' = ' + n(id.c);
  }
  function valueOf(id, x, y) { return id.kind === 'mul' ? x * y : id.kind === 'add' ? x + y : id.kind === 'sub' ? x - y : y - x; }

  /* ---------- identitas antarkolom ---------- */
  function detectIdentities(ds, cols) {
    var rows = ds.rows, n = rows.length, K = cols.length, out = [], a, b, c, s;
    if (K < 3 || K > 12 || n < 8) return out;
    var idx = [], step = Math.max(1, Math.ceil(n / 1500));
    for (s = 0; s < n; s += step) idx.push(s);
    for (a = 0; a < K; a++) {
      for (b = a + 1; b < K; b++) {
        var ab = [];
        idx.forEach(function (i) {
          var x = V(rows[i], cols[a].j), y = V(rows[i], cols[b].j);
          if (x != null && y != null && Math.abs(x) > EPS && Math.abs(y) > EPS) ab.push({ i: i, x: x, y: y });
        });
        if (ab.length < 8) continue;
        for (c = 0; c < K; c++) {
          if (c === a || c === b) continue;
          var m = 0, prod = 0, add = 0, sub1 = 0, sub2 = 0;
          ab.forEach(function (r) {
            var z = V(rows[r.i], cols[c].j);
            if (z == null) return;
            m++;
            if (close(r.x * r.y, z)) prod++;
            if (close(r.x + r.y, z)) add++;
            if (close(r.x - r.y, z)) sub1++;
            if (close(r.y - r.x, z)) sub2++;
          });
          if (m < 8) continue;
          var best = Math.max(prod, add, sub1, sub2);
          if (best / m < 0.85) continue;
          var kind = best === prod ? 'mul' : best === add ? 'add' : best === sub1 ? 'sub' : 'rsub';
          out.push({ kind: kind, a: cols[a], b: cols[b], c: cols[c] });
        }
      }
    }
    return out;
  }

  /* ---------- saldo berjalan ---------- */
  function descending(ds, rows) {
    var dateCols = [], j, dated = [], i;
    for (j = 0; j < ds.columns.length; j++) if (ds.columns[j].role === 'date') dateCols.push(j);
    if (!dateCols.length) return false;
    for (i = 0; i < rows.length; i++) {
      for (j = 0; j < dateCols.length; j++) { var c = rows[i].c[dateCols[j]]; if (c && c.ts != null) { dated.push(c.ts); break; } }
    }
    if (dated.length < 10) return false;
    var q = Math.floor(dated.length / 5), h1 = 0, h2 = 0, k;
    for (k = 0; k < q; k++) { h1 += dated[k]; h2 += dated[dated.length - 1 - k]; }
    return h1 / q > h2 / q + 86400000;
  }
  function candidates(cols, cj) {
    var out = [], a, b;
    cols.forEach(function (x) { if (x.j === cj) return; out.push({ cols: [x.j], sign: [1] }); out.push({ cols: [x.j], sign: [-1] }); });
    for (a = 0; a < cols.length; a++) for (b = a + 1; b < cols.length; b++) {
      if (cols[a].j === cj || cols[b].j === cj) continue;
      out.push({ cols: [cols[a].j, cols[b].j], sign: [1, -1] });
      out.push({ cols: [cols[b].j, cols[a].j], sign: [1, -1] });
    }
    return out;
  }
  function candOf(cd, row) {
    // sel kosong pada kolom debit/kredit dianggap 0 (bukan teks yang tak bisa dibaca)
    var cand = 0, j, w;
    for (j = 0; j < cd.cols.length; j++) {
      w = V(row, cd.cols[j]);
      if (w == null) { var c = row.c[cd.cols[j]]; if (c && c.raw !== '') return null; w = 0; }
      cand += cd.sign[j] * w;
    }
    return cand;
  }
  function detectBalance(ds, cols) {
    var rows = ds.rows, n = rows.length, best = null, list = descending(ds, rows) ? rows.slice().reverse() : rows;
    cols.slice(0, 12).forEach(function (c) {
      var diffs = [], i, v, pv = null;
      for (i = 0; i < n && diffs.length < 1500; i++) {
        v = V(list[i], c.j);
        if (v == null) continue;
        if (pv != null) diffs.push({ d: v - pv, row: list[i] });
        pv = v;
      }
      if (diffs.length < 10) return;
      var top = null;
      candidates(cols.slice(0, 12), c.j).forEach(function (cd) {
        var tested = 0, ok = 0, cand;
        diffs.forEach(function (df) {
          cand = candOf(cd, df.row);
          if (cand == null || Math.abs(cand) <= 0.5) return;
          tested++;
          if (close(df.d, cand)) ok++;
        });
        if (tested >= 5 && ok / tested >= 0.9 && (!top || ok > top.ok)) top = { cd: cd, ok: ok, tested: tested };
      });
      if (!top) return;
      // verifikasi penuh pada semua pasangan baris berurutan
      var viol = [], ev = 0, prev = null, i2, x, candv, d;
      for (i2 = 0; i2 < n; i2++) {
        x = V(list[i2], c.j);
        if (x == null) continue;
        if (prev != null) {
          candv = candOf(top.cd, list[i2]);
          if (candv != null) {
            ev++;
            d = x - prev;
            if (Math.abs(candv) <= 0.5 ? Math.abs(d) > 0.5 : !close(d, candv)) viol.push({ row: list[i2].n, text: rowText(list[i2]), expect: prev + candv, got: x });
          }
        }
        prev = x;
      }
      if (ev >= 10 && (!best || ev > best.evaluated)) best = { col: c, cd: top.cd, violations: viol, evaluated: ev, reversed: list !== rows };
    });
    return best;
  }

  /* ---------- konsistensi rasio ---------- */
  var RE_REV = /pendapatan|penjualan|revenue|sales|omzet/;
  var PAIRS = [
    { key: 'margin', y: /hpp|cogs|beban pokok|harga pokok|cost of|biaya produksi/, x: RE_REV },
    { key: 'laba', y: /laba kotor|gross profit|laba bruto/, x: RE_REV },
    { key: 'lajuur', y: /laba|profit|earnings|ebit/, x: RE_REV },
    { key: 'kas', y: /arus kas|kas operasi|operating cash|cash ?flow|penerimaan kas/, x: RE_REV }
  ];
  function colMatches(cols, re) {
    for (var i = 0; i < cols.length; i++) if (re.test(cols[i].name.toLowerCase())) return cols[i];
    return null;
  }
  function ratioStats(rows, yj, xj) {
    var rs = [], i, y, x, r;
    for (i = 0; i < rows.length; i++) {
      y = V(rows[i], yj); x = V(rows[i], xj);
      if (y == null || x == null || Math.abs(x) < EPS) continue;
      r = y / x;
      if (isFinite(r)) rs.push({ i: i, r: r });
    }
    if (rs.length < 8) return null;
    var med = FX.F.median(rs.map(function (o) { return o.r; }));
    if (!isFinite(med) || Math.abs(med) < 1e-9) return null;
    var mad = FX.F.median(rs.map(function (o) { return Math.abs(o.r - med); })) * 1.4826, k;
    var band = Math.max(0.05 * Math.abs(med), 3.5 * mad), viol = [];
    for (k = 0; k < rs.length; k++) if (Math.abs(rs[k].r - med) > band) viol.push({ row: rows[rs[k].i].n, text: rowText(rows[rs[k].i]), ratio: rs[k].r });
    return { med: med, mad: mad, band: band, evaluated: rs.length, violations: viol };
  }
  /* rasio antarperiode; kolom yang sudah dijelaskan identitas/saldo/pajak dilewati pada pasangan generik
     (mis. harga ÷ total hanya berubah karena qty) agar tidak muncul temuan ganda */
  function ratioChecks(ds, cols, skip) {
    skip = skip || {};
    var rows = ds.rows, out = [], used = {}, a, b;
    PAIRS.forEach(function (p) {
      var y = colMatches(cols, p.y), x = colMatches(cols, p.x);
      if (!y || !x || y.j === x.j || used[y.j + ':' + x.j]) return;
      var st = ratioStats(rows, y.j, x.j);
      if (!st) return;
      used[y.j + ':' + x.j] = 1;
      out.push({ key: 'rasio-' + p.key, y: y, x: x, st: st, named: true });
    });
    if (cols.length >= 2 && cols.length <= 9) {
      var gen = [], st;
      for (a = 0; a < cols.length; a++) for (b = 0; b < cols.length; b++) {
        if (a === b || used[cols[a].j + ':' + cols[b].j] || skip[cols[a].j] || skip[cols[b].j]) continue;
        st = ratioStats(rows, cols[a].j, cols[b].j);
        if (st && st.evaluated >= 10 && st.mad / Math.abs(st.med) < 0.12) gen.push({ key: 'rasio-umum', y: cols[a], x: cols[b], st: st, named: false, cv: st.mad / Math.abs(st.med) });
      }
      gen.sort(function (p, q) { return p.cv - q.cv; });
      out = out.concat(gen.slice(0, 2));
    }
    return out;
  }

  /* ---------- tarif PPN ---------- */
  var LAWFUL_ALL = [0.10, 0.11, 0.12];
  function lawfulAt(ts) {
    if (ts == null) return LAWFUL_ALL;
    if (ts < Date.UTC(2022, 3, 1)) return [0.10];
    if (ts < Date.UTC(2025, 0, 1)) return [0.11];
    return [0.11, 0.12];
  }
  var RE_VAT = /ppn|vat|gst|pb1/;
  var RE_TAX_ANY = /ppn|vat|gst|pb1|pajak|tax/;
  var RE_BASE = /subtotal|sub total|dpp|nilai faktur|dasar pengenaan|netto|net|jumlah|total|nilai|tagih|amount|gross/;
  var RE_TOTAL = /total|nilai tagih|grand|jumlah tagih|tagihan/;
  function near(r, lawful) {
    for (var k = 0; k < lawful.length; k++) if (Math.abs(r - lawful[k]) <= 0.05 * lawful[k]) return true;
    return false;
  }
  function taxCheck(ds, cols) {
    var rows = ds.rows, best = null;
    var taxCols = cols.filter(function (c) { return RE_VAT.test(c.name.toLowerCase()); });
    if (!taxCols.length) return null;
    var bases = cols.filter(function (c) { return !RE_TAX_ANY.test(c.name.toLowerCase()) && RE_BASE.test(c.name.toLowerCase()); });
    if (!bases.length) return null;
    taxCols.forEach(function (t) {
      bases.forEach(function (b) {
        var ev = 0, viol = [], rates = {}, zero = 0, incl = RE_TOTAL.test(b.name.toLowerCase());
        rows.forEach(function (row) {
          var tax = V(row, t.j), base = V(row, b.j);
          if (tax == null || base == null || Math.abs(base) < EPS) return;
          ev++;
          var r = tax / base, ok = near(r, lawfulAt(rowTs(row, ds))), lawful;
          if (!ok && incl && Math.abs(base - tax) > EPS) { lawful = lawfulAt(rowTs(row, ds)); if (near(tax / (base - tax), lawful)) ok = true; }
          if (Math.abs(r) < 0.0005) { zero++; ok = true; }
          var key = (Math.round(r * 1000) / 10).toFixed(1);
          rates[key] = (rates[key] || 0) + 1;
          if (!ok) viol.push({ row: row.n, text: rowText(row), rate: r });
        });
        if (ev < 5) return;
        var counts = Object.keys(rates).map(function (kk) { return rates[kk]; }).sort(function (p, q) { return q - p; });
        var cover = (counts[0] + (counts[1] || 0)) / ev;
        // pasangan kolom hanya bermakna bila tarifnya mengumpul di maksimal dua kelompok (mis. 11% dan 0%)
        if (cover < 0.7) return;
        if (!best || viol.length > best.violations.length) best = { tax: t, base: b, violations: viol, evaluated: ev, zero: zero, rates: rates, cover: cover };
      });
    });
    return best;
  }
  function rowTs(row, ds) {
    for (var j = 0; j < row.c.length; j++) if (ds.columns[j].role === 'date' && row.c[j] && row.c[j].ts != null) return row.c[j].ts;
    return null;
  }

  /* ---------- orkestrator ---------- */
  C.run = function (ds) {
    var cols = numCols(ds), checks = [], ids, bal, tax, skip = {};
    if (cols.length >= 3) {
      ids = detectIdentities(ds, cols);
      ids.forEach(function (id) {
        var viol = [], ev = 0;
        ds.rows.forEach(function (row) {
          var x = V(row, id.a.j), y = V(row, id.b.j), z = V(row, id.c.j);
          if (x == null || y == null || z == null) return;
          ev++;
          var e = valueOf(id, x, y);
          if (!close(e, z)) viol.push({ row: row.n, text: rowText(row), expect: e, got: z });
        });
        if (ev >= 8) checks.push({ key: 'identitas-' + id.a.j + '-' + id.b.j + '-' + id.c.j, kind: 'ident', expr: fmt(id), violations: viol, evaluated: ev, strict: true });
        skip[id.a.j] = skip[id.b.j] = skip[id.c.j] = 1;
      });
    }
    if (cols.length >= 2) {
      bal = detectBalance(ds, cols);
      if (bal) {
        var parts = bal.cd.cols.map(function (j, k) { return (k ? (bal.cd.sign[k] > 0 ? ' + ' : ' − ') : (bal.cd.sign[k] > 0 ? '' : '−')) + 'kolom "' + colName(ds, j) + '"'; }).join('');
        checks.push({
          key: 'saldo-' + bal.col.j, kind: 'balance', expr: 'saldo(i) = saldo(i−1) ' + (bal.cd.sign[0] > 0 ? '+ ' : '− ') + parts.replace(/^[−]\s?/, ''),
          col: bal.col.name, violations: bal.violations, evaluated: bal.evaluated, strict: true, reversed: bal.reversed
        });
        skip[bal.col.j] = 1;
        bal.cd.cols.forEach(function (j) { skip[j] = 1; });
      }
      tax = taxCheck(ds, cols);
      if (tax) {
        checks.push({
          key: 'ppn-' + tax.tax.j + '-' + tax.base.j, kind: 'tax', y: tax.tax.name, x: tax.base.name,
          violations: tax.violations, evaluated: tax.evaluated, strict: true, zero: tax.zero, rates: tax.rates
        });
        skip[tax.tax.j] = skip[tax.base.j] = 1;
      }
      ratioChecks(ds, cols, skip).forEach(function (rc) {
        checks.push({
          key: rc.key + '-' + rc.y.j + '-' + rc.x.j, kind: 'ratio', y: rc.y.name, x: rc.x.name,
          violations: rc.st.violations, evaluated: rc.st.evaluated, strict: false, med: rc.st.med, band: rc.st.band, named: rc.named
        });
      });
    }
    checks.forEach(function (ch) {
      ch.rate = ch.evaluated ? ch.violations.length / ch.evaluated : 0;
      ch.score = Math.min(100, Math.round(Math.max(ch.strict ? ch.violations.length * 10 : 0, ch.rate * (ch.strict ? 200 : 150))));
      ch.sev = !ch.violations.length ? 'pass' : ch.score >= 60 ? 'high' : ch.score >= 30 ? 'medium' : 'low';
    });
    var app = checks.filter(function (c) { return c.evaluated >= 5; });
    var score = app.length ? Math.round(app.reduce(function (s, c) { return s + c.score; }, 0) / app.length) : null;
    return { checks: checks, score: score, findings: C.findings(checks, ds), note: app.length ? app.length + ' pemeriksaan dijalankan' : 'tidak ada kolom numerik yang dapat diuji' };
  };

  var TITLES = {
    ident: function (c) { return c.violations.length ? 'Identitas baris dilanggar: ' + c.expr : 'Identitas baris terpenuhi: ' + c.expr; },
    balance: function (c) { return c.violations.length ? 'Saldo berjalan tidak konsisten (' + c.col + ')' : 'Saldo berjalan konsisten (' + c.col + ')'; },
    ratio: function (c) { return c.violations.length ? 'Rasio "' + c.y + '" / "' + c.x + '" melonjak/anjlok pada beberapa baris' : 'Rasio "' + c.y + '" / "' + c.x + '" stabil'; },
    tax: function (c) { return c.violations.length ? 'Tarif PPN tidak wajar pada kolom "' + c.y + '"' : 'Tarif PPN sesuai pada kolom "' + c.y + '"'; }
  };
  C.findings = function (checks) {
    return checks.filter(function (c) { return c.evaluated >= 5; }).map(function (c) {
      var top = c.rates ? Object.keys(c.rates).sort(function (a, b) { return c.rates[b] - c.rates[a]; }).slice(0, 4).map(function (r) { return r + '% (' + FX.num(c.rates[r]) + ' baris)'; }).join(', ') : '';
      var ev = [{ label: 'Baris dievaluasi', value: FX.num(c.evaluated) }, { label: 'Pelanggaran', value: FX.num(c.violations.length) + ' (' + FX.pct(c.rate, 1) + ')' }];
      if (c.med != null) ev.push({ label: 'Rasio median', value: FX.x(c.med, 4) }, { label: 'Toleransi (adaptif)', value: '±' + FX.pct(c.band, 1) + ' dari median' });
      if (top) ev.push({ label: 'Tarif teramati', value: top });
      var nv = c.violations.length, ne = FX.num(c.evaluated), detail, rec;
      if (c.kind === 'ident') {
        detail = 'Setiap baris seharusnya memenuhi ' + c.expr + ' (toleransi 0,5% atau 1 satuan). ' + FX.num(nv) + ' dari ' + ne + ' baris tidak memenuhinya.';
        rec = nv ? 'Ambil dokumen sumber untuk baris tidak cocok — selisih bisa berarti harga satuan atau total diubah setelah dihitung.' : 'Tidak ada tindakan; pertahankan sebagai bukti pemeriksaan.';
      } else if (c.kind === 'balance') {
        detail = 'Selisih saldo antarbaris berurutan seharusnya sama dengan mutasi baris tersebut (' + c.expr + (c.reversed ? '; baris dibaca dari tanggal terlama karena berkas tersusun menurun' : '') + '). ' + FX.num(nv) + ' dari ' + ne + ' baris tidak cocok.';
        rec = nv ? 'Cocokkan mutasi baris bermasalah dengan rekening koran; selisih saldo berulang pada satu periode perlu ditelusuri.' : 'Tidak ada tindakan; pertahankan sebagai bukti pemeriksaan.';
      } else if (c.kind === 'ratio') {
        detail = 'Rasio "' + c.y + '" terhadap "' + c.x + '" stabil di ' + FX.x(c.med, 4) + '. ' + FX.num(nv) + ' dari ' + ne + ' baris keluar dari pita ±' + FX.pct(c.band, 1) + ' (5% dari median atau 3,5× simpangan absolut median, mana yang lebih longgar).';
        rec = nv ? 'Periode dengan rasio melonjak/anjlok perlu dicek: reklasifikasi beban, posting ganda, atau angka dasar yang diubah.' : 'Tidak ada tindakan; pertahankan sebagai bukti pemeriksaan.';
      } else {
        detail = 'Rasio kolom "' + c.y + '" terhadap "' + c.x + '" dibandingkan dengan tarif PPN yang berlaku: 10% (sampai 31 Mar 2022), 11% (1 Apr 2022–31 Des 2024, dan sejak 2025 untuk bukan barang mewah), 12% (sejak 1 Jan 2025 untuk barang mewah), dengan toleransi ±5%' + (c.zero ? '. ' + FX.num(c.zero) + ' baris tanpa pajak tidak dihitung pelanggaran' : '') + '. ' + FX.num(nv) + ' dari ' + ne + ' baris memakai tarif lain.';
        rec = nv ? 'Periksa faktur asli baris bermasalah: tarif yang bukan tarif sah menandakan pajak dihitung atau diedit manual.' : 'Tidak ada tindakan; pertahankan sebagai bukti pemeriksaan.';
      }
      return {
        id: c.key, sev: c.sev, title: TITLES[c.kind](c), detail: detail, evidence: ev, rec: rec,
        rows: c.violations.slice(0, 12).map(function (v) { return { row: v.row, text: v.text, expect: v.expect, got: v.got, ratio: v.rate || v.ratio }; })
      };
    });
  };
  C.detectIdentities = detectIdentities;
  C.close = close;
  FX.C = C;
})(window.FX);
