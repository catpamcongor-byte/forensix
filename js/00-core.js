/* Core: ruang nama, util, format angka Indonesia, toast */
window.FX = window.FX || {};
(function (FX) {
  'use strict';

  FX.VERSION = '3.0';
  FX.VENDOR_VERSION = 'tesseract.js 5.1.1 · tesseract.js-core 5.1.0 · pdf.js 3.11.174';
  FX.MAX_FILE = 20 * 1024 * 1024; // 20 MB
  FX.MAX_ROWS_SCORE = 200000;     // batas baris yang dinilai model AI
  // 1 = mode satu berkas HTML / dibuka dari disk (pustaka OCR & PDF diambil dari CDN); 0 = folder situs dengan vendor/ lokal
  FX.SINGLE = document.documentElement.getAttribute('data-single') !== '0' || location.protocol === 'file:';

  FX.$ = function (sel, root) { return (root || document).querySelector(sel); };
  FX.$$ = function (sel, root) { return Array.from((root || document).querySelectorAll(sel)); };
  FX.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var nfCache = {};
  function nf(d) {
    if (!nfCache[d]) nfCache[d] = new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
    return nfCache[d];
  }
  FX.num = function (v, d) {
    if (v == null || !isFinite(v)) return '–';
    return nf(d || 0).format(v);
  };
  FX.pct = function (v, d) { return isFinite(v) ? FX.num(100 * v, d == null ? 1 : d) + '%' : '–'; };
  FX.rupiah = function (v) { return isFinite(v) ? 'Rp ' + FX.num(Math.round(v)) : '–'; };
  FX.rupiahShort = function (v) {
    if (!isFinite(v)) return '–';
    var a = Math.abs(v);
    if (a >= 1e9) return 'Rp ' + FX.num(v / 1e9, 2) + ' M';
    if (a >= 1e6) return 'Rp ' + FX.num(v / 1e6, 2) + ' jt';
    if (a >= 1e3) return 'Rp ' + FX.num(v / 1e3, 1) + ' rb';
    return 'Rp ' + FX.num(v);
  };
  FX.bytes = function (b) {
    if (b >= 1048576) return FX.num(b / 1048576, 1) + ' MB';
    if (b >= 1024) return FX.num(b / 1024, 1) + ' KB';
    return (b | 0) + ' B';
  };
  FX.secs = function (ms) { return (Math.max(0, ms) / 1000).toFixed(1).replace('.', ',') + ' s'; };
  FX.mins = function (s) {
    if (s < 60) return Math.round(s) + ' s';
    if (s < 3600) return Math.floor(s / 60) + ' m ' + Math.round(s % 60) + ' s';
    return Math.floor(s / 3600) + ' j ' + Math.floor((s % 3600) / 60) + ' m';
  };
  FX.date = function (ts) {
    try { return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts)); }
    catch (e) { return String(ts); }
  };
  FX.x = function (v, d) { return isFinite(v) ? Number(v).toFixed(d == null ? 2 : d) : '–'; };
  FX.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  FX.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  FX.tick = function () {
    return new Promise(function (r) {
      if (window.requestIdleCallback) requestIdleCallback(r, { timeout: 50 }); else setTimeout(r, 0);
    });
  };

  /* RNG deterministik: hasil analisis dapat direproduksi */
  FX.hash32 = function (str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  };
  FX.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  FX.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };
  FX.hex4 = function (str) { return FX.hash32(str).toString(16).toUpperCase().padStart(4, '0').slice(-4); };

  /* Toast */
  var toasts;
  FX.toast = function (msg, type, ms) {
    if (!toasts) toasts = document.getElementById('toasts');
    if (!toasts) { console[type === 'err' ? 'error' : 'log'](msg); return; }
    var t = document.createElement('div');
    t.className = 'toast toast-' + (type || 'info');
    t.innerHTML = '<i></i><span>' + FX.esc(msg) + '</span>';
    toasts.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 260); }, ms || 4200);
  };

  FX.download = function (blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  };
  FX.copyText = function (text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? resolve() : reject(new Error('salin gagal')); }
      catch (e) { reject(e); }
      ta.remove();
    });
  };
  FX.csvCell = function (v) {
    var s = v == null ? '' : String(v);
    return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  FX.reducedMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
})(window.FX);
