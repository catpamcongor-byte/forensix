/* Mesin: pemuat pustaka vendor-first (fallback CDN), OCR Tesseract.js dua tahap,
   pdf.js (lapisan teks + OCR halaman pindai), gambar dari DOCX. */
(function (FX) {
  'use strict';
  var E = {}, T = FX.T;
  var V = {
    tess: 'vendor/tessjs/tesseract.min.js', worker: 'vendor/tessjs/worker.min.js',
    core: 'vendor/tesscore/tesseract-core-simd-lstm.wasm.js', lang: 'vendor/tesslang/',
    pdf: 'vendor/pdfjs/pdf.min.js', pdfWorker: 'vendor/pdfjs/pdf.worker.min.js',
    cdnTess: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
    cdnWorker: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
    cdnCore: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0/tesseract-core-simd-lstm.wasm.js',
    cdnLang: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/',
    cdnPdf: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
    cdnPdfWorker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'
  };
  E.V = V;
  E.MAX_OCR_PAGES = 30;     // halaman PDF yang di-OCR per berkas
  E.MAX_VIEW_PAGES = 30;   // halaman PDF yang digambar untuk tampilan
  E.VIEW_WIDTH = 900;       // lebar thumbnail halaman (px)

  /* ---------- pemuat skrip: vendor lokal dahulu, lalu CDN ---------- */
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { res(src); };
      s.onerror = function () { s.remove(); rej(new Error('tidak dapat dimuat')); };
      document.head.appendChild(s);
    });
  }
  async function loadLib(cands, globalName) {
    var lastErr = null;
    for (var i = 0; i < cands.length; i++) {
      if (!cands[i]) continue;
      try {
        var url = await loadScript(cands[i]);
        if (window[globalName]) return { url: url, local: i === 0 && !FX.SINGLE };
        lastErr = new Error('pustaka kosong');
      } catch (e) { lastErr = e; }
    }
    throw new Error('Pustaka ' + globalName + ' tidak tersedia' + (lastErr ? ' (' + lastErr.message + ')' : ''));
  }

  /* ---------- Tesseract.js ---------- */
  var tess = { worker: null, loading: null, source: '', error: '' };
  E.tessState = function () { return { loaded: !!tess.worker, loading: !!tess.loading, source: tess.source, error: tess.error }; };
  E.getTess = function (onLog) {
    if (tess.worker) return Promise.resolve(tess.worker);
    if (tess.loading) return tess.loading;
    tess.loading = (async function () {
      var lib = await loadLib(FX.SINGLE ? [null, V.cdnTess] : [V.tess, V.cdnTess], 'Tesseract');
      var TV = window.Tesseract, local = lib.local;
      // path absolut agar tetap benar saat aplikasi dilayani dari sub-folder
      var abs = function (p) { return new URL(p, document.baseURI).href; };
      var opts = {
        workerPath: local ? abs(V.worker) : V.cdnWorker,
        corePath: local ? abs(V.core) : V.cdnCore,
        langPath: local ? abs(V.lang) : V.cdnLang,
        logger: function (m) { if (onLog && m && m.progress != null) onLog(m); },
        errorHandler: function (e) { console.error('[OCR]', e && e.message ? e.message : e); }
      };
      var w = await TV.createWorker(['eng'], TV.OEM.LSTM_ONLY, opts);
      tess.worker = w; tess.source = local ? 'lokal' : 'CDN'; tess.error = '';
      return w;
    })().catch(function (e) {
      tess.loading = null; tess.error = e.message; throw e;
    });
    return tess.loading;
  };
  E.releaseTess = function () {
    if (tess.worker) { try { tess.worker.terminate(); } catch (e) { /* abaikan */ } }
    tess.worker = null; tess.loading = null;
  };

  function box(b, s) {
    if (!b) return null;
    if (b.x0 != null) return { x0: b.x0 * s, y0: b.y0 * s, x1: b.x1 * s, y1: b.y1 * s };
    if (b.length >= 4) return { x0: b[0] * s, y0: b[1] * s, x1: b[2] * s, y1: b[3] * s };
    if (b.x != null) return { x0: b.x * s, y0: b.y * s, x1: (b.x + b.w) * s, y1: (b.y + b.h) * s };
    return null;
  }
  /* OCR sering menukar huruf mirip digit: 1.5OO.OOO -> 1.500.000 (ditandai sebagai hasil koreksi) */
  var RE_FIXABLE = /^[\dOoIlSB|.,()\s]+$/;
  function fixWord(w) {
    var t = w.text;
    if (!t || !RE_FIXABLE.test(t) || !/\d/.test(t)) return null;
    var f = t.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
    if (f === t) return null;
    var n = T.findNumbers(f, 'id')[0];
    return n ? { v: n.v, kind: n.kind, fixed: f } : null;
  }
  function pack(data, scale) {
    var s = 1 / scale, lines = [], words = [], confSum = 0, i, w, fx;
    (data.lines || []).forEach(function (l) {
      var text = (l.text || '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      lines.push({ text: text, conf: l.confidence, bbox: box(l.bbox, s) });
      confSum += l.confidence || 0;
    });
    (data.words || []).forEach(function (wd) {
      var text = (wd.text || '').trim();
      if (!text) return;
      var n = T.findNumbers(text, 'id')[0];
      w = { text: text, conf: wd.confidence, bbox: box(wd.bbox, s), v: n ? n.v : null, kind: n ? n.kind : null, fixed: null };
      if (!n) { fx = fixWord(wd); if (fx) { w.v = fx.v; w.kind = fx.kind; w.fixed = fx.fixed; } }
      words.push(w);
    });
    return {
      text: data.text || '', lines: lines, words: words, chars: (data.text || '').replace(/\s/g, '').length,
      conf: lines.length ? confSum / lines.length : 0
    };
  }
  async function recognize(canvas, psm, onLog) {
    var w = await E.getTess(onLog);
    w.logger = function (m) { if (onLog && m && m.status === 'recognizing text' && m.progress != null) onLog(m); };
    await w.setParameters({ tessedit_pageseg_mode: psm || '3' }); // 3 = AUTO, 6 = blok tunggal
    var r = await w.recognize(canvas);
    return r.data;
  }
  /* OCR satu kanvas; bila keyakinan rendah dan deep aktif: pass kedua (biner + blok tunggal) */
  E.ocrCanvas = async function (canvas, opts) {
    opts = opts || {};
    var best = pack(await recognize(canvas, null, opts.onLog), canvas._scale || 1);
    best.psm = 'AUTO';
    if (opts.deep && best.conf < 84) {
      try {
        var c2 = E.binarize(canvas);
        var r2 = pack(await recognize(c2, '6', opts.onLog), canvas._scale || 1);
        r2.psm = 'BLOK';
        if (r2.conf > best.conf && r2.chars >= best.chars * 0.8) best = r2;
      } catch (e) { console.warn('[OCR] pass kedua gagal:', e && e.message); }
    }
    return best;
  };

  /* ---------- praproses gambar ---------- */
  E.bitmap = async function (src) {
    try {
      return await createImageBitmap(src, src && src.type ? { imageOrientation: 'from-image' } : undefined);
    } catch (e) {
      return new Promise(function (res, rej) {
        var url = URL.createObjectURL(src), img = new Image();
        img.onload = function () { URL.revokeObjectURL(url); res(img); };
        img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('Gambar tidak dapat dibaca (format tidak didukung atau rusak)')); };
        img.src = url;
      });
    }
  };
  function lum(data, i) { return (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000; }
  function stretch(ctx, w, h) {
    var img = ctx.getImageData(0, 0, w, h), d = img.data, hist = new Float64Array(256), i, n = w * h, sum = 0, lo = 0, hi = 255, k;
    for (i = 0; i < d.length; i += 4) hist[Math.round(lum(d, i)) | 0]++;
    for (i = 0; i < 256; i++) { sum += hist[i]; if (sum >= n * 0.02) { lo = i; break; } }
    sum = 0;
    for (i = 255; i >= 0; i--) { sum += hist[i]; if (sum >= n * 0.02) { hi = i; break; } }
    if (hi - lo > 215) return;   // kontras sudah penuh
    var map = new Uint8ClampedArray(256);
    for (k = 0; k < 256; k++) map[k] = hi > lo ? Math.max(0, Math.min(255, Math.round((k - lo) * 255 / (hi - lo)))) : k;
    for (i = 0; i < d.length; i += 4) {
      var v = map[Math.round(lum(d, i)) | 0];
      d[i] = v; d[i + 1] = v; d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
  }
  function otsu(hist, total) {
    var sum = 0, i, sumB = 0, wB = 0, best = 0, thr = 127;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      var wF = total - wB; if (!wF) break;
      sumB += i * hist[i];
      var mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = i; }
    }
    return thr;
  }
  /* skala otomatis: sisi terpanjang 700–2200 px, lalu grayscale + peregangan kontras */
  E.preprocess = function (bmp, target) {
    var w = bmp.width || bmp.videoWidth, h = bmp.height || bmp.videoHeight, long = Math.max(w, h);
    var scale = target ? target / Math.min(w, h) : (long > 2200 ? 2200 / long : (long < 700 ? 700 / long : 1));
    var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
    var c = document.createElement('canvas'); c.width = cw; c.height = ch;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, cw, ch);
    try { stretch(ctx, cw, ch); } catch (e) { /* canvas terlalu besar / tidak aman: pakai apa adanya */ }
    return c;
  };
  E.binarize = function (canvas) {
    var w = canvas.width, h = canvas.height, c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0);
    var img = ctx.getImageData(0, 0, w, h), d = img.data, hist = new Float64Array(256), i, lv;
    for (i = 0; i < d.length; i += 4) { lv = Math.round(lum(d, i)) | 0; hist[lv]++; }
    var thr = otsu(hist, w * h);
    for (i = 0; i < d.length; i += 4) { lv = lum(d, i) > thr ? 255 : 0; d[i] = lv; d[i + 1] = lv; d[i + 2] = lv; }
    ctx.putImageData(img, 0, 0);
    return c;
  };

  /* ---------- gambar / foto ---------- */
  E.imageFile = async function (file, opts) {
    opts = opts || {};
    var bmp = await E.bitmap(file);
    var canvas = E.preprocess(bmp);
    canvas._scale = 1;
    var page = { n: 1, w: canvas.width, h: canvas.height, source: 'ocr' };
    page.img = canvas.toDataURL('image/jpeg', 0.6);
    var r = await E.ocrCanvas(canvas, opts);
    page.lines = r.lines; page.words = r.words; page.conf = r.conf; page.chars = r.chars; page.text = r.text; page.psm = r.psm;
    if (bmp.close) { try { bmp.close(); } catch (e) { /* abaikan */ } }
    return [page];
  };

  /* ---------- pdf.js ---------- */
  var pdfjs = { lib: null, loading: null, source: '' };
  E.pdfState = function () { return { loaded: !!pdfjs.lib, source: pdfjs.source }; };
  E.getPdf = function () {
    if (pdfjs.lib) return Promise.resolve(pdfjs.lib);
    if (pdfjs.loading) return pdfjs.loading;
    pdfjs.loading = loadLib(FX.SINGLE ? [null, V.cdnPdf] : [V.pdf, V.cdnPdf], 'pdfjsLib').then(function (lib) {
      var L = window.pdfjsLib;
      L.GlobalWorkerOptions.workerSrc = lib.local ? V.pdfWorker : V.cdnPdfWorker;
      pdfjs.lib = L; pdfjs.source = lib.local ? 'lokal' : 'CDN';
      return L;
    }).catch(function (e) { pdfjs.loading = null; throw e; });
    return pdfjs.loading;
  };
  function pdfLines(tc, vpHeight) {
    var lines = [], cur = null;
    (tc.items || []).forEach(function (it) {
      if (!it.str) return;
      var x = it.transform[4], y = it.transform[5], h = Math.abs(it.transform[3]) || it.height || 10;
      var wpx = (it.width > 0 && it.width < 5000) ? it.width : it.str.length * h * 0.55;
      if (!cur || Math.abs(y - cur.y) > Math.max(3, h * 0.6)) {
        cur = { y: y, h: h, parts: [], x0: x, x1: x + wpx }; lines.push(cur);
      }
      var prev = cur.parts[cur.parts.length - 1], text = it.str;
      if (prev && !/\s$/.test(prev.s) && !/^\s/.test(text) && !/^[,.;:!?%)\]'’]/.test(text) && (x - (prev.x + prev.w)) > prev.h * 0.22) cur.parts.push({ s: ' ' });
      cur.parts.push({ s: text, x: x, w: wpx });
      cur.x0 = Math.min(cur.x0, x); cur.x1 = Math.max(cur.x1, x + wpx); cur.h = Math.max(cur.h, h);
    });
    return lines.map(function (ln) {
      var text = ln.parts.map(function (p) { return p.s; }).join('').replace(/\s+/g, ' ').trim();
      return { text: text, conf: 100, bbox: { x0: ln.x0, y0: vpHeight - ln.y - ln.h * 0.85, x1: ln.x1, y1: vpHeight - ln.y + ln.h * 0.3 } };
    }).filter(function (l) { return l.text; });
  }
  function wordsFromLine(line) {
    var out = [], m, re = /\S+/g, text = line.text, start = line.bbox ? line.bbox.x0 : 0, span = line.bbox ? (line.bbox.x1 - line.bbox.x0) || 1 : 1, total = text.length || 1;
    while ((m = re.exec(text)) !== null) {
      var tok = m[0], n = T.findNumbers(tok, 'id')[0], fx = n ? null : fixWord({ text: tok }), v = n ? n.v : (fx ? fx.v : null);
      var x0 = start + span * m.index / total;
      out.push({ text: tok, conf: 100, bbox: { x0: x0, y0: line.bbox.y0, x1: x0 + span * tok.length / total, y1: line.bbox.y1 }, v: v, kind: n ? n.kind : (fx ? fx.kind : null), fixed: fx ? fx.fixed : null });
    }
    return out;
  }
  function thumb(canvas, width) {
    var w = canvas.width, h = canvas.height, c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width)); c.height = Math.max(1, Math.round(h * width / w));
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.62);
  }
  async function renderPage(page, scale) {
    var vp = page.getViewport({ scale: scale }), c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return c;
  }
  /* halaman PDF: lapisan teks bila tersedia, kalau tidak → OCR. bbox dalam poin PDF (y dari atas). */
  E.pdfPages = async function (buf, opts) {
    opts = opts || {};
    var lib = await E.getPdf(), doc;
    try { doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true }).promise; }
    catch (e) {
      var name = e && e.name;
      throw new Error(name === 'PasswordException' ? 'PDF ini dilindungi kata sandi — buka kuncinya dahulu sebelum dianalisis.' : 'PDF tidak dapat dibuka (berkas rusak atau bukan PDF).');
    }
    var n = doc.numPages, pages = [], ocrPages = Math.min(n, opts.ocr ? E.MAX_OCR_PAGES : 0), viewMax = Math.min(n, E.MAX_VIEW_PAGES), i, page, vp, lines, chars, pageObj;
    for (i = 1; i <= n; i++) {
      if (opts.aborted && opts.aborted()) break;
      page = await doc.getPage(i); vp = page.getViewport({ scale: 1 });
      var tc = null;
      try { tc = await page.getTextContent(); } catch (e) { tc = { items: [] }; }
      lines = pdfLines(tc, vp.height);
      chars = lines.reduce(function (s, l) { return s + l.text.replace(/\s/g, '').length; }, 0);
      // halaman dengan lapisan teks minim (< 30 karakter) dianggap pindai → OCR; hasil OCR dipakai bila lebih banyak teksnya
      var needOcr = !!(opts.ocr && i <= ocrPages && chars < 30);
      pageObj = { n: i, w: vp.width, h: vp.height, source: chars ? 'teks' : 'kosong', chars: chars, lines: [], words: [], conf: chars ? 100 : 0 };
      if (chars) {
        pageObj.lines = lines;
        pageObj.words = lines.reduce(function (a, l) { return a.concat(wordsFromLine(l)); }, []);
      }
      if (needOcr) {
        if (opts.onEvent) opts.onEvent({ stage: 'ocr', page: i, pages: ocrPages, total: n });
        var big = await renderPage(page, opts.deep ? 3 : 2.2);
        big._scale = opts.deep ? 3 : 2.2;
        var r = await E.ocrCanvas(big, opts);
        if (r.chars > chars) {
          pageObj.lines = r.lines; pageObj.words = r.words; pageObj.chars = r.chars; pageObj.conf = r.conf; pageObj.text = r.text; pageObj.psm = r.psm;
        }
        pageObj.source = pageObj.chars ? 'ocr' : 'kosong';
        if (i <= viewMax) { pageObj.img = thumb(big, Math.min(E.VIEW_WIDTH, big.width)); pageObj.w = big.width / big._scale; pageObj.h = big.height / big._scale; }
      } else if (i <= viewMax) {
        if (opts.onEvent) opts.onEvent({ stage: 'render', page: i, pages: viewMax, total: n });
        var small = await renderPage(page, Math.min(1.6, E.VIEW_WIDTH / vp.width));
        pageObj.img = thumb(small, small.width);
      }
      pages.push(pageObj);
      if (opts.onEvent) opts.onEvent({ stage: 'page', page: i, total: n });
      try { page.cleanup(); } catch (e) { /* abaikan */ }
    }
    try { doc.destroy(); } catch (e) { /* abaikan */ }
    // ocrLimit > 0 = ada halaman tanpa lapisan teks di luar batas OCR (hanya halaman 1..batas yang di-OCR)
    var missed = pages.some(function (p) { return p.n > ocrPages && p.source === 'kosong'; });
    return { pages: pages, total: n, ocrLimit: missed ? ocrPages : 0, viewLimit: n > viewMax ? viewMax : 0 };
  };

  /* ---------- gambar tertanam di DOCX ---------- */
  E.docxImages = async function (buf, opts, max) {
    var zip = await T.zipRead(buf), out = [];
    var media = zip.names.filter(function (nm) { return /^word\/media\/[^/]+\.(png|jpe?g|webp|bmp|gif)$/i.test(nm); }).sort();
    for (var i = 0; i < media.length && out.length < max; i++) {
      var bytes = await zip.read(media[i]);
      if (!bytes || bytes.length > 12 * 1024 * 1024) continue;
      var ext = media[i].split('.').pop().toLowerCase(), mime = ext === 'png' ? 'image/png' : (ext === 'gif' ? 'image/gif' : 'image/jpeg');
      var pages = await E.imageFile(new Blob([bytes], { type: mime }), opts);
      if (pages[0].chars >= 4) { pages[0].name = media[i]; out.push(pages[0]); }
    }
    return { pages: out, total: media.length };
  };

  E.statusText = function () {
    // pustaka dimuat saat pertama kali dipakai: sebelum itu "siap" dengan sumbernya (lokal/CDN)
    var src = FX.SINGLE ? 'CDN' : 'lokal';
    var t = tess.worker ? (tess.source === 'lokal' ? 'OCR lokal' : 'OCR CDN') : (tess.error ? 'OCR gagal' : 'OCR siap (' + src + ')');
    var p = pdfjs.lib ? (pdfjs.source === 'lokal' ? 'PDF lokal' : 'PDF CDN') : (pdfjs.error ? 'PDF gagal' : 'PDF siap (' + src + ')');
    return t + ' · ' + p;
  };
  FX.E = E;
})(window.FX);
