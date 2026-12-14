/* Model AI: Isolation Forest (100 pohon, psi = min(256, n)) dengan RNG berbibit —
   hasil dapat direproduksi untuk data yang sama. */
(function (FX) {
  'use strict';
  var IF = {};
  var EULER = 0.5772156649015329;
  var TREES = 100;
  var SENS = { low: { thr: 0.62, cap: 0.02 }, normal: { thr: 0.585, cap: 0.05 }, high: { thr: 0.55, cap: 0.08 } };

  function cFactor(size) {
    if (size <= 1) return 0;
    var s = size - 1;
    return 2 * (Math.log(s) + EULER) - 2 * s / size;
  }
  IF.cFactor = cFactor;

  function buildTree(X, sample, rnd, hlim, cap) {
    var f = new Int32Array(cap), l = new Int32Array(cap), r = new Int32Array(cap), size = new Int32Array(cap), p = new Float64Array(cap);
    var count = 0;
    function grow(items, depth) {
      var idx = count++;
      size[idx] = items.length; f[idx] = -1; l[idx] = -1; r[idx] = -1;
      if (depth >= hlim || items.length <= 1) return idx;
      var q = -1, lo, hi, t, i, v, dim = X[0].length;
      for (t = 0; t < 8; t++) {
        var cand = (rnd() * dim) | 0;
        lo = Infinity; hi = -Infinity;
        for (i = 0; i < items.length; i++) { v = X[items[i]][cand]; if (v < lo) lo = v; if (v > hi) hi = v; }
        if (hi > lo) { q = cand; break; }
      }
      if (q < 0) return idx;
      var split = lo + rnd() * (hi - lo), left = [], right = [], k;
      for (k = 0; k < items.length; k++) (X[items[k]][q] < split ? left : right).push(items[k]);
      if (!left.length || !right.length) return idx;
      f[idx] = q; p[idx] = split;
      l[idx] = grow(left, depth + 1);
      r[idx] = grow(right, depth + 1);
      return idx;
    }
    grow(sample, 0);
    return { f: f.subarray(0, count), l: l.subarray(0, count), r: r.subarray(0, count), size: size.subarray(0, count), p: p.subarray(0, count) };
  }
  function pathLen(tree, x) {
    var i = 0, d = 0;
    while (tree.f[i] >= 0) { i = x[tree.f[i]] < tree.p[i] ? tree.l[i] : tree.r[i]; d++; }
    return d + cFactor(tree.size[i]);
  }

  /* ---------- fitur per catatan ---------- */
  function trailingZeros(a) {
    if (Math.floor(a) !== a) return 0;
    var n = 0;
    while (a >= 10 && Math.round(a) % 10 === 0 && n < 7) { a = a / 10; n++; }
    return n;
  }
  function rowTs(row, ds) {
    for (var j = 0; j < row.c.length; j++) if (ds.columns[j] && ds.columns[j].role === 'date' && row.c[j] && row.c[j].ts != null) return row.c[j].ts;
    return null;
  }
  function rowText(row) {
    var out = [], i;
    for (i = 0; i < row.c.length && out.length < 4; i++) if (row.c[i] && row.c[i].raw !== '') out.push(row.c[i].raw);
    return out.join(' · ');
  }
  function finish(list, cols, names) {
    // buang fitur nyaris konstan (> 97% nilai sama) — tidak membawa informasi pemisahan
    var kept = [], i, q, cnt = {}, bestKey, bestN, vals;
    for (q = 0; q < cols.length; q++) {
      cnt = {};
      for (i = 0; i < list.length; i++) { var key = cols[q][i].toFixed(4); cnt[key] = (cnt[key] || 0) + 1; }
      bestKey = null; bestN = 0;
      for (var kk in cnt) if (cnt[kk] > bestN) { bestN = cnt[kk]; bestKey = kk; }
      if (list.length && bestN / list.length <= 0.97) kept.push(q);
    }
    if (kept.length < 1) kept = [0];
    for (i = 0; i < list.length; i++) list[i].f = kept.map(function (q2) { return cols[q2][i]; });
    return kept.map(function (q3) { return names[q3]; });
  }

  IF.records = function (ds, all) {
    var out = [], i, j, names;
    if (ds.kind === 'table') {
      var rows = ds.rows, cols = ds.columns, sums = {};
      rows.forEach(function (r) {
        r.c.forEach(function (c, jj) { if (c && c.v != null && !c.pct && cols[jj] && cols[jj].role === 'amount') sums[jj] = (sums[jj] || 0) + Math.abs(c.v); });
      });
      var primary = -1, best = -1;
      for (j in sums) if (sums[j] > best) { best = sums[j]; primary = +j; }
      if (primary < 0) {
        for (j = 0; j < cols.length; j++) if (cols[j].numeric) { primary = j; break; }
      }
      if (primary < 0) return out;
      var logs = [], poss = [], rds = [], dows = [], hrs = [], negs = [], avals = [], tss = [];
      rows.forEach(function (r, idx) {
        var c = r.c[primary];
        if (!c || c.v == null || c.pct) return;
        var a = Math.abs(c.v), ts = rowTs(r, ds), d = ts != null ? new Date(ts) : null;
        out.push({ row: r.n, text: rowText(r), v: c.v, ts: ts });
        avals.push(a); logs.push(Math.log10(a + 1)); poss.push(rows.length > 1 ? idx / (rows.length - 1) : 0.5); rds.push(trailingZeros(a) / 7);
        dows.push(d ? d.getUTCDay() / 6 : 0.5); hrs.push(d ? (d.getUTCHours() + d.getUTCMinutes() / 60) / 24 : 0.5); negs.push(c.v < 0 ? 1 : 0); tss.push(ts);
      });
      var n = out.length, locs = [], w;
      for (i = 0; i < n; i++) {
        var win = [];
        for (w = Math.max(0, i - 5); w < Math.min(n, i + 6); w++) if (w !== i) win.push(avals[w]);
        win.sort(function (a, b) { return a - b; });
        var med = win.length ? win[win.length >> 1] : avals[i];
        locs.push(FX.clamp(4 + Math.log10((avals[i] + 1) / (med + 1)), 0, 8) / 8);
      }
      names = finish(out, [logs, poss, rds, dows, hrs, locs, negs], ['log nilai', 'urutan', 'angka bulat', 'hari dalam pekan', 'jam', 'kontras dengan tetangga', 'bernilai negatif']);
      return out;
    }
    var nums = all.filter(function (x) { return x.v != null && x.v !== 0; });
    var nl = [], np = [], nr = [], av = [], nn = [];
    nums.forEach(function (x, idx) {
      var a = Math.abs(x.v);
      out.push({ page: x.page, line: x.line, text: x.text || x.raw, v: x.v, fixed: x.fixed, conf: x.conf });
      av.push(a); nl.push(Math.log10(a + 1)); np.push(nums.length > 1 ? idx / (nums.length - 1) : 0.5); nr.push(trailingZeros(a) / 7); nn.push(x.v < 0 ? 1 : 0);
    });
    var nl2 = out.length, loc2 = [];
    for (i = 0; i < nl2; i++) {
      var win2 = [];
      for (j = Math.max(0, i - 5); j < Math.min(nl2, i + 6); j++) if (j !== i) win2.push(av[j]);
      win2.sort(function (a, b) { return a - b; });
      var med2 = win2.length ? win2[win2 >> 1] : av[i];
      loc2.push(FX.clamp(4 + Math.log10((av[i] + 1) / (med2 + 1)), 0, 8) / 8);
    }
    finish(out, [nl, np, nr, loc2, nn], ['log nilai', 'urutan', 'angka bulat', 'kontras dengan tetangga', 'bernilai negatif']);
    return out;
  };

  IF.run = function (records, sens) {
    var cfg = SENS[sens] || SENS.normal, n = records.length, dim = records[0].f.length, q, i;
    var psi = Math.min(256, n), hlim = Math.ceil(Math.log2(psi)), c = cFactor(psi);
    // normalisasi fitur: kuantil 1%–99% agar beberapa ekstrem tidak menekan skala
    var mins = [], maxs = [], X = records.map(function (r) { return r.f; });
    for (q = 0; q < dim; q++) {
      var col = Float64Array.from(records.map(function (r) { return r.f[q]; })).sort();
      mins[q] = FX.F.quantile(col, 0.01); maxs[q] = FX.F.quantile(col, 0.99);
      if (!(maxs[q] > mins[q])) { mins[q] = col[0]; maxs[q] = col[col.length - 1]; }
      if (!(maxs[q] > mins[q])) { mins[q] = 0; maxs[q] = 1; }
    }
    for (i = 0; i < n; i++) for (q = 0; q < dim; q++) X[i][q] = FX.clamp((X[i][q] - mins[q]) / (maxs[q] - mins[q]), 0, 1);
    // bibit dari isi fitur → data sama memberi hasil sama
    var seed = 0x811c9dc5, t;
    for (i = 0; i < n; i += Math.max(1, Math.floor(n / 5000))) seed = FX.hash32(seed.toString(36) + '|' + X[i].map(function (v) { return v.toFixed(3); }).join(','));
    var rnd = FX.rng(seed), idx = new Int32Array(n), trees = [], cap = 2 * psi;
    for (i = 0; i < n; i++) idx[i] = i;
    for (t = 0; t < TREES; t++) {
      for (var j = 0; j < psi; j++) { var k = j + ((rnd() * (n - j)) | 0); var tmp = idx[j]; idx[j] = idx[k]; idx[k] = tmp; }
      trees.push(buildTree(X, Array.from(idx.subarray(0, psi)), rnd, hlim, cap));
    }
    var hsum = new Float64Array(n), scores = new Float64Array(n), tt;
    for (tt = 0; tt < TREES; tt++) for (i = 0; i < n; i++) hsum[i] += pathLen(trees[tt], X[i]);
    for (i = 0; i < n; i++) scores[i] = Math.pow(2, -(hsum[i] / TREES) / c);
    var order = Array.from({ length: n }, function (v2, i2) { return i2; }).sort(function (a, b) { return scores[b] - scores[a]; });
    var capN = Math.max(1, Math.round(cfg.cap * n)), flagged = [];
    for (i = 0; i < order.length && flagged.length < capN; i++) if (scores[order[i]] >= cfg.thr) flagged.push(order[i]);
    flagged.sort(function (a, b) { return scores[b] - scores[a]; });
    // data ringan untuk peta 3D: nilai, posisi (nomor baris / indeks baris teks), halaman
    var viz = { v: new Float64Array(n), pos: new Float64Array(n), page: new Int32Array(n) }, flag = new Uint8Array(n);
    for (i = 0; i < n; i++) { var r0 = records[i]; viz.v[i] = r0.v; viz.pos[i] = r0.row != null ? r0.row : (r0.line != null ? r0.line : i); viz.page[i] = r0.page || 0; }
    flagged.forEach(function (i2) { flag[i2] = 1; });

    var rate = flagged.length / n, meanS = 0, maxS = 0;
    flagged.forEach(function (i2) { meanS += scores[i2]; if (scores[i2] > maxS) maxS = scores[i2]; });
    meanS = flagged.length ? meanS / flagged.length : 0;
    // saturasi pada 5% catatan (minimal 5 catatan agar sampel kecil tidak melonjak)
    var score = Math.round(100 * FX.clamp(0.7 * Math.min(1, flagged.length / Math.max(5, 0.05 * n)) + 0.3 * Math.min(1, (meanS - 0.5) / 0.15), 0, 1));
    var outliers = flagged.map(function (i2) {
      var r = records[i2];
      return { row: r.row, page: r.page, line: r.line, text: r.text, v: r.v, score: scores[i2], ts: r.ts, fixed: r.fixed };
    });
    var weekend = 0, neg = 0, round = 0, repaired = 0;
    outliers.forEach(function (o) {
      if (o.ts != null) { var dy = new Date(o.ts).getUTCDay(); if (dy === 0 || dy === 6) weekend++; }
      if (o.v < 0) neg++;
      if (trailingZeros(Math.abs(o.v)) >= 3) round++;
      if (o.fixed) repaired++;
    });
    return {
      n: n, psi: psi, depth: hlim, trees: TREES, threshold: cfg.thr, cap: cfg.cap, scores: scores, order: order, viz: viz, flag: flag,
      outliers: outliers, rate: rate, meanScore: meanS, maxScore: maxS, score: score, sens: sens,
      weekend: weekend, negative: neg, round: round, repaired: repaired, features: dim
    };
  };

  IF.findings = function (f) {
    if (!f) return [];
    var out = [], base = 'Isolation Forest: ' + f.trees + ' pohon, ψ=' + f.psi + ', kedalaman maks ' + f.depth + ', batas skor isolasi ≥ ' + f.threshold.toFixed(3) + ' (sensitivitas ' + f.sens + ').';
    if (!f.outliers.length) {
      out.push({ id: 'forest', sev: 'pass', title: 'Model AI tidak menemukan pencilan', detail: base + ' Tidak ada catatan dari ' + FX.num(f.n) + ' yang terisolasi di atas ambang.', evidence: [{ label: 'Catatan', value: FX.num(f.n) }, { label: 'Skor tertinggi', value: FX.x(f.maxScore, 3) }], rows: [], rec: 'Tidak ada tindakan; pertahankan sebagai bukti pemeriksaan.' });
      return out;
    }
    var sev = (f.rate >= 0.04 && f.meanScore >= 0.6) || (f.maxScore >= 0.7 && f.n >= 100) ? 'high' : (f.rate >= 0.015 || f.meanScore >= 0.58 ? 'medium' : 'low');
    var traits = [];
    if (f.weekend) traits.push(FX.num(f.weekend) + ' bertanggal akhir pekan');
    if (f.negative) traits.push(FX.num(f.negative) + ' bernilai negatif');
    if (f.round) traits.push(FX.num(f.round) + ' angka bulat (≥3 nol di belakang)');
    if (f.repaired) traits.push(FX.num(f.repaired) + ' berasal dari angka hasil koreksi OCR');
    out.push({
      id: 'forest', sev: sev, title: 'Model AI mengisolasi ' + FX.num(f.outliers.length) + ' pencilan',
      detail: base + ' ' + FX.num(f.outliers.length) + ' dari ' + FX.num(f.n) + ' catatan (' + FX.pct(f.rate, 1) + ') terisolasi: nilainya, posisinya, waktunya, atau bentuk angkanya berbeda dari kebiasaan data. Skor isolasi rata-rata pencilan ' + FX.x(f.meanScore, 3) + ' (tertinggi ' + FX.x(f.maxScore, 3) + '; nilai normal ≈ 0,5, makin besar makin terisolasi).' + (traits.length ? ' Ciri pencilan: ' + traits.join(', ') + '.' : ''),
      evidence: [{ label: 'Pencilan', value: FX.num(f.outliers.length) + ' (' + FX.pct(f.rate, 1) + ')' }, { label: 'Batas skor', value: f.threshold.toFixed(3) }, { label: 'Skor tertinggi', value: FX.x(f.maxScore, 3) }, { label: 'Fitur', value: FX.num(f.features) }],
      rows: f.outliers.slice(0, 12).map(function (o) { return { row: o.row, page: o.page, li: o.line, text: o.text, amount: o.v, score: o.score }; }),
      rec: 'Pencilan bukan otomatis kecurangan: titik ekstrem yang wajar (transaksi besar khusus) juga terisolasi. Periksa dokumen sumber pencilan dengan skor tertinggi lebih dahulu.'
    });
    return out;
  };
  FX.IF = IF;
})(window.FX);
