/* Pemeriksaan dokumen (foto, hasil scan, PDF, teks Word): total struk/faktur dibanding rincian,
   kembalian, tarif pajak tercetak, nilai berulang, dan kualitas OCR. */
(function (FX) {
  'use strict';
  var D = {};
  var RE_T = /total|grand|(^|\s)jumlah(\s+(total|akhir|bayar|tagihan|belanja|keseluruhan|umum))?(\s|$)|tagihan|nilai\s*(tagih|bayar)/;
  var RE_S = /sub\s*total|subtotal|dpp\b|dasar\s*pengenaan|nilai\s*faktur|netto|jumlah\s*harga/;
  var RE_P = /tunai|\bcash\b|\bbayar\b|pembayaran|payment|transfer|qris|kartu|debit|ewallet|e-wallet|dompet/;
  var RE_C = /kembalian|kembali\b|\bchange\b/;
  var RE_VAT = /ppn|vat|pb1|gst/;
  var RE_DISC = /diskon|discount|potongan|promo/;
  var RE_ROUND = /pembulatan|rounding/;
  var RE_RECEIPT = /kasir|struk|nota|faktur|invoice|kwitansi|toko|receipt/;
  function multiAmount(ln) { return (ln.nums || []).length >= 3; } // baris tabel: ≥3 angka pada satu baris
  var RE_META = /\b(?:tel|telp|telepon|telefax|faks?|fax|npwp|nik|rekening|rek|kontak|alamat|hal|page|kode\s*pos)\b|no\.?\s*rek|http|www\.|@|jl\./; // baris identitas/alamat: angkanya bukan nominal
  var RE_CURSYM = /rp\.?|idr|\$|€|£|¥|rupiah/;
  var RE_DATE = /\d{1,4}\s?[-/]\s?\d{1,2}\s?[-/]\s?\d{2,4}|\d{1,2}\s+[a-z]{3,10}\s*[,/-]?\s+\d{4}/;
  var RE_PCT = /(\d{1,3}(?:[.,]\d)?)\s*%/;
  var LAWFUL_ALL = [0.10, 0.11, 0.12];
  var WEIGHT = { total: 85, noTotal: 25, change: 55, tax: 50, taxprinted: 50, repeated: 35 };

  function lawfulAt(ts) {
    if (ts == null) return LAWFUL_ALL;
    if (ts < Date.UTC(2022, 3, 1)) return [0.10];
    if (ts < Date.UTC(2025, 0, 1)) return [0.11];
    return [0.11, 0.12];
  }
  function near(r, lawful) {
    for (var k = 0; k < lawful.length; k++) if (Math.abs(r - lawful[k]) <= 0.05 * lawful[k]) return true;
    return false;
  }
  function sum(arr) { return arr.reduce(function (s, x) { return s + x.v; }, 0); }
  // rincian struk/faktur bersifat eksak dalam rupiah utuh; toleransi kecil hanya untuk
  // pembulatan pajak per baris (paling banyak Rp 25) dan selisih 0,02% pada nilai besar
  function tol(v) { return Math.max(25, 0.0002 * Math.abs(v)); }

  D.run = function (ds) {
    var lines = ds.lines || [], pages = ds.pages || [], checks = [], i, docDate = null;
    for (i = 0; i < lines.length && !docDate; i++) {
      var mm = (lines[i].text || '').match(RE_DATE);
      if (mm) docDate = FX.T.parseDate(mm[0]);
    }

    /* ---------- total struk/faktur vs rincian, per halaman ---------- */
    pages.forEach(function (pg) {
      var ls = pg.lines || [], totals = [], subs = [], pays = [], changes = [], taxes = [], discs = [], rounding = [], items = [], pageText = '';
      ls.forEach(function (ln, idx) {
        var t = ' ' + (ln.text || '').toLowerCase() + ' ';
        pageText += t;
        if (!ln.nums || !ln.nums.length) return;
        if (RE_META.test(t) && !RE_CURSYM.test(t)) return; // nomor telepon/NPWP/alamat bukan nilai uang
        var rec = { v: ln.nums[ln.nums.length - 1].v, li: idx, text: ln.text || '', page: pg.n };
        // subtotal/DPP diuji lebih dulu: "Subtotal" juga mengandung kata "total"
        if (RE_S.test(t)) subs.push(rec);
        else if (RE_T.test(t)) totals.push(rec);
        else if (RE_P.test(t)) pays.push(rec);
        else if (RE_C.test(t)) changes.push(rec);
        else if (RE_DISC.test(t)) discs.push(rec);
        else if (RE_ROUND.test(t)) rounding.push(rec);
        else if (RE_VAT.test(t)) taxes.push(rec);
        else items.push(rec);
      });
      var sItems = sum(items), sTax = sum(taxes), sDisc = Math.abs(sum(discs)), sRound = sum(rounding);
      // subtotal terakhir (mis. DPP setelah diskon) adalah dasar paling bersih bila ada
      var netSub = subs.length ? Math.abs(subs[subs.length - 1].v) : 0;
      var T = totals.length ? totals.reduce(function (a, b) { return b.v > a.v ? b : a; }) : null;
      // kandidat jumlah yang sah bergantung format: pajak ditambahkan atau sudah termasuk,
      // diskon ditambah/dikurangkan (tanda cetak berbeda-beda), pembulatan dua arah.
      function amounts(withItems) {
        var out = [], cores = [];
        if (withItems && sItems) cores.push(sItems);
        if (netSub) cores.push(netSub);
        if (!cores.length) return out;
        cores.forEach(function (c) { out.push(c + sTax, c + sTax - sDisc, c + sTax + sDisc, c, c - sDisc, c + sDisc); });
        if (sRound) out = out.concat(out.map(function (c) { return c + sRound; }), out.map(function (c) { return c - sRound; }));
        return out;
      }
      if (T && items.length + subs.length >= 2) {
        var cands = amounts(true), nearest = null;
        cands.forEach(function (c) { if (nearest == null || Math.abs(c - T.v) < Math.abs(nearest - T.v)) nearest = c; });
        checks.push({ kind: 'total', ok: cands.some(function (c) { return Math.abs(c - T.v) <= tol(T.v); }), page: pg.n, total: T.v, computed: nearest, line: T.text, li: T.li, items: items.length + subs.length, evid: items.slice(0, 8), source: pg.source });
      } else if (!T && items.length >= 3) {
        // tanpa kata kunci "total": cari baris yang nilainya sama dengan jumlah baris lain di halaman itu
        var all = items.concat(taxes, discs, rounding), hitLine = null, S = 0;
        amounts(true).forEach(function (c) { all.forEach(function (x) { if (!hitLine && Math.abs(x.v - (c - x.v)) <= tol(x.v)) { hitLine = x; S = c; } }); });
        // hanya untuk halaman bercorak struk/nota: daftar tabel (banyak baris bersama ≥3 angka) bukan struk
        var tabular = items.length && items.filter(multiAmount).length / items.length >= 0.5;
        if (hitLine) checks.push({ kind: 'total', ok: true, page: pg.n, total: hitLine.v, computed: S - hitLine.v, line: hitLine.text, li: hitLine.li, items: all.length, evid: all.slice(0, 8), source: pg.source, auto: true });
        else if (items.length >= 4 && items.length <= 40 && !tabular && RE_RECEIPT.test(pageText)) {
          checks.push({ kind: 'noTotal', ok: false, page: pg.n, total: null, computed: amounts(true)[0] || 0, line: null, items: all.length, evid: all.slice(0, 8), source: pg.source });
        }
      }
      if (pays.length && changes.length && T) {
        var expChange = sum(pays) - T.v, actChange = sum(changes);
        checks.push({ kind: 'change', ok: Math.abs(expChange - actChange) <= tol(actChange), page: pg.n, total: T.v, paid: sum(pays), computed: expChange, actual: actChange, line: changes[0].text, li: changes[0].li, source: pg.source });
      }
      if (taxes.length && (subs.length || items.length >= 1)) {
        var lawful = lawfulAt(docDate);
        var vatNamed = taxes.some(function (x) { return RE_VAT.test(' ' + x.text.toLowerCase() + ' '); });
        var pm = (taxes[0].text || '').match(RE_PCT), printed = pm ? parseFloat(pm[1].replace(',', '.')) / 100 : null;
        // dasar pajak: subtotal bersih terakhir, subtotal dikurangi diskon, atau jumlah rincian (dengan/tanpa diskon)
        var bases = [];
        if (netSub) { bases.push(netSub); if (sDisc) bases.push(netSub - sDisc); }
        if (sItems) { bases.push(sItems); if (sDisc) bases.push(sItems - sDisc); }
        // persentase tercetak menunjukkan dasar yang dipakai dokumen; tanpa itu, pakai dasar yang paling dekat dengan tarif sah
        function pickBase(target) {
          var hit = null;
          bases.forEach(function (b) {
            if (b <= 0) return;
            var d = Math.abs(sTax / b - target);
            if (!hit || d < hit.d) hit = { base: b, rate: sTax / b, d: d };
          });
          return hit;
        }
        var best = null, bl;
        if (printed != null) best = pickBase(printed);
        else lawful.forEach(function (l) { bl = pickBase(l); if (bl && (!best || bl.d < best.d)) best = bl; });
        if (best && vatNamed && !near(best.rate, lawful)) checks.push({ kind: 'tax', ok: false, page: pg.n, rate: best.rate, printed: printed, base: best.base, tax: sTax, lawful: lawful, docDate: docDate, line: taxes[0].text, li: taxes[0].li, source: pg.source });
        else if (best && printed != null && Math.abs(printed - best.rate) > 0.012 && Math.abs(printed - best.rate) > 0.1 * best.rate) checks.push({ kind: 'taxprinted', ok: false, page: pg.n, rate: best.rate, printed: printed, base: best.base, tax: sTax, line: taxes[0].text, li: taxes[0].li, source: pg.source });
        else if (best) checks.push({ kind: 'tax', ok: true, page: pg.n, rate: best.rate, printed: printed, base: best.base, tax: sTax, lawful: lawful, line: taxes[0].text, li: taxes[0].li, source: pg.source });
      }
    });

    /* ---------- nilai berulang di seluruh dokumen ---------- */
    var amts = [];
    lines.forEach(function (ln) { (ln.nums || []).forEach(function (n) { if (Math.abs(n.v) >= 1000) amts.push(n.v); }); });
    var freq = {};
    amts.forEach(function (v) { freq[v] = (freq[v] || 0) + 1; });
    var rep = Object.keys(freq).filter(function (v) { return freq[v] >= 4 && freq[v] >= amts.length * 0.15; }).sort(function (a, b) { return freq[b] - freq[a]; }).slice(0, 3);
    if (amts.length >= 20 && rep.length) checks.push({ kind: 'repeated', ok: false, top: rep.map(function (v) { return { v: +v, n: freq[v] }; }), total: amts.length });

    var bad = checks.filter(function (c) { return !c.ok; });
    var score = checks.length ? Math.round(bad.reduce(function (s, c) { return Math.max(s, WEIGHT[c.kind] || 0); }, 0)) : null;
    return { checks: checks, score: score, findings: D.findings(checks, ds), note: checks.length ? checks.length + ' pemeriksaan dokumen' : 'tidak ada rincian angka yang dapat diuji', docDate: docDate };
  };

  var ocrLow = function (c) { return c.source === 'ocr' ? ' (hasil OCR: cocokkan dengan gambar asli)' : ''; };
  D.findings = function (checks, ds) {
    var out = checks.map(function (c) {
      var f;
      if (c.kind === 'total' && c.ok) {
        f = { id: 'total-p' + c.page, sev: 'pass', title: 'Total halaman ' + c.page + ' cocok dengan rincian', detail: 'Baris total ' + rup(c.total) + ' sama dengan jumlah ' + c.items + ' baris rincian' + (c.auto ? ' (total dikenali tanpa kata kunci)' : '') + '.' + ocrLow(c), evidence: [{ label: 'Total', value: rup(c.total) }, { label: 'Jumlah rincian', value: rup(c.computed) }], rows: [{ page: c.page, li: c.li, text: c.line }], rec: 'Tidak ada tindakan; pertahankan sebagai bukti pemeriksaan.' };
      } else if (c.kind === 'total') {
        var rel = Math.abs(c.total) ? Math.abs(c.computed - c.total) / Math.abs(c.total) : 1;
        f = {
          id: 'total-p' + c.page, sev: rel > 0.01 ? 'high' : (rel > 0.001 ? 'medium' : 'low'), title: 'Total halaman ' + c.page + ' tidak cocok dengan rincian',
          detail: 'Total tercetak ' + rup(c.total) + ' ("' + c.line + '"), tetapi jumlah ' + c.items + ' baris rincian (pajak/diskon/pembulatan dihitung sebagaimana tercetak) = ' + rup(c.computed) + '; selisih ' + rup(Math.abs(c.computed - c.total)) + ' (' + FX.pct(rel, 2) + ').' + ocrLow(c),
          evidence: [{ label: 'Total tercetak', value: rup(c.total) }, { label: 'Jumlah rincian', value: rup(c.computed) }, { label: 'Selisih', value: rup(Math.abs(c.computed - c.total)) }],
          rows: c.evid.map(function (e) { return { page: c.page, li: e.li, text: e.text, amount: e.v }; }),
          rec: 'Cocokkan dengan dokumen asli: selisih bisa berarti satu baris direkahkan/diedit setelah total dibuat, atau satu angka salah baca.'
        };
      } else if (c.kind === 'noTotal') {
        f = { id: 'nototal-p' + c.page, sev: 'low', title: 'Halaman ' + c.page + ': tidak ada baris total yang cocok', detail: 'Halaman tampak seperti nota/struk, tetapi tidak ada baris yang nilainya sama dengan jumlah ' + c.items + ' rincian (' + rup(c.computed) + '). Rincian mungkin terpotong atau total tidak ikut terbaca.', evidence: [{ label: 'Jumlah rincian', value: rup(c.computed) }], rows: c.evid.map(function (e) { return { page: c.page, li: e.li, text: e.text, amount: e.v }; }), rec: 'Periksa kelengkapan gambar/pindai; bila total memang ada, periksa manual.' };
      } else if (c.kind === 'change') {
        f = c.ok
          ? { id: 'change-p' + c.page, sev: 'pass', title: 'Kembalian halaman ' + c.page + ' benar', detail: 'Bayar ' + rup(c.paid) + ' − total ' + rup(c.total) + ' = ' + rup(c.computed) + ', sesuai kembalian tercetak.', evidence: [], rows: [], rec: 'Tidak ada tindakan; pertahankan sebagai bukti pemeriksaan.' }
          : { id: 'change-p' + c.page, sev: 'medium', title: 'Kembalian halaman ' + c.page + ' tidak cocok', detail: 'Bayar ' + rup(c.paid) + ' − total ' + rup(c.total) + ' seharusnya ' + rup(c.computed) + ', tetapi tercetak ' + rup(c.actual) + '.' + ocrLow(c), evidence: [{ label: 'Seharusnya', value: rup(c.computed) }, { label: 'Tercetak', value: rup(c.actual) }], rows: [{ page: c.page, li: c.li, text: c.line }], rec: 'Periksa angka bayar/kembalian pada dokumen asli.' };
      } else if (c.kind === 'tax' && c.ok) {
        f = { id: 'tax-p' + c.page, sev: 'pass', title: 'Tarif pajak halaman ' + c.page + ' wajar', detail: 'Pajak ' + rup(c.tax) + ' terhadap dasar ' + rup(c.base) + ' = ' + FX.pct(c.rate, 2) + (c.printed != null ? ' (tercetak ' + FX.pct(c.printed, 0) + ')' : '') + '.', evidence: [], rows: [{ page: c.page, li: c.li, text: c.line }], rec: 'Tidak ada tindakan; pertahankan sebagai bukti pemeriksaan.' };
      } else if (c.kind === 'tax') {
        f = { id: 'tax-p' + c.page, sev: 'medium', title: 'Tarif PPN halaman ' + c.page + ' tidak sesuai tarif yang berlaku', detail: 'Pajak ' + rup(c.tax) + ' terhadap dasar ' + rup(c.base) + ' = ' + FX.pct(c.rate, 2) + '. Pembanding: 10% (sampai 31 Mar 2022), 11% (1 Apr 2022–31 Des 2024; sejak 2025 untuk bukan barang mewah), 12% (sejak 1 Jan 2025 untuk barang mewah), toleransi ±5%.' + (c.docDate ? ' Tanggal dokumen: ' + FX.date(c.docDate) + '.' : '') + ocrLow(c), evidence: [{ label: 'Tarif hitung', value: FX.pct(c.rate, 2) }, { label: 'Tercetak', value: c.printed != null ? FX.pct(c.printed, 0) : '–' }], rows: [{ page: c.page, li: c.li, text: c.line }], rec: 'Periksa faktur asli: tarif yang bukan tarif sah dapat berarti pajak diedit atau bukan PPN.' };
      } else if (c.kind === 'taxprinted') {
        f = { id: 'taxp-p' + c.page, sev: 'medium', title: 'Persentase pajak halaman ' + c.page + ' tidak konsisten dengan nilainya', detail: 'Tercetak ' + FX.pct(c.printed, 0) + ', tetapi nilai pajak ' + rup(c.tax) + ' terhadap dasar ' + rup(c.base) + ' = ' + FX.pct(c.rate, 2) + '.' + ocrLow(c), evidence: [{ label: 'Tercetak', value: FX.pct(c.printed, 0) }, { label: 'Dihitung', value: FX.pct(c.rate, 2) }], rows: [{ page: c.page, li: c.li, text: c.line }], rec: 'Hitung ulang pajak dari dasar pengenaan.' };
      } else {
        f = { id: 'repeat', sev: 'low', title: 'Nilai yang sama berulang', detail: c.top.map(function (t) { return rup(t.v) + ' muncul ' + t.n + ' kali'; }).join('; ') + ' dari ' + FX.num(c.total) + ' angka ≥ Rp 1.000.', evidence: [], rows: [], rec: 'Nilai tetap yang berulang bisa wajar (harga satuan tetap); curiga bila muncul pada pihak/tanggal beragam.' };
      }
      return f;
    });
    var st = ds.stats || {};
    if (st.fixed) out.push({ id: 'ocr-fixed', sev: 'info', title: st.fixed + ' angka hasil koreksi huruf mirip digit', detail: 'OCR kadang menukar huruf dengan digit yang bentuknya mirip (O↔0, l↔1, S↔5, B↔8). Sebanyak ' + st.fixed + ' kata diperbaiki agar terbaca sebagai angka; tandanya di tampilan dokumen dan cocokkan dengan gambar asli.', evidence: [], rows: [], rec: 'Periksa angka bertanda koreksi pada tab Teks & Angka.' });
    if (st.lowConf) out.push({ id: 'ocr-conf', sev: st.lowConf / Math.max(1, st.lines) > 0.25 ? 'low' : 'info', title: st.lowConf + ' baris teks dibaca dengan keyakinan rendah', detail: st.lowConf + ' dari ' + st.lines + ' baris dibaca OCR dengan keyakinan < 60/100. Angka pada baris tersebut ditandai kuning di tampilan dokumen.', evidence: [], rows: [], rec: 'Perbesar resolusi atau perbaiki pencahayaan lalu pindai ulang untuk angka-angka penting.' });
    return out;
  };
  function rup(v) { return FX.rupiah(v); }
  FX.D = D;
})(window.FX);
