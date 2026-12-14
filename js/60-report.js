/* Laporan audit: penulis PDF ringan tanpa pustaka (Helvetica/WinAnsi + gambar JPEG),
   ekspor teks ringkas, ringkasan untuk papan klip, dan CSV daftar angka. */
(function (FX) {
  'use strict';
  var R = {};
  var PW = 595.28, PH = 841.89, M = 44, BOT = 56;
  // lebar aksara Helvetica (AFM, 32–126) untuk penggulungan baris
  var W1 = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
  var W2 = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
  // Unicode → byte WinAnsi (127–159)
  var WIN = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  // aksara di luar WinAnsi yang sering muncul di teks aplikasi → padanan ASCII
  var MAP = { 0x2212: '-', 0x2248: '~', 0x2245: '~', 0x2260: '!=', 0x2261: '=', 0x2265: '>=', 0x2264: '<=', 0x25B8: '>', 0x25B6: '>', 0x25CF: '*', 0x25AA: '*', 0x2713: 'ok', 0x2717: 'x', 0x26A0: '!', 0x2192: '->', 0x2190: '<-', 0x03C8: 'psi', 0x03A8: 'PSI', 0x2032: "'", 0x2033: '"', 0x2009: ' ', 0x200A: ' ', 0x200B: '', 0x202F: ' ', 0xA0: ' ', 0x3000: ' ', 0xFEFF: '' };
  var WX1 = { 0x2018: 222, 0x2019: 222, 0x201A: 222, 0x201C: 333, 0x201D: 333, 0x201E: 333, 0x2013: 556, 0x2014: 1000, 0x2022: 350, 0x2026: 1000, 0x2039: 333, 0x203A: 333, 0x20AC: 556, 0x0152: 722, 0x0153: 500, 0x0178: 667, 0x0192: 278, 0x02C6: 333, 0x02DC: 333, 0x2030: 1000, 0x2020: 556, 0x2021: 556, 0x2122: 1000 };
  var WX2 = { 0x2018: 238, 0x2019: 238, 0x201A: 278, 0x201C: 474, 0x201D: 474, 0x201E: 500, 0x2013: 556, 0x2014: 1000, 0x2022: 350, 0x2026: 1000, 0x2039: 333, 0x203A: 333, 0x20AC: 556, 0x0152: 1000, 0x0153: 667, 0x0178: 722, 0x0192: 333, 0x02C6: 333, 0x02DC: 333, 0x2030: 1000, 0x2020: 556, 0x2021: 556, 0x2122: 1000 };
  var SEV = { critical: 'KRITIS', high: 'TINGGI', medium: 'SEDANG', low: 'RENDAH', info: 'INFO', pass: 'SESUAI' };
  var SEVC = { critical: [0.75, 0.07, 0.23], high: [0.76, 0.25, 0.05], medium: [0.93, 0.69, 0.1], low: [0.1, 0.7, 0.82], info: [0.45, 0.51, 0.6], pass: [0.13, 0.63, 0.47] };
  var NAVY = [0.05, 0.12, 0.21], BODY = [0.2, 0.24, 0.3], GRAY = [0.35, 0.4, 0.48], LIGHT = [0.58, 0.63, 0.7], LINE = [0.84, 0.87, 0.91], PINK = [0.8, 0.08, 0.33], TEAL = [0, 0.33, 0.42];

  function n(v) { return String(Math.round(v * 100) / 100); }
  function toWin(s, cnt) {
    s = String(s == null ? '' : s);
    var out = '', i, c, m;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 32) { if (c === 9 || c === 10 || c === 13) out += ' '; continue; }
      if (c <= 126) { out += s[i]; continue; }
      m = MAP[c];
      if (m != null) { out += m; continue; }
      if (c >= 0x0300 && c <= 0x036F) continue; // tanda diakritik terpisah
      if (WIN[c] != null) { out += String.fromCharCode(WIN[c]); continue; } // → byte WinAnsi
      if (c >= 160) { out += s[i]; continue; }
      out += '?'; if (cnt) cnt.n++;
    }
    return out;
  }
  function pdfStr(s) {
    var out = '(', i, c;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c === 40 || c === 41 || c === 92) out += '\\' + s[i];
      else if (c < 32 || c > 126) out += '\\' + c.toString(8).padStart(3, '0');
      else out += s[i];
    }
    return out + ')';
  }
  var WB = { 0x80: 556, 0x82: 228, 0x83: 278, 0x84: 332, 0x85: 1000, 0x86: 556, 0x87: 556, 0x88: 333, 0x89: 1000, 0x8A: 556, 0x8B: 333, 0x8C: 722, 0x8E: 611, 0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0x95: 350, 0x96: 556, 0x97: 1000, 0x98: 333, 0x99: 1000, 0x9A: 500, 0x9B: 333, 0x9C: 500, 0x9E: 500, 0x9F: 667 };
  function cw(c, b) {
    if (c >= 32 && c <= 126) return (b ? W2 : W1)[c - 32];
    if (c < 160 && c > 126) return WB[c] || 556;
    var base = String.fromCharCode(c).normalize('NFD').charCodeAt(0);
    if (base >= 32 && base <= 126) return (b ? W2 : W1)[base - 32];
    return (b ? WX2 : WX1)[c] || 556;
  }
  /* lebar tepat untuk penempatan; lebar +4% hanya untuk memutuskan penggulungan (margin aman) */
  function strW(s, b, size) {
    var t = 0, i;
    for (i = 0; i < s.length; i++) t += cw(s.charCodeAt(i), b);
    return t * size / 1000;
  }
  function fw(s, b, size) { return strW(s, b, size) * 1.04; }
  function fit(s, b, size, maxW) {
    if (fw(s, b, size) <= maxW) return s;
    var out = s;
    while (out.length > 1 && fw(out + '…', b, size) > maxW) out = out.slice(0, -1);
    return out + '…';
  }
  function rgb(c) { return n(c[0]) + ' ' + n(c[1]) + ' ' + n(c[2]) + ' rg'; }
  function tOp(text, x, y, size, bold, color) {
    return 'BT /F' + (bold ? 2 : 1) + ' ' + n(size) + ' Tf ' + rgb(color || NAVY) + ' 1 0 0 1 ' + n(x) + ' ' + n(y) + ' Tm ' + pdfStr(text) + ' Tj ET\n';
  }
  function wrap(segs, size, maxW) {
    var lines = [], line = { parts: [], w: 0 }, spW;
    segs.forEach(function (s) {
      if (!s.t) return;
      spW = strW(' ', s.b, size);
      var re = /\S+/g, m, pos = 0, word, ww, gap, k, cur;
      while ((m = re.exec(s.t))) {
        word = m[0]; ww = fw(word, s.b, size);
        gap = pos < m.index;
        if (line.parts.length && line.w * 1.04 + (gap ? spW * 1.04 : 0) + ww > maxW) { lines.push(line); line = { parts: [], w: 0 }; gap = false; }
        if (gap && line.parts.length) { line.parts.push({ t: ' ', b: s.b }); line.w += spW; }
        if (ww > maxW && !line.parts.length) { // kata melebihi lebar kolom: potong per aksara
          cur = '';
          for (k = 0; k < word.length; k++) {
            if (fw(cur + word[k], s.b, size) > maxW) { line.parts.push({ t: cur, b: s.b }); lines.push(line); line = { parts: [], w: 0 }; cur = ''; }
            cur += word[k];
          }
          if (cur) { line.parts.push({ t: cur, b: s.b }); line.w += strW(cur, s.b, size); }
          pos = m.index + word.length;
          continue;
        }
        line.parts.push({ t: word, b: s.b }); line.w += strW(word, s.b, size);
        pos = m.index + word.length;
      }
    });
    if (line.parts.length || !lines.length) lines.push(line);
    return lines;
  }
  function val(v) {
    if (v == null || !isFinite(v)) return '–';
    return Math.abs(v) < 1 ? FX.x(v, 4) : FX.rupiah(v);
  }
  function rowLine(r) {
    var where = r.page != null ? 'hal. ' + r.page : (r.row != null ? 'baris ' + r.row : ''), bits = [];
    if (r.score != null) bits.push('skor isolasi ' + FX.x(r.score, 3));
    if (r.expect != null && r.got != null) bits.push('seharusnya ' + val(r.expect) + ', tercatat ' + val(r.got));
    else if (r.amount != null) bits.push('nilai ' + val(r.amount));
    if (r.ratio != null && isFinite(r.ratio)) bits.push('rasio ' + FX.x(r.ratio, 4));
    return where + (r.text ? ' · ' + r.text : '') + (bits.length ? ' · ' + bits.join(' · ') : '');
  }

  /* ---------- dokumen: kursor menurun dari atas halaman ---------- */
  function Doc(meta) {
    this.meta = meta || {};
    this.pages = [];
    this.repl = { n: 0 };
    this.newPage();
  }
  Doc.prototype.newPage = function () {
    this.pages.push({ ops: [], imgs: [] });
    this.p = this.pages[this.pages.length - 1];
    this.y = PH - M;
    this.abs('Forensix AI Scanner ' + FX.VERSION + '  ·  ' + (this.meta.code || ''), M, PH - M + 9, 8, false, GRAY);
    this.abs('Laporan audit forensik data', PW - M, PH - M + 9, 8, false, GRAY, 0, 'r');
    this.rect(M, PH - M + 1, PW - 2 * M, 0.8, LINE);
    this.y -= 22;
  };
  Doc.prototype.ensure = function (h) { if (this.y - h < BOT) this.newPage(); };
  Doc.prototype.rect = function (x, y, w, h, c) { this.p.ops.push(rgb(c) + ' ' + n(x) + ' ' + n(y) + ' ' + n(w) + ' ' + n(h) + ' re f\n'); };
  Doc.prototype.abs = function (text, x, y, size, bold, color, maxW, align) {
    var t = toWin(text, this.repl);
    if (maxW) t = fit(t, bold, size, maxW);
    if (align === 'r') x -= strW(t, bold, size); else if (align === 'c') x -= strW(t, bold, size) / 2;
    this.p.ops.push(tOp(t, x, y, size, bold, color));
  };
  Doc.prototype.emitLine = function (ln, x, y, size, color) {
    for (var k = 0; k < ln.parts.length; k++) { this.p.ops.push(tOp(ln.parts[k].t, x, y, size, ln.parts[k].b, color)); x += strW(ln.parts[k].t, ln.parts[k].b, size); }
  };
  Doc.prototype.text = function (segs, o) {
    o = o || {};
    if (typeof segs === 'string') segs = [{ t: segs, b: o.bold }];
    var size = o.size || 10, lead = o.lead || 1.42, x = o.x || M, maxW = o.maxW || (PW - M - x);
    var lines = wrap(segs.map(function (s) { return { t: toWin(s.t, this.repl), b: s.b }; }, this), size, maxW), i;
    for (i = 0; i < lines.length; i++) {
      this.ensure(size * lead);
      if (!i && o.gap) this.y -= o.gap;
      this.emitLine(lines[i], x, this.y - size * 0.8, size, o.c || BODY);
      this.y -= size * lead;
    }
    this.y -= o.after || 0;
  };
  Doc.prototype.table = function (cols, rows, o) {
    o = o || {};
    var size = o.size || 8.5, pad = 5, lead = 1.32, x0 = o.x || M, inner = PW - M - x0, self = this, i, j, k;
    var tot = 0;
    cols.forEach(function (c) { tot += c.w; });
    var W = cols.map(function (c) { return c.w / tot * inner; });
    function head() {
      var H = size * lead + 2 * pad, x = x0;
      self.ensure(H + 14);
      self.rect(x0, self.y - H, inner, H, NAVY);
      for (j = 0; j < cols.length; j++) {
        self.abs(cols[j].t, cols[j].r ? x + W[j] - pad : x + pad, self.y - pad - size * 0.8, size, true, [0.95, 0.98, 1], W[j] - 2 * pad, cols[j].r ? 'r' : 'l');
        x += W[j];
      }
      self.y -= H;
    }
    if (!o.noHead) head();
    for (i = 0; i < rows.length; i++) {
      var lay = [], H = size * lead + 2 * pad;
      for (j = 0; j < cols.length; j++) {
        var cell = rows[i][j], s = cell == null ? '' : String(typeof cell === 'object' ? (cell.t == null ? '' : cell.t) : cell), bold = !!cell && typeof cell === 'object' && !!cell.b;
        var lines = s === '' ? [] : wrap([{ t: toWin(s, self.repl), b: bold }], size, W[j] - 2 * pad);
        lay.push({ lines: lines });
        H = Math.max(H, lines.length * size * lead + 2 * pad);
      }
      var pg = this.pages.length;
      this.ensure(H + 1);
      if (this.pages.length !== pg && !o.noHead) head();
      if (i % 2 === 1) this.rect(x0, this.y - H, inner, H, [0.955, 0.965, 0.98]);
      var x = x0;
      for (j = 0; j < cols.length; j++) {
        for (k = 0; k < lay[j].lines.length; k++) this.emitLine(lay[j].lines[k], cols[j].r ? x + W[j] - pad - lay[j].lines[k].w : x + pad, this.y - pad - size * 0.8 - k * size * lead, size, o.c || BODY);
        x += W[j];
      }
      this.y -= H;
    }
    this.rect(x0, this.y - 0.6, inner, 0.6, LINE);
    this.y -= 12;
  };
  Doc.prototype.image = function (jpeg, w, h) {
    var k = Math.min((PW - 2 * M) / w, 250 / h), dw = w * k, dh = h * k;
    this.ensure(dh + 8);
    var id = this.p.imgs.length + 1;
    this.p.imgs.push({ bytes: jpeg, w: w, h: h });
    this.p.ops.push('q ' + n(dw) + ' 0 0 ' + n(dh) + ' ' + n(M) + ' ' + n(this.y - dh) + ' cm /Im' + id + ' Do Q\n');
    this.y -= dh + 8;
  };
  Doc.prototype.finding = function (f) {
    var i, lbl = SEV[f.sev] || String(f.sev || '').toUpperCase(), col = SEVC[f.sev] || SEVC.info;
    this.ensure(62);
    var top = this.y, bw = strW(lbl, true, 7.5) + 14;
    this.rect(M, top - 15, bw, 15, col);
    this.abs(lbl, M + bw / 2, top - 10, 7.5, true, [1, 1, 1], 0, 'c');
    this.y -= 18;
    this.text([{ t: f.title, b: true }], { x: M + bw + 10, size: 11.5, lead: 1.3, c: NAVY, maxW: PW - M - (M + bw + 10), after: 3 });
    this.text(f.detail, { size: 10, after: 3 });
    for (i = 0; i < (f.evidence || []).length; i++) this.text([{ t: f.evidence[i].label + ': ', b: true }, { t: f.evidence[i].value }], { size: 9, c: GRAY, x: M + 10, lead: 1.35 });
    for (i = 0; i < Math.min(10, (f.rows || []).length); i++) this.text('• ' + rowLine(f.rows[i]), { size: 9, c: [0.28, 0.32, 0.38], x: M + 10, lead: 1.35 });
    if (f.rec) this.text([{ t: 'Rekomendasi: ', b: true }, { t: f.rec }], { size: 9.5, c: TEAL, x: M + 10, gap: 2, lead: 1.38 });
    this.y -= 13;
  };
  Doc.prototype.done = function () {
    var self = this, chunks = [], pos = 0, offs = [], N = this.pages.length, i;
    function raw(s) { chunks.push(s); pos += s.length; }
    function bin(u8) { chunks.push(u8); pos += u8.length; }
    function obj(i2, body) { offs[i2] = pos; raw(i2 + ' 0 obj\n' + body + '\nendobj\n'); }
    // catatan kaki per halaman
    (this.meta.noFoot ? [] : this.pages).forEach(function (p, k) {
      var f = 'Halaman ' + (k + 1) + ' dari ' + N + ' · ' + (self.meta.dateTxt || '') + ' · analisis berjalan di perangkat pengguna';
      p.ops.push(tOp(toWin(f, {}), M, 28, 7.5, false, LIGHT), tOp('Temuan adalah indikasi statistik, bukan bukti kecurangan.', PW - M - strW('Temuan adalah indikasi statistik, bukan bukti kecurangan.', false, 7.5), 28, 7.5, false, LIGHT));
    });
    var id = 5, pg = [];
    this.pages.forEach(function (p) { p.im = []; p.imgs.forEach(function (im) { p.im.push(id); im.id = id; id++; }); });
    this.pages.forEach(function () { pg.push({ page: id, cont: id + 1 }); id += 2; });
    raw('%PDF-1.4\n'); bin(new Uint8Array([37, 226, 227, 207, 211, 10]));
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + pg.map(function (x) { return x.page + ' 0 R'; }).join(' ') + '] /Count ' + N + ' >>');
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    this.pages.forEach(function (p) {
      p.imgs.forEach(function (im) {
        offs[im.id] = pos;
        raw(im.id + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.bytes.length + ' >>\nstream\n');
        bin(im.bytes); raw('\nendstream\nendobj\n');
      });
    });
    this.pages.forEach(function (p, k) {
      var xo = p.im.map(function (x, q) { return '/Im' + (q + 1) + ' ' + x + ' 0 R'; }).join(' '), s = p.ops.join('');
      obj(pg[k].page, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + n(PW) + ' ' + n(PH) + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ' + xo + ' >> /ProcSet [/PDF /Text /ImageC] >> /Contents ' + pg[k].cont + ' 0 R >>');
      offs[pg[k].cont] = pos; raw(pg[k].cont + ' 0 obj\n<< /Length ' + s.length + ' >>\nstream\n'); raw(s); raw('\nendstream\nendobj\n');
    });
    var total = id - 1, xref = pos;
    raw('xref\n0 ' + (total + 1) + '\n0000000000 65535 f \n');
    for (i = 1; i <= total; i++) raw(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
    raw('trailer\n<< /Size ' + (total + 1) + ' /Root 1 0 R /Info << /Title ' + pdfStr(toWin(this.meta.title || ('Laporan audit forensik - ' + (this.meta.file || '')), {})) + ' /Producer (Forensix AI Scanner ' + FX.VERSION + ') >> >>\nstartxref\n' + xref + '\n%%EOF\n');
    var out = new Uint8Array(pos), o = 0;
    chunks.forEach(function (c) {
      if (typeof c === 'string') { for (var k = 0; k < c.length; k++) out[o++] = c.charCodeAt(k); }
      else { out.set(c, o); o += c.length; }
    });
    return new Blob([out], { type: 'application/pdf' });
  };

  /* ---------- isi laporan (netral: dirender ke PDF atau teks) ---------- */
  var DOC_KIND = { total: 'Total vs rincian', change: 'Kembalian', tax: 'Tarif pajak', taxprinted: 'Persentase pajak tercetak', repeated: 'Nilai berulang', noTotal: 'Baris total tidak ditemukan' };
  R.blocks = function (res, ds, meta) {
    var B = [], c = res.counts, i, b = res.benford, fo = res.forest;
    B.push({ k: 'title', t: 'LAPORAN AUDIT FORENSIK DATA' });
    B.push({ k: 'sub', t: 'Forensix AI Scanner ' + FX.VERSION + ' · kode ' + meta.code + ' · ' + FX.date(meta.date) });
    B.push({ k: 'h1', t: '1. Informasi berkas' });
    B.push({ k: 'kv', rows: [
      ['Berkas', meta.file], ['Jenis', meta.typeLabel], ['Ukuran', FX.bytes(meta.size)],
      ['Cakupan', FX.num(meta.rows) + ' ' + (meta.unit || 'baris') + (meta.ocr ? ' · ' + meta.ocr + ' halaman dibaca dengan OCR' : '') + (meta.viewLimit ? ' · tampilan gambar dibatasi ' + meta.viewLimit + ' halaman pertama' : '')],
      ['Angka terdeteksi', FX.num(res.numbersTotal) + ' angka' + (res.popCount !== res.numbersTotal ? ' · ' + FX.num(res.popCount) + ' layak diuji Benford' : '') + (meta.chars ? ' · ' + FX.num(meta.chars) + ' karakter teks' : '')],
      ['Waktu analisis', FX.secs(meta.time)], ['Sensitivitas model AI', meta.sens === 'low' ? 'rendah' : (meta.sens === 'high' ? 'tinggi' : 'normal')]
    ] });
    (res.notes || []).forEach(function (t) { B.push({ k: 'p', t: t, small: true }); });
    B.push({ k: 'h1', t: '2. Skor risiko' });
    B.push({ k: 'score', score: res.score, label: res.levelLabel, note: res.levelNote, counts: c });
    B.push({
      k: 'table', cols: [{ t: 'Komponen', w: 24 }, { t: 'Skor', w: 10, r: true }, { t: 'Bobot', w: 12, r: true }, { t: 'Catatan', w: 54 }],
      rows: res.components.map(function (x) { return [x.name, x.score == null ? '–' : String(x.score), x.score == null ? '–' : FX.pct(x.weight, 0), x.note]; })
    });
    B.push({ k: 'h1', t: '3. Temuan (' + c.total + ' di luar yang berstatus sesuai)' });
    if (!res.findings.length) B.push({ k: 'p', t: 'Tidak ada temuan.' });
    res.findings.forEach(function (f) { B.push({ k: 'finding', f: f }); });
    B.push({ k: 'h1', t: '4. Statistik pemeriksaan' });
    if (b) {
      B.push({ k: 'h2', t: '4.1 Uji Benford — digit pertama (n=' + FX.num(b.n) + ')' });
      B.push({ k: 'p', t: 'MAD ' + FX.num(b.mad, 4) + ' · derau sampling ' + FX.num(b.noise, 4) + ' · rasio ' + FX.num(b.ratio, 2) + '× · chi-kuadrat ' + FX.num(b.chi2, 2) + ' (df 8) · nilai-p ' + (b.p < 0.0001 ? '< 0,0001' : FX.num(b.p, 4)) + ' · simpangan absolut maksimum ' + FX.pct(Math.max.apply(null, b.digits.map(function (x) { return Math.abs(x.dev); })), 2) + ' (ambang Nigrini 0,0150)' });
      B.push({ k: 'image' });
      B.push({ k: 'table', cols: [{ t: 'Digit', w: 12, r: true }, { t: 'Harapan', w: 16, r: true }, { t: 'Data', w: 16, r: true }, { t: 'Selisih', w: 16, r: true }, { t: 'Z', w: 12, r: true }, { t: 'Banyak', w: 14, r: true }],
        rows: b.digits.map(function (x) { return [String(x.d), FX.pct(x.exp, 1), FX.pct(x.act, 1), (x.dev > 0 ? '+' : '') + FX.pct(x.dev, 2), FX.x(x.z, 2), FX.num(x.count)]; }) });
      if (b.two) B.push({ k: 'p', t: 'Uji dua digit awal (90 kelompok): MAD ' + FX.num(b.two.mad, 5) + ' = ' + FX.num(b.two.ratio, 2) + '× derau wajar. Kelompok terbesar penyimpangannya: ' + b.two.groups.slice().sort(function (p, q) { return Math.abs(q.dev) - Math.abs(p.dev); }).slice(0, 6).map(function (g) { return g.k + ' (' + FX.pct(g.act, 1) + ' vs ' + FX.pct(g.exp, 1) + ')'; }).join(', ') + '.', small: true });
    } else {
      B.push({ k: 'h2', t: '4.1 Uji Benford' });
      B.push({ k: 'p', t: 'Tidak dijalankan: hanya ' + res.popCount + ' angka ≥ 10 yang layak (minimal 20).', small: true });
    }
    var ch = res.chain;
    if (ch && ch.checks && ch.checks.length) {
      B.push({ k: 'h2', t: '4.2 Pemeriksaan relasional (' + ch.checks.length + ')' });
      B.push({ k: 'table', cols: [{ t: 'Pemeriksaan', w: 44 }, { t: 'Dievaluasi', w: 12, r: true }, { t: 'Pelanggaran', w: 14, r: true }, { t: 'Hasil', w: 14, r: true }, { t: 'Skor', w: 8, r: true }],
        rows: ch.checks.map(function (x) {
          var nm = x.expr || (DOC_KIND[x.kind] || x.kind) + (x.page ? ' (hal. ' + x.page + ')' : '');
          var ok = x.kind === 'repeated' ? false : (x.ok == null ? !x.violations.length : x.ok);
          return [nm, FX.num(x.evaluated), x.violations ? FX.num(x.violations.length) : '–', ok ? 'sesuai' : (x.kind === 'repeated' ? 'berulang' : 'tidak cocok'), x.score == null ? '–' : String(x.score)];
        }) });
    } else if (ds && ds.kind === 'doc') {
      B.push({ k: 'h2', t: '4.2 Pemeriksaan dokumen' });
      B.push({ k: 'p', t: (ch && ch.note) || 'Tidak ada rincian angka yang dapat diuji pada dokumen ini.', small: true });
    }
    if (fo) {
      B.push({ k: 'h2', t: '4.3 Model AI — Isolation Forest' });
      B.push({ k: 'p', t: fo.trees + ' pohon · psi = ' + fo.psi + ' · kedalaman maks ' + fo.depth + ' · batas skor isolasi ≥ ' + fo.threshold.toFixed(3) + ' · ' + fo.n + ' catatan · ' + fo.outliers.length + ' pencilan (' + FX.pct(fo.rate, 1) + ') · skor isolasi rata-rata pencilan ' + FX.x(fo.meanScore, 3) + ' · tertinggi ' + FX.x(fo.maxScore, 3) + ' · ' + (fo.weekend ? fo.weekend + ' bertanggal akhir pekan, ' : '') + (fo.negative ? fo.negative + ' bernilai negatif, ' : '') + (fo.round ? fo.round + ' angka bulat, ' : '') + 'skor komponen ' + fo.score, small: true });
      if (fo.outliers.length) B.push({ k: 'table', cols: [{ t: 'Lokasi', w: 18 }, { t: 'Nilai', w: 22, r: true }, { t: 'Skor isolasi', w: 16, r: true }, { t: 'Isi catatan', w: 44 }],
        rows: fo.outliers.slice(0, 15).map(function (o) { return [o.row != null ? 'baris ' + o.row : 'hal. ' + o.page + ' baris ' + o.line, FX.rupiah(o.v), FX.x(o.score, 3), o.text || '']; }) });
    } else {
      B.push({ k: 'h2', t: '4.3 Model AI — Isolation Forest' });
      B.push({ k: 'p', t: 'Tidak dijalankan.', small: true });
    }
    B.push({ k: 'h2', t: '4.4 Integritas data' });
    B.push({ k: 'p', t: res.integ ? (res.integ.note === 'bersih' ? 'Tidak ada kejanggalan integritas (urutan nomor, baris ganda, angka bulat, sel kosong).' : 'Catatan: ' + res.integ.note + ' · skor komponen ' + res.integ.score + '.') : '–', small: true });
    B.push({ k: 'h1', t: '5. Metode dan batasan' });
    METHOD.forEach(function (p) { B.push({ k: 'p', t: p }); });
    B.push({ k: 'h1', t: '6. Rujukan' });
    REFS.forEach(function (p) { B.push({ k: 'p', t: p, small: true }); });
    return B;
  };
  var METHOD = [
    'Uji Benford. Angka alami dalam data keuangan cenderung berawalan digit kecil: P(d) = log10(1 + 1/d). Distribusi digit pertama data dibandingkan dengan harapan itu melalui simpangan absolut rata-rata (MAD), chi-kuadrat (df = 8), dan bila n \u2265 200 uji 90 kelompok dua digit awal (Nigrini). Karena MAD mengecil seiring bertambahnya data, MAD dibandingkan dengan derau sampling yang diharapkan (0,7979 kali rata-rata akar(p(1 \u2212 p)) dibagi akar n); data dinyatakan menyimpang bila rasionya melebihi 1,5 (cenderung) atau 2,5 (jelas).',
    'Pemeriksaan relasional (tabel). Di setiap baris dicari hubungan antarkolom numerik: jumlah \u00D7 harga = total atau a \u00B1 b = c (minimal 85% baris cocok; toleransi 0,5% atau 1 satuan), saldo berjalan (perubahan saldo = mutasi), rasio antarkolom yang stabil, dan tarif PPN terhadap dasar pengenaan menurut tanggal: 10% sampai 31 Maret 2022, 11% dari 1 April 2022 sampai 31 Desember 2024, dan sejak 1 Januari 2025 tarif 12% (efektif tetap 11% untuk barang bukan mewah melalui DPP Nilai Lain 11/12), dengan toleransi \u00B15%. Pada dokumen (foto, pindai, PDF, Word): total dibanding dengan jumlah rincian, kembalian, tarif pajak tercetak, dan nilai yang berulang.',
    'Model AI (Isolation Forest). Setiap baris atau angka diubah menjadi fitur (logaritma nilai, posisi urutan, kebulatan angka, hari dan jam, kontras dengan tetangga, tanda negatif), lalu diisolasi oleh 100 pohon acak (psi = min(256, n), kedalaman maksimum log2 psi dibulatkan ke atas). Skor isolasi = 2^\u2212E(h)/c(psi); catatan di atas ambang (0,585 pada sensitivitas normal, maksimal 5% catatan) ditandai sebagai pencilan. Bilangan acak ditaburkan dari isi data sehingga hasil dapat direproduksi.',
    'Skor risiko 0\u2013100 adalah rata-rata berbobot komponen yang berlaku: Benford 35%, relasi akun atau dokumen 30%, model AI 25%, integritas 10%. Tingkat: 0\u201324 RENDAH, 25\u201349 WASPADA, 50\u201374 TINGGI, 75\u2013100 KRITIS.',
    'Batasan. Temuan adalah indikasi statistik, bukan bukti kecurangan; pencilan dan simpangan tetap harus dicek ke dokumen sumber. Uji Benford perlu minimal 20 nilai yang membentang beberapa orde besaran. Angka yang dikenali sebagai tanggal, waktu, nomor telepon, atau kode dikecualikan. Hasil OCR bergantung pada kualitas gambar: cocokkan angka bertanda koreksi atau keyakinan rendah dengan gambar asli. Seluruh pemrosesan berjalan di perangkat pengguna; isi berkas tidak dikirim ke server.'
  ];
  var REFS = [
    'Azevedo dkk. (2021). A Benford\u2019s law based method for fraud detection using R Library. MethodsX, 8, 101575. doi:10.1016/j.mex.2021.101575 (PMC8720889).',
    'Direktorat Jenderal Pajak, Kementerian Keuangan RI \u2014 pajak.go.id: PMK 131/PMK.03/2024 dan PMK 11/PMK.03/2025 tentang tarif PPN dan DPP Nilai Lain.'
  ];

  /* ---------- render PDF ---------- */
  R.draw = function (d, b, opts) {
    if (b.k === 'title') { d.text(b.t, { size: 20, bold: true, c: NAVY, lead: 1.2, after: 2 }); return; }
    if (b.k === 'sub') { d.text(b.t, { size: 9.5, c: GRAY, after: 8 }); d.rect(M, d.y, PW - 2 * M, 0.8, LINE); d.y -= 14; return; }
    if (b.k === 'h1') { d.text(b.t, { size: 12.5, bold: true, c: PINK, lead: 1.3, gap: 8, after: 6 }); return; }
    if (b.k === 'h2') { d.text(b.t, { size: 10.5, bold: true, c: NAVY, lead: 1.3, gap: 6, after: 4 }); return; }
    if (b.k === 'p') { d.text(b.t, { size: b.small ? 9 : 9.7, c: b.small ? GRAY : BODY, after: 4, lead: 1.45 }); return; }
    if (b.k === 'kv') { d.table([{ t: 'Keterangan', w: 26 }, { t: 'Nilai', w: 74 }], b.rows, { noHead: true }); return; }
    if (b.k === 'table') { d.table(b.cols, b.rows); return; }
    if (b.k === 'finding') { d.finding(b.f); return; }
    if (b.k === 'image') {
      if (opts && opts.jpg) d.image(opts.jpg.bytes, opts.jpg.w, opts.jpg.h);
      return;
    }
    if (b.k === 'score') {
      d.ensure(64);
      d.rect(M, d.y - 44, 52, 44, NAVY);
      d.abs(b.score == null ? '?' : String(b.score), M + 26, d.y - 27, 20, true, [1, 1, 1], 0, 'c');
      d.text(b.label, { x: M + 64, size: 15, bold: true, c: NAVY, lead: 1.25, after: 1 });
      d.text(b.note + ' Temuan: ' + b.counts.critical + ' kritis, ' + b.counts.high + ' tinggi, ' + b.counts.medium + ' sedang, ' + b.counts.low + ' rendah, ' + b.counts.info + ' info; ' + (b.counts.pass || 0) + ' pemeriksaan berstatus sesuai.', { x: M + 64, size: 9.5, c: BODY });
      d.y -= 14;
      return;
    }
  };
  R.pdf = function (res, ds, meta, opts) {
    var d = new Doc(meta), B = R.blocks(res, ds, meta), i;
    for (i = 0; i < B.length; i++) R.draw(d, B[i], opts);
    if (d.repl.n) d.text(FX.num(d.repl.n) + ' aksara di luar set karakter Latin tidak dapat ditampilkan dalam PDF ini dan diganti tanda tanya; teks lengkap tersedia di ekspor .txt.', { size: 8, c: LIGHT });
    return d.done();
  };
  /* JPEG dari kanvas untuk disisipkan ke laporan */
  R.jpeg = function (canvas, quality) {
    var b64 = canvas.toDataURL('image/jpeg', quality || 0.82).split(',')[1], s = atob(b64), u8 = new Uint8Array(s.length), i;
    for (i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return { bytes: u8, w: canvas.width, h: canvas.height };
  };

  /* ---------- render teks ---------- */
  function wrapText(s, w) {
    var out = [], line = '', re = /\S+/g, m;
    s = String(s == null ? '' : s);
    while ((m = re.exec(s))) { if (line && line.length + 1 + m[0].length > w) { out.push(line); line = m[0]; } else line = line ? line + ' ' + m[0] : m[0]; }
    if (line) out.push(line);
    return out;
  }
  function pad(s, w) { s = String(s); while (s.length < w) s += ' '; return s; }
  R.toText = function (res, ds, meta) {
    var B = R.blocks(res, ds, meta), L = [], W = 104, i, j;
    function para(s, ind) { wrapText(s, W - (ind || 0)).forEach(function (l) { L.push((ind ? ' '.repeat(ind) : '') + l); }); L.push(''); }
    B.forEach(function (b) {
      if (b.k === 'title') { L.push(b.t, '='.repeat(b.t.length), ''); return; }
      if (b.k === 'sub') { L.push(b.t, ''); return; }
      if (b.k === 'h1') { L.push(b.t.toUpperCase(), '-'.repeat(b.t.length)); return; }
      if (b.k === 'h2') { L.push(b.t); return; }
      if (b.k === 'p') { para(b.t); return; }
      if (b.k === 'kv') { b.rows.forEach(function (r) { para(r[0] + ': ' + r[1], 2); }); L.push(''); return; }
      if (b.k === 'table') {
        para(b.cols.map(function (c) { return c.t; }).join(' | '), 2);
        b.rows.forEach(function (r) { para(r.map(function (c) { return c == null ? '' : (typeof c === 'object' ? c.t : c); }).join(' | '), 2); });
        L.push('');
        return;
      }
      if (b.k === 'score') { L.push('SKOR RISIKO: ' + b.score + ' / 100 - ' + b.label, b.note, 'Temuan: ' + b.counts.critical + ' kritis, ' + b.counts.high + ' tinggi, ' + b.counts.medium + ' sedang, ' + b.counts.low + ' rendah, ' + b.counts.info + ' info, ' + (b.counts.pass || 0) + ' sesuai.', ''); return; }
      if (b.k === 'image') { L.push('[Grafik 3D Benford tersedia di aplikasi dan laporan PDF]', ''); return; }
      var f = b.f;
      L.push('[' + (SEV[f.sev] || f.sev) + '] ' + f.title);
      para(f.detail, 2);
      (f.evidence || []).forEach(function (e) { L.push('  ' + pad(e.label + ':', 30) + e.value); });
      (f.rows || []).slice(0, 10).forEach(function (r) { para('- ' + rowLine(r), 2); });
      if (f.rec) para('Rekomendasi: ' + f.rec, 2);
      L.push('');
    });
    return L.join('\n');
  };
  R.summary = function (res, meta) {
    var c = res.counts, top = res.findings.filter(function (f) { return f.sev !== 'pass' && f.sev !== 'info'; }).slice(0, 4);
    return ['Forensix AI Scanner - ' + meta.code + ' · ' + meta.file,
      'Skor risiko: ' + (res.score == null ? '–' : res.score) + '/100 (' + res.levelLabel + ') · ' + c.total + ' temuan (' + c.critical + ' kritis, ' + c.high + ' tinggi, ' + c.medium + ' sedang, ' + c.low + ' rendah, ' + c.info + ' info)',
      res.components.filter(function (x) { return x.score != null; }).map(function (x) { return x.name + ' ' + x.score; }).join(' · ')]
      .concat(top.map(function (f) { return '- [' + (SEV[f.sev] || f.sev) + '] ' + f.title; })).join('\n');
  };
  /* ---------- CSV daftar angka ---------- */
  R.numbersCsv = function (res, ds) {
    var head = ['sumber', 'halaman', 'baris', 'kolom', 'teks_baris', 'angka', 'nilai', 'jenis', 'keyakinan', 'koreksi_ocr'], out = [head.join(';')];
    res.numbers.forEach(function (x) {
      var tbl = ds && ds.kind === 'table', src = tbl ? 'tabel' : 'dokumen';
      out.push([src, x.page != null ? x.page : '', x.row != null ? x.row : (x.line != null ? x.line + 1 : ''), tbl ? (x.colName || '') : '', tbl ? '' : (x.text || ''), x.raw, String(x.v), x.kind || x.group || '', x.conf != null ? Math.round(x.conf) : '', x.fixed || ''].map(FX.csvCell).join(';'));
    });
    return '\ufeff' + out.join('\r\n');
  };
  /* dokumen kosong (tanpa kop laporan) untuk menyusun PDF apa pun dari dalam aplikasi */
  R.createDoc = function (meta) {
    var d = new Doc(meta || {});
    if (meta && meta.blank) { d.pages[0].ops.length = 0; d.y = PH - M; }
    return d;
  };
  R.M = M; R.PW = PW; R.PH = PH;
  /* PDF yang setiap halamannya satu gambar penuh (untuk membuat contoh PDF hasil scan) */
  R.imagePdf = function (imgs, title) {
    var d = new Doc({ code: '', noFoot: true, dateTxt: '' });
    d.pages = imgs.map(function (im) {
      var k = Math.min((PW - 2 * M) / im.w, (PH - 2 * M) / im.h), w = im.w * k, h = im.h * k;
      return { ops: ['q ' + n(w) + ' 0 0 ' + n(h) + ' ' + n((PW - w) / 2) + ' ' + n((PH - h) / 2) + ' cm /Im1 Do Q\n'], imgs: [im] };
    });
    d.meta.title = title;
    return d.done();
  };
  R.SEV = SEV;
  FX.R = R;
})(window.FX);
