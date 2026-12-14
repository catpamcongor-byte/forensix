/* Forensik inti: statistik (chi-kuadrat), uji Benford digit pertama & kedua,
   pengumpulan angka, dan orkestrator skor risiko 0–100. */
(function (FX) {
  'use strict';
  var F = {};

  /* ---------- statistik ---------- */
  function lgamma(x) {
    var cof = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, tmp = x + 5.5, ser = 1.000000000190015, j;
    tmp -= (x + 0.5) * Math.log(tmp);
    for (j = 0; j < 6; j++) ser += cof[j] / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }
  function gammaP(a, x) { // gamma tidak lengkap bawah teregularisasi P(a,x)
    if (!(x > 0)) return 0;
    var front = Math.exp(-x + a * Math.log(x) - lgamma(a)), i, ap, del, sum, b, c, d, h, an;
    if (x < a + 1) {
      ap = a; del = sum = 1 / a;
      for (i = 0; i < 600; i++) { ap += 1; del *= x / ap; sum += del; if (del < sum * 1e-12) break; }
      return front * sum;
    }
    b = x + 1 - a; c = 1 / 1e-300; d = 1 / b; h = d;
    for (i = 1; i < 600; i++) {
      an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break;
    }
    return 1 - front * h;
  }
  F.chi2p = function (x, df) { return x <= 0 ? 1 : 1 - gammaP(df / 2, x / 2); };
  F.median = function (arr) {
    if (!arr.length) return NaN;
    var a = Float64Array.from(arr).sort(), m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  F.quantile = function (sorted, q) {
    if (!sorted.length) return NaN;
    var pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  };

  /* ---------- Benford ---------- */
  var EXP1 = [0], EXP2 = [], d, k, dd;
  for (d = 1; d <= 9; d++) EXP1[d] = Math.log10(1 + 1 / d);
  for (k = 0; k <= 9; k++) { EXP2[k] = 0; for (dd = 1; dd <= 9; dd++) EXP2[k] += Math.log10(1 + 1 / (10 * dd + k)); }
  F.EXP1 = EXP1; F.EXP2 = EXP2;
  function digits(v) {
    var a = Math.abs(v);
    if (!(a >= 10) || !isFinite(a)) return null;
    var s = String(a);
    if (s.indexOf('e') >= 0 || s.indexOf('E') >= 0) s = a.toFixed(0);
    var i = 0;
    while (s[i] === '0' || s[i] === '.') i++;
    var c1 = s.charCodeAt(i) - 48, c2 = s.charCodeAt(i + 1);
    return { d1: c1, d2: (c2 >= 48 && c2 <= 57) ? c2 - 48 : 0, int: s.indexOf('.') < 0 && s.indexOf('e') < 0 };
  }
  F.digits = digits;

  /* MAD harapan bagi data yang sungguh mengikuti Benford (derau sampling) = 0,7979·rerata√(p(1−p))/√n */
  var NOISE = 0;
  for (d = 1; d <= 9; d++) NOISE += Math.sqrt(EXP1[d] * (1 - EXP1[d]));
  NOISE *= 0.7978845608 / 9;
  F.noiseMad = function (n) { return n > 0 ? NOISE / Math.sqrt(n) : NaN; };
  // idem untuk 90 kelompok dua digit awal (probabilitasnya berjumlah tepat 1)
  var NOISE2 = 0;
  for (k = 10; k < 100; k++) { var p2 = Math.log10(1 + 1 / k); NOISE2 += Math.sqrt(p2 * (1 - p2)); }
  NOISE2 *= 0.7978845608 / 90;

  function firstTwo(v) { // dua digit awal (10–99) untuk uji Nigrini
    var a = Math.abs(v);
    if (!(a >= 10)) return null;
    var s = String(a);
    if (s.indexOf('e') >= 0 || s.indexOf('E') >= 0) s = a.toFixed(0);
    var i = 0;
    while (s[i] === '0' || s[i] === '.') i++;
    var c2 = s.charCodeAt(i + 1);
    if (!(c2 >= 48 && c2 <= 57)) return null;
    return (s.charCodeAt(i) - 48) * 10 + (c2 - 48);
  }
  F.firstTwo = firstTwo;

  F.benford = function (pop) {
    var n = pop.length, c1 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], c2 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], i, dg, n1 = 0;
    for (i = 0; i < n; i++) {
      dg = digits(pop[i].v);
      if (!dg) continue;
      c1[dg.d1]++; c2[dg.d2]++; n1++;
    }
    var digitsOut = [], second = [], mad = 0, chi = 0, d2;
    for (d = 1; d <= 9; d++) {
      var e = n1 * EXP1[d], act = c1[d] / n1, dev = act - EXP1[d];
      mad += Math.abs(dev);
      chi += (c1[d] - e) * (c1[d] - e) / e;
      digitsOut.push({ d: d, count: c1[d], exp: EXP1[d], act: act, dev: dev, z: Math.sqrt(n1) * dev / Math.sqrt(EXP1[d] * (1 - EXP1[d])) });
    }
    for (k = 0; k <= 9; k++) {
      var act2 = c2[k] / n1;
      second.push({ k: k, count: c2[k], exp: EXP2[k], act: act2, dev: act2 - EXP2[k] });
    }
    mad /= 9;
    var p = F.chi2p(chi, 8), noise = F.noiseMad(n1), ratio = noise ? mad / noise : NaN;
    var label = ratio <= 1.5 ? 'ok' : (ratio <= 2.5 ? 'warn' : 'bad');
    // uji dua digit awal (Nigrini): 90 kelompok, hanya bila sampel cukup
    var two = null, ft = [0], sum2 = 0;
    if (n1 >= 200) {
      for (i = 10; i < 100; i++) ft[i] = 0;
      for (i = 0; i < n; i++) { var x = firstTwo(pop[i].v); if (x != null) { ft[x]++; sum2++; } }
      var mad2 = 0, exp2sum = 0, groups = [];
      for (i = 10; i < 100; i++) { var ex = Math.log10(1 + 1 / i); exp2sum += ex; }
      for (i = 10; i < 100; i++) {
        var ex2 = sum2 * Math.log10(1 + 1 / i) / exp2sum, a2 = ft[i] / sum2, dv2 = a2 - Math.log10(1 + 1 / i) / exp2sum;
        mad2 += Math.abs(dv2);
        groups.push({ k: i, count: ft[i], exp: Math.log10(1 + 1 / i) / exp2sum, act: a2, dev: dv2 });
      }
      mad2 /= 90;
      var noise2 = NOISE2 / Math.sqrt(sum2), ratio2 = mad2 / noise2;
      two = { mad: mad2, noise: noise2, ratio: ratio2, label: ratio2 <= 1.5 ? 'ok' : (ratio2 <= 2.5 ? 'warn' : 'bad'), groups: groups };
    }
    return { n: n1, digits: digitsOut, second: second, mad: mad, chi2: chi, p: p, noise: noise, ratio: ratio, label: label, two: two };
  };

  /* ---------- skor Benford ---------- */
  F.benfordScore = function (b) {
    if (!b) return { score: null, label: 'TIDAK CUKUP DATA' };
    var r = b.ratio, s;
    if (r <= 1.5) s = 25 * r / 1.5;
    else if (r <= 2.5) s = 25 + 35 * (r - 1.5);
    else if (r <= 4) s = 60 + 30 * (r - 2.5) / 1.5;
    else s = Math.min(100, 90 + (r - 4) * 2);
    if (b.p >= 0.10) s = Math.min(s, 35);
    else if (b.p >= 0.05) s = Math.min(s, 55);
    if (b.n < 100) s = Math.min(s, 60);
    return { score: Math.round(s), label: b.label === 'ok' ? 'SESUAI BENFORD' : (b.label === 'warn' ? 'CENDERUNG MENYIMPANG' : 'MENYIMPANG') };
  };

  /* ---------- pengumpulan angka ---------- */
  function amountCell(cell) { return cell && cell.v != null && isFinite(cell.v) && !cell.pct; }
  function isYear(v, raw, currency) {
    return !currency && raw && !/[.,\u00A0\u202F]/.test(raw) && Math.floor(Math.abs(v)) === Math.abs(v) && Math.abs(v) >= 1900 && Math.abs(v) <= 2099;
  }
  /* mengembalikan {all:[…], pop:[…], skipped:[…]} — semua angka terdeteksi, populasi uji Benford,
     dan kolom yang tidak layak diuji Benford (kuantitas kecil, daftar harga dengan sedikit nilai berbeda) */
  F.collect = function (ds) {
    var all = [], pop = [], skipped = [], i, j;
    if (ds.kind === 'table') {
      var roles = ds.columns.map(function (c) { return c.role; });
      var anyAmount = roles.some(function (r) { return r === 'amount'; });
      var stat = {};
      for (i = 0; i < ds.rows.length; i++) {
        var row = ds.rows[i], ts = null, cell, j;
        for (j = 0; j < row.c.length; j++) {
          cell = row.c[j];
          if (cell && roles[j] === 'date' && cell.ts != null) { ts = cell.ts; break; }
        }
        for (j = 0; j < row.c.length; j++) {
          cell = row.c[j];
          if (!cell) continue;
          var use = anyAmount ? roles[j] === 'amount' : roles[j] !== 'id' && roles[j] !== 'date';
          if (!use || !amountCell(cell)) continue;
          var rec = { v: cell.v, raw: cell.raw, row: row.n, col: j, colName: ds.columns[j] ? ds.columns[j].name : '', ts: ts == null ? null : ts };
          rec.year = isYear(cell.v, cell.raw, false);
          rec.group = roles[j] === 'amount' ? 'amount' : 'number';
          all.push(rec);
          var st = stat[j] = stat[j] || { n: 0, uniq: {}, ints: 0, small: 0, j: j };
          st.n++; st.uniq[cell.v] = 1;
          if (Math.floor(cell.v) === cell.v) st.ints++;
          if (Math.abs(cell.v) <= 10000) st.small++;
        }
      }
      // kuantitas (bilangan bulat kecil) dan daftar harga (≤ 40 nilai berbeda) tidak diuji Benford
      Object.keys(stat).forEach(function (k) {
        var st = stat[k], keys = Object.keys(st.uniq).length, why = null;
        if (st.n >= 10 && st.small / st.n >= 0.8 && st.ints / st.n >= 0.9) why = 'kuantitas';
        else if (st.n >= 10 && keys <= 40 && keys < st.n * 0.08) why = keys === 1 ? 'tetap' : 'daftar harga';
        if (!why) return;
        skipped.push({ col: st.j, colName: ds.columns[st.j] ? ds.columns[st.j].name : '', n: st.n, distinct: keys, why: why });
      });
      for (i = 0; i < all.length; i++) {
        if (Math.abs(all[i].v) >= 10 && !all[i].year) {
          if (stat[all[i].col].skip == null) stat[all[i].col].skip = skipped.some(function (x) { return x.col === all[i].col; });
          if (stat[all[i].col].skip) all[i].skip = true; else pop.push(all[i]);
        }
      }
    } else {
      for (i = 0; i < (ds.numbers || []).length; i++) {
        var n = ds.numbers[i];
        all.push(n);
        if (Math.abs(n.v) >= 10 && !n.year && n.kind !== 'pct') pop.push(n);
      }
    }
    return { all: all, pop: pop, skipped: skipped };
  };

  /* ---------- orkestrator ---------- */
  var SEV_ORDER = { critical: 5, high: 4, medium: 3, low: 2, info: 1, pass: 0 };
  F.LEVELS = [
    { min: 0, max: 24, label: 'RENDAH', note: 'Tidak ada indikasi manipulasi yang berarti.' },
    { min: 25, max: 49, label: 'WASPADA', note: 'Ada beberapa kejanggalan ringan — periksa temuan berperingkat rendah/sedang.' },
    { min: 50, max: 74, label: 'TINGGI', note: 'Beberapa pemeriksaan menemukan ketidakwajaran — audit susulan disarankan.' },
    { min: 75, max: 100, label: 'KRITIS', note: 'Indikasi manipulasi kuat di beberapa pemeriksaan — periksa baris/baris bukti segera.' }
  ];
  F.level = function (score) {
    for (var i = 0; i < F.LEVELS.length; i++) if (score >= F.LEVELS[i].min && score <= F.LEVELS[i].max) return i;
    return 0;
  };

  F.analyze = async function (ds, opts) {
    opts = opts || {};
    var sens = opts.sensitivity || 'normal', notes = [];
    var col = F.collect(ds), all = col.all, pop = col.pop, skipped = col.skipped || [];
    var ben = pop.length >= 20 ? F.benford(pop) : null;
    var bs = F.benfordScore(ben);

    // pemeriksaan relasional: tabel → rantai akun; dokumen → total struk/faktur & kualitas OCR
    var rel = ds.kind === 'table' ? FX.C.run(ds) : FX.D.run(ds);
    // model AI
    var forest = null, records = FX.IF.records(ds, all);
    if (records.length >= 30 && records.some(function (r) { return r.f.length > 1; })) forest = FX.IF.run(records, sens);
    else notes.push('Jumlah catatan terlalu sedikit (' + records.length + ') untuk model Isolation Forest (minimal 30 catatan dengan lebih dari satu fitur).');
    // integritas
    var integ = FX.I.run(ds, all);

    var comps = [
      { key: 'benford', name: 'Benford', score: ben ? bs.score : null, weight: ben ? 0.35 : 0, note: ben ? FX.num(ben.mad, 4) + ' MAD · n=' + FX.num(ben.n) : 'n < 20' },
      { key: 'chain', name: 'Relasi akun', score: rel.score, weight: rel.score == null ? 0 : 0.30, note: rel.note },
      { key: 'model', name: 'Model AI', score: forest ? forest.score : null, weight: forest ? 0.25 : 0, note: forest ? FX.num(forest.outliers.length) + ' pencilan' : 'n < 30' },
      { key: 'integ', name: 'Integritas', score: integ.score, weight: 0.10, note: integ.note }
    ];
    var wsum = 0, acc = 0, compsOut = [];
    comps.forEach(function (c) {
      if (c.score == null) { compsOut.push({ key: c.key, name: c.name, score: null, weight: 0, note: c.note }); return; }
      wsum += c.weight; acc += c.weight * c.score;
      compsOut.push({ key: c.key, name: c.name, score: Math.round(c.score), weight: c.weight, note: c.note });
    });
    var score = wsum > 0 ? Math.round(acc / wsum) : null;

    var findings = [];
    findings = findings.concat(F.benfordFindings(ben, pop), rel.findings, forest ? FX.IF.findings(forest) : [], integ.findings, D_integrityNotes(integ));
    if (skipped.length) findings.push({
      id: 'benford-skip', sev: 'info', title: 'Kolom kuantitas/daftar harga tidak diikutkan uji Benford',
      detail: skipped.map(function (x) { return '"' + x.colName + '" (' + FX.num(x.n) + ' angka' + (x.why === 'kuantitas' ? ', bilangan bulat kecil' : ', ' + FX.num(x.distinct) + ' nilai berbeda') + ')'; }).join(', ') + ' tidak dipakai dalam uji distribusi digit karena nilainya terbatas/tetap; kolom tetap diperiksa oleh relasi akun dan model AI.',
      evidence: skipped.map(function (x) { return { label: x.colName, value: FX.num(x.n) + ' angka · ' + x.why }; }), rows: [], rec: 'Tidak ada tindakan; ini penyesuaian metode, bukan kejanggalan.'
    });
    if (ben == null) findings.push({
      id: 'benford-min', sev: 'info', title: 'Uji Benford tidak dijalankan',
      detail: 'Hanya ' + pop.length + ' angka ≥ 10 yang layak ditemukan; uji digit pertama memerlukan minimal 20 angka.',
      rows: [], rec: 'Unggah data dengan lebih banyak nilai agar distribusi digit dapat diuji.'
    });
    if (ds.stats && ds.stats.ocrPages && ds.stats.confMean < 75) findings.push({
      id: 'ocr-low', sev: ds.stats.confMean < 55 ? 'medium' : 'low', title: 'Keyakinan OCR rendah (' + Math.round(ds.stats.confMean) + '/100)',
      detail: 'Teks hasil pindai/foto dibaca dengan keyakinan rata-rata ' + Math.round(ds.stats.confMean) + ' dari 100. Angka pada baris bercoret perlu dicocokkan dengan dokumen asli.',
      rows: [], rec: 'Pindai ulang dengan resolusi lebih tinggi dan pencahayaan rata, lalu analisis ulang.'
    });
    findings.sort(function (a, b) { return (SEV_ORDER[b.sev] || 0) - (SEV_ORDER[a.sev] || 0) || (a.rate || 0) < (b.rate || 0) ? 1 : -1; });
    var counts = { total: 0, critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    findings.forEach(function (f) { counts[f.sev] = (counts[f.sev] || 0) + 1; if (f.sev !== 'pass') counts.total++; });

    return {
      score: score, level: score == null ? null : F.level(score), levelLabel: score == null ? 'TIDAK CUKUP DATA' : F.LEVELS[F.level(score)].label,
      levelNote: score == null ? 'Data terlalu sedikit untuk dinilai.' : F.LEVELS[F.level(score)].note,
      components: compsOut, counts: counts, findings: findings,
      benford: ben, benfordScore: bs, chain: rel, forest: forest, integ: integ,
      numbers: all.slice(0, 50000), numbersTotal: all.length, popCount: pop.length, skipped: skipped,
      sens: sens, notes: notes
    };
  };

  F.benfordFindings = function (b, pop) {
    if (!b) return [];
    var out = [], labels = { ok: 'sesuai hukum Benford', warn: 'cenderung menyimpang dari Benford', bad: 'menyimpang dari Benford' };
    var over = b.digits.filter(function (x) { return Math.abs(x.z) >= 2.58 && x.count + x.exp * b.n >= 5; });
    var ev = [
      { label: 'MAD digit pertama', value: FX.num(b.mad, 4) },
      { label: 'Derau wajar (n=' + FX.num(b.n) + ')', value: FX.num(b.noise, 4) },
      { label: 'Rasio MAD/derau', value: FX.num(b.ratio, 2) + '×' },
      { label: 'Chi-kuadrat (df=8)', value: FX.num(b.chi2, 2) },
      { label: 'Nilai-p', value: b.p < 0.0001 ? '< 0,0001' : FX.num(b.p, 4) }
    ];
    var detailText = 'Distribusi digit pertama dari ' + FX.num(b.n) + ' angka: ' + labels[b.label] + '. ';
    if (over.length) {
      detailText += 'Digit berbeda nyata: ' + over.map(function (x) {
        return 'digit ' + x.d + ' ' + (x.dev > 0 ? 'lebih' : 'kurang') + ' (' + FX.pct(x.act, 1) + ' vs harapan ' + FX.pct(x.exp, 1) + ')';
      }).join('; ') + '.';
    } else detailText += 'Tidak ada digit tunggal yang berbeda nyata; simpangan menyebar merata.';
    var sev = b.label === 'ok' ? 'pass' : (b.label === 'warn' ? 'medium' : (b.p < 0.01 && b.n >= 100 ? 'high' : 'medium'));
    out.push({
      id: 'benford', sev: sev, title: b.label === 'ok' ? 'Digit pertama mengikuti Benford' : 'Distribusi digit pertama menyimpang dari Benford',
      detail: detailText, evidence: ev,
      rows: pop.filter(function (p) { return over.some(function (x) { return x.d === (F.digits(p.v) || {}).d1 && Math.sign(x.dev) > 0; }); }).slice(0, 12).map(function (p) {
        return { row: p.row, page: p.page, li: p.line, text: p.text || p.raw, amount: p.v };
      }),
      rec: b.label === 'ok' ? 'Tidak ada tindakan; tetap gabungkan dengan pemeriksaan lain.' : 'Uji digit untuk kelompok besar (digit berlebih) — ambil contoh dokumen sumbernya dan telusuri angkanya.'
    });
    if (b.two) {
      var top2 = b.two.groups.map(function (g) { return { k: g.k, count: g.count, exp: g.exp, act: g.act, dev: g.dev }; }).sort(function (a, c) { return Math.abs(c.dev) - Math.abs(a.dev); }).slice(0, 8);
      out.push({
        id: 'benford-2d', sev: b.two.label === 'ok' ? 'info' : (b.two.label === 'warn' ? 'low' : 'medium'),
        title: 'Uji dua digit awal (Nigrini): ' + (b.two.label === 'ok' ? 'sesuai' : (b.two.label === 'warn' ? 'cenderung menyimpang' : 'menyimpang')),
        detail: 'MAD 90 kelompok dua digit awal = ' + FX.num(b.two.mad, 5) + ', yaitu ' + FX.num(b.two.ratio, 2) + '× derau wajar ' + FX.num(b.two.noise, 5) + ' untuk n=' + FX.num(b.n) + '. Ambang Nigrini untuk data besar: ≤ 0,0012 sesuai, 0,0012–0,0018 dapat diterima, 0,0018–0,0022 marginal, > 0,0022 menyimpang. Kelompok terbesar penyimpangannya: ' + top2.map(function (g) { return g.k + ' (' + FX.pct(g.act, 1) + ' vs ' + FX.pct(g.exp, 1) + ')'; }).join(', ') + '.',
        evidence: [{ label: 'MAD dua digit', value: FX.num(b.two.mad, 5) }, { label: 'Rasio/derau', value: FX.num(b.two.ratio, 2) + '×' }, { label: 'Sampel', value: FX.num(b.n) }],
        rows: [], rec: 'Cocokkan kelompok dua digit berlebih dengan jenis transaksi/penyedia apa pun asalnya.'
      });
    }
    if (b.n >= 500 && b.ratio < 0.35) out.push({
      id: 'benford-perfect', sev: 'low', title: 'Distribusi digit "terlalu rapi"',
      detail: 'MAD ' + FX.num(b.mad, 5) + ' jauh di bawah derau wajar ' + FX.num(b.noise, 5) + ' untuk n=' + FX.num(b.n) + '. Data asli biasanya menyimpang acak; ketepatan berlebih bisa muncul bila angka dibuat meniru Benford.',
      evidence: [{ label: 'Rasio', value: FX.num(b.ratio, 2) + '×' }], rows: [], rec: 'Telusuri asal data dan metode pembuatannya.'
    });
    return out;
  };

  function D_integrityNotes(integ) { return integ.notes || []; }

  F.SEV_ORDER = SEV_ORDER;
  FX.F = F;
})(window.FX);
