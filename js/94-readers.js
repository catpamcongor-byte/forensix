/* Pembaca berkas → himpunan data analisis (ds).
   Tabel (CSV/Excel): {kind:'table', columns, rows, rawLines, …}
   Dokumen (PDF/Word/gambar/teks): {kind:'doc', pages, lines, numbers, numbersAll, …}
   Setiap baris teks mendapat daftar angka (nilai, jenis, kotak deteksi) agar semua tulisan
   dan angka — termasuk hasil OCR — ikut diperiksa. */
(function (FX) {
  'use strict';
  var RD = {};
  var T = FX.T, E = FX.E;
  var MAX_ROWS = FX.MAX_ROWS_SCORE;   // baris tabel yang ikut dianalisis
  var MAX_RAW = 400;                  // baris teks mentah yang disimpan untuk tampilan
  var RAW_LEN = 400;                   // panjang tiap baris mentah
  var MAX_INFER = 20000;              // baris pertama yang dipakai mengenali tabel dari teks
  var MAX_TXT_LINES = 6000;           // baris teks dokumen teks biasa
  var PAGE_LINES = 60, PAGE_CHARS = 3500, MAX_DOCX_IMG = 4;
  var RE_FIXABLE = /^[\dOoIlSB|.,()\s]+$/;

  RD.ext = function (name) { var m = /\.([a-z0-9]+)$/i.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; };

  /* jenis berkas → {k, label}; null bila tidak didukung */
  RD.classify = function (file) {
    var ext = RD.ext(file.name), type = String(file.type || '').toLowerCase();
    if (ext === 'csv' || ext === 'tsv' || ext === 'txt' || type === 'text/csv' || type === 'text/plain') return { k: 'text', label: 'Tabel CSV / teks' };
    if (ext === 'xlsx' || ext === 'xlsm') return { k: 'xlsx', label: 'Lembar Excel' };
    if (ext === 'docx') return { k: 'docx', label: 'Dokumen Word' };
    if (ext === 'pdf' || type === 'application/pdf') return { k: 'pdf', label: 'PDF' };
    if (/^image\/(jpeg|png|webp|bmp|gif|avif|x-icon|vnd\.microsoft\.icon|tiff)$/.test(type) || /^(jpe?g|png|webp|bmp|gif|avif)$/.test(ext)) return { k: 'image', label: 'Foto / scan (OCR)' };
    return null;
  };

  /* kemajuan OCR (Tesseract) → bilah status */
  function ocrLog(onProg, pos) {
    return function (m) {
      if (!m || m.progress == null) return;
      var p = pos();
      if (m.status === 'recognizing text') onProg(p.base + p.span * m.progress, 'OCR ' + p.label + ' · ' + Math.round(m.progress * 100) + '%');
      else if (m.status === 'loading language traineddata') onProg(p.base, 'memuat kamus OCR · ' + Math.round(m.progress * 100) + '%');
    };
  }

  RD.read = async function (file, cls, opts, onProg) {
    var buf = await file.arrayBuffer();
    if (!buf.byteLength) throw new Error('Berkas kosong (0 byte).');
    if (cls.k === 'text') return RD.text(buf, file.name);
    if (cls.k === 'xlsx') return RD.xlsx(buf);
    if (cls.k === 'docx') return RD.docx(buf, opts, onProg);
    if (cls.k === 'pdf') return RD.pdf(buf, opts, onProg);
    return RD.image(file, opts, onProg);
  };

  /* ---------- dokumen: halaman → baris & angka ---------- */
  // OCR sering menukar huruf mirip digit (1.5OO.OOO): diperbaiki dan ditandai sebagai koreksi
  function fixTok(tok, style) {
    if (!RE_FIXABLE.test(tok) || !/\d/.test(tok)) return null;
    var f = tok.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
    if (f === tok) return null;
    var n = T.findNumbers(f, style)[0];
    return n ? { n: n, raw: f } : null;
  }
  /* angka pada satu baris teks; kata dirangkai dengan kotak deteksi (bbox) dari daftar kata halaman */
  RD.lineNums = function (pg, ln, style, wp) {
    var text = ln.text || '', words = pg.words || [], out = [], re = /\S+/g, m, tok, n, fx, k, wd;
    while ((m = re.exec(text)) !== null) {
      tok = m[0];
      n = T.findNumbers(T.maskDates(tok), style)[0];
      fx = null;
      if (!n && pg.source === 'ocr') { fx = fixTok(tok, style); if (fx) n = fx.n; }
      wd = null;
      for (k = wp; k < words.length && k < wp + 8; k++) {
        if (words[k].text === tok) { wd = words[k]; wp = k + 1; break; }
      }
      if (!n) continue;
      out.push({ v: n.v, raw: n.raw, kind: n.kind, index: m.index, len: tok.length, fixed: fx ? fx.raw : null, conf: ln.conf, bbox: wd ? wd.bbox : null });
    }
    return { nums: out, wp: wp };
  };

  RD.doc = function (pages, notes, extra) {
    extra = extra || {};
    notes = (notes || []).slice();
    var lines = [], numbers = [], numbersAll = [], chars = 0, ocrPages = 0, lowConf = 0, confSum = 0, confN = 0, fixed = 0, sample = [];
    pages.forEach(function (p, k) {
      p.n = p.n || k + 1;
      (p.lines || []).forEach(function (ln) { if (sample.length < 4000 && ln.text) sample.push(ln.text); });
    });
    var style = T.detectStyle(sample.join('\n'));
    pages.forEach(function (p) {
      var wp = 0, ls = p.lines || [];
      if (p.source === 'ocr') ocrPages++;
      p.gi0 = lines.length;
      ls.forEach(function (ln, li) {
        var r = RD.lineNums(p, ln, style, wp), nums = r.nums, text = ln.text || '', gi = lines.length;
        wp = r.wp;
        ln.nums = nums;
        lines.push({ text: text, page: p.n, conf: p.source === 'ocr' ? ln.conf : null, nums: nums, bbox: ln.bbox || null, gi: gi });
        chars += text.replace(/\s/g, '').length;
        if (p.source === 'ocr' && ln.conf != null) { confSum += ln.conf; confN++; if (ln.conf < 60) lowConf++; }
        nums.forEach(function (n) {
          if (!n.v) return;
          var o = { v: n.v, raw: n.raw, kind: n.kind, page: p.n, line: li, gi: gi, text: text, fixed: n.fixed, conf: p.source === 'ocr' && ln.conf != null ? ln.conf : null, bbox: n.bbox };
          numbersAll.push(o);
          if (n.fixed) fixed++;
          // persen dan tahun bukan nominal: tetap terdeteksi, tetapi tidak masuk uji Benford / relasi
          if (n.kind !== 'year' && n.kind !== 'pct') numbers.push(o);
        });
      });
    });
    if (!lines.length) notes.push('Tidak ada baris teks yang terbaca dari dokumen ini.');
    return {
      kind: 'doc', pages: pages, lines: lines, numbers: numbers, numbersAll: numbersAll, style: style,
      stats: { chars: chars, ocrPages: ocrPages, pages: pages.length, lines: lines.length, lowConf: lowConf, confMean: confN ? confSum / confN : null, fixed: fixed },
      notes: notes, ocr: ocrPages, viewLimit: extra.viewLimit || 0
    };
  };

  /* ---------- tabel ---------- */
  RD.table = function (tb, rawLines, rawTotal, chars, notes, extra) {
    extra = extra || {};
    notes = (notes || []).slice();
    var id = 0, en = 0, style = 'id';
    if (tb.rows.length > MAX_ROWS) {
      tb.rows.length = MAX_ROWS;
      notes.push('Hanya ' + FX.num(MAX_ROWS) + ' baris pertama yang dianalisis (berkas memiliki lebih banyak baris).');
    }
    if (Array.isArray(tb.style)) tb.style.forEach(function (s, j) { if (s && tb.columns[j] && tb.columns[j].numeric) { if (s === 'en') en++; else id++; } });
    if (en > id) style = 'en';
    else if (!id && !en) style = T.detectStyle(rawLines.slice(0, 200).join('\n'));
    return {
      kind: 'table', columns: tb.columns, rows: tb.rows, hasHeader: tb.hasHeader, colStyles: Array.isArray(tb.style) ? tb.style : null,
      style: style, meta: tb.meta || {}, rawLines: rawLines, rawTotal: rawTotal,
      stats: { rows: tb.rows.length, cols: tb.columns.length, chars: chars }, notes: notes, inferred: !!extra.inferred
    };
  };

  /* ---------- CSV / TSV / TXT ---------- */
  RD.text = function (buf, name) {
    var dec = T.decode(buf), text = dec.text, notes = [];
    if (!/\S/.test(text)) throw new Error('Berkas kosong atau tidak memiliki teks yang terbaca.');
    var all = text.split(/\r?\n/), raw = [], i, l;
    for (i = 0; i < all.length; i++) { l = all[i].trim(); if (l && raw.length < MAX_RAW) raw.push(l.slice(0, RAW_LEN)); }
    var nonEmpty = all.filter(function (x) { return x.trim(); });
    var chars = text.replace(/\s/g, '').length, delim = T.detectDelim(text);
    var tb = T.buildTable(T.parseCsv(text, delim), { delimiter: delim, encoding: dec.enc });
    var style = T.detectStyle(raw.join('\n'));
    var numeric = tb && tb.columns.some(function (c) { return c.numeric; });
    if (tb && numeric) return RD.table(tb, raw, nonEmpty.length, chars, notes);
    // tanpa kolom angka: mungkin daftar teks berpola (mis. "tanggal penjual nilai nilai") → tabel tersirat
    var inf = nonEmpty.length >= 4 ? T.inferLines(nonEmpty.slice(0, MAX_INFER), style) : null;
    if (inf) return RD.table(inf, raw, nonEmpty.length, chars, notes.concat(['Tabel dikenali dari baris teks tanpa judul kolom: "Nilai 1, Nilai 2, …" mengikuti urutan angka pada tiap baris.']), { inferred: true });
    return RD.textDoc(nonEmpty, notes);
  };

  /* dokumen teks biasa (bukan tabel): halaman buatan berisi maksimal 60 baris */
  RD.textDoc = function (lineTexts, notes) {
    var pages = [], ls, i, n = Math.min(lineTexts.length, MAX_TXT_LINES);
    if (lineTexts.length > n) notes.push('Hanya ' + FX.num(n) + ' baris teks pertama yang dianalisis.');
    for (i = 0; i < n; i += PAGE_LINES) {
      ls = lineTexts.slice(i, i + PAGE_LINES).map(function (t) { return { text: t, conf: 100, bbox: null }; });
      pages.push({
        n: pages.length + 1, w: 595, h: 842, source: 'teks', conf: 100, words: [], lines: ls,
        chars: ls.reduce(function (s, x) { return s + x.text.replace(/\s/g, '').length; }, 0)
      });
    }
    return RD.doc(pages, notes, {});
  };

  /* ---------- Excel ---------- */
  RD.xlsx = async function (buf) {
    var sheet = await T.parseXlsx(buf), notes = [];
    var tb = T.buildTable(sheet.grid, { sheet: sheet.name, encoding: 'xlsx' });
    if (!tb) throw new Error('Lembar "' + sheet.name + '" pada berkas Excel ini tidak memiliki baris data.');
    var raw = sheet.grid.slice(0, MAX_RAW).map(function (r) {
      return (r.cells || []).map(function (c) { return String(c == null ? '' : c).split('|')[0]; }).join(' ; ').slice(0, RAW_LEN);
    });
    var chars = sheet.grid.reduce(function (s, r) { return s + (r.cells || []).join('').length; }, 0);
    return RD.table(tb, raw, sheet.grid.length, chars, notes);
  };

  /* ---------- Word ---------- */
  // paragraf → halaman berisi maksimal 60 baris; setiap tabel diletakkan mulai dari halaman baru
  // agar baris total dan rinciannya berada pada halaman yang sama saat diperiksa
  RD.pagesFromBlocks = function (blocks) {
    var pages = [], cur = null, used = 0;
    function start() { cur = { n: pages.length + 1, w: 595, h: 842, source: 'teks', chars: 0, lines: [], words: [], conf: 100 }; pages.push(cur); used = 0; }
    function add(text) {
      if (!cur || used > PAGE_CHARS || cur.lines.length >= PAGE_LINES) start();
      cur.lines.push({ text: text, conf: 100, bbox: null });
      used += text.length;
      cur.chars += text.replace(/\s/g, '').length;
    }
    blocks.forEach(function (b) {
      if (b.type === 'p') { if (b.text) add(b.text); return; }
      var inTable = false;
      (b.rows || []).forEach(function (r) {
        var t = r.map(function (c) { return String(c == null ? '' : c).replace(/\s+/g, ' ').trim(); }).filter(Boolean).join(' · ');
        if (!t) return;
        if (!inTable) { if (cur && cur.lines.length) start(); inTable = true; }
        if (cur && cur.lines.length >= 400) start();
        add(t);
      });
    });
    return pages;
  };
  RD.docx = async function (buf, opts, onProg) {
    var blocks = await T.parseDocx(buf);
    if (!blocks.length) throw new Error('Tidak ada isi teks yang terbaca dari dokumen Word ini.');
    var pages = RD.pagesFromBlocks(blocks), notes = [];
    onProg(0.3, 'memeriksa gambar di Word');
    var imgs = { pages: [], total: 0 };
    if (opts.ocr) {
      imgs = await E.docxImages(buf, { deep: opts.deep, onLog: ocrLog(onProg, function () { return { base: 0.3, span: 0.65, label: 'gambar di Word' }; }) }, MAX_DOCX_IMG);
      if (imgs.total > imgs.pages.length) notes.push((imgs.total - imgs.pages.length) + ' gambar di Word tidak ikut dibaca OCR (dibatasi ' + MAX_DOCX_IMG + ' gambar dengan teks per dokumen).');
    } else {
      var media = (await T.zipRead(buf)).names.filter(function (nm) { return /^word\/media\//.test(nm); }).length;
      if (media) notes.push(media + ' gambar di Word tidak dibaca OCR — aktifkan "OCR gambar & halaman tanpa teks" agar ikut diperiksa.');
    }
    imgs.pages.forEach(function (p) { pages.push(p); });
    return RD.doc(pages, notes, {});
  };

  /* ---------- PDF ---------- */
  RD.pdf = async function (buf, opts, onProg) {
    var total = 0, ocrAt = 0, notes = [];
    var r = await E.pdfPages(buf, {
      ocr: opts.ocr, deep: opts.deep, aborted: opts.aborted,
      onEvent: function (e) {
        total = e.total || total;
        if (e.stage === 'page') onProg(Math.min(0.95, e.page / Math.max(1, total)), 'PDF · halaman ' + e.page + ' / ' + total);
        else if (e.stage === 'ocr') ocrAt = e.page;
      },
      onLog: ocrLog(onProg, function () { return { base: 0.05 + 0.9 * (ocrAt - 1) / Math.max(1, total), span: 0.9 / Math.max(1, total), label: 'halaman ' + ocrAt }; })
    });
    if (r.ocrLimit) notes.push('OCR hanya dijalankan pada ' + FX.num(r.ocrLimit) + ' halaman pertama; halaman tanpa lapisan teks setelah itu tidak terbaca.');
    if (r.viewLimit) notes.push('Gambar halaman hanya tersedia untuk ' + FX.num(r.viewLimit) + ' halaman pertama; teks halaman lain tetap dianalisis.');
    if (!r.pages.some(function (p) { return p.chars; })) {
      throw new Error(opts.ocr ? 'Tidak ada teks yang terbaca dari PDF ini (halaman kosong atau hasil scan terlalu buram).' : 'PDF ini tidak memiliki lapisan teks. Aktifkan "OCR gambar & halaman tanpa teks" lalu coba lagi.');
    }
    return RD.doc(r.pages, notes, { viewLimit: r.viewLimit });
  };

  /* ---------- gambar / foto ---------- */
  RD.image = async function (file, opts, onProg) {
    var pages = await E.imageFile(file, { deep: opts.deep, onLog: ocrLog(onProg, function () { return { base: 0.08, span: 0.87, label: 'gambar' }; }) });
    if (!pages[0].chars) throw new Error('Tidak ada tulisan yang terbaca dari gambar ini (terlalu buram, terlalu kecil, atau memang tanpa teks).');
    return RD.doc(pages, [], {});
  };
  FX.RD = RD;
})(window.FX);
