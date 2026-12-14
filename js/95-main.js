/* Orkestrator aplikasi: antrean berkas, pipeline analisis nyata, riwayat audit, ekspor,
   dan koneksi gateway. */
(function (FX) {
  'use strict';
  var M = { queue: [], busy: false, current: null, gw: null, selected: null };
  var $ = FX.$;
  var RD = FX.RD, E = FX.E, F = FX.F, S = FX.S, R = FX.R, UI = FX.UI, U = FX.UI2;
  var OPT_KEY = 'forensix.opts', MAX_QUEUE = 30;

  /* ---------- pengaturan ---------- */
  M.opts = function () {
    return { ocr: $('#optOcrPdf').checked, deep: $('#optOcrDeep').checked, sens: $('#optSens').value, trail: $('#optTrail').checked };
  };
  function loadOpts() {
    var o = {};
    try { o = JSON.parse(localStorage.getItem(OPT_KEY) || '{}') || {}; } catch (e) { o = {}; }
    $('#optOcrPdf').checked = o.ocr !== false;
    $('#optOcrDeep').checked = o.deep !== false;
    $('#optTrail').checked = o.trail === true;
    if (o.sens === 'low' || o.sens === 'high') $('#optSens').value = o.sens;
  }
  function saveOpts() { try { localStorage.setItem(OPT_KEY, JSON.stringify(M.opts())); } catch (e) { /* penyimpanan tidak tersedia */ } }

  /* ---------- inisialisasi ---------- */
  M.engine = function () {
    var t = E.statusText();
    $('#engStatus').textContent = 'MESIN: ' + t;
    $('#footEngine').textContent = 'Status mesin: ' + t;
  };
  M.init = function () {
    UI.initMethods(); UI.initReveal(); UI.initTilt(); UI.initScenes(); UI.initTabs(); U.init();
    $('#ver').textContent = 'v' + FX.VERSION;
    $('#ver2').textContent = 'v' + FX.VERSION;
    loadOpts();
    ['optOcrPdf', 'optOcrDeep', 'optSens', 'optTrail'].forEach(function (id) { $('#' + id).addEventListener('change', saveOpts); });
    M.engine();
    setInterval(M.engine, 1500);
    UI.heroStats(); U.dbStatus();
    U.status('IDLE', 4, 'siap · menunggu berkas');
    U.timer(0);
    U.queue([]);
    S.init().then(function () { U.dbStatus(); M.history(); UI.heroStats(); });
    UI.gateway().then(function (j) {
      M.gw = j;
      var cb = $('#optTrail');
      cb.disabled = !j;
      if (!j) cb.checked = false;
    });
    M.bind();
    var rt = 0;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { U.redraw(); }, 150); });
  };
  M.bind = function () {
    var dz = $('#dropzone'), input = $('#fileInput');
    function over(on) { dz.classList.toggle('over', !!on); }
    dz.addEventListener('click', function (e) { if (e.target instanceof Element && e.target.closest('input')) return; input.click(); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); over(true); }); });
    ['dragleave', 'dragend'].forEach(function (ev) { dz.addEventListener(ev, function () { over(false); }); });
    dz.addEventListener('drop', function (e) { e.preventDefault(); over(false); M.addFiles(e.dataTransfer.files); });
    // berkas yang dijatuhkan di luar zona jangan dibuka browser sebagai halaman
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) { e.preventDefault(); });
    input.addEventListener('change', function () { M.addFiles(input.files); input.value = ''; });
    $('#btnClear').addEventListener('click', function () { M.queue = M.queue.filter(function (q) { return q.status !== 'done' && q.status !== 'err'; }); U.queue(M.queue); });
    $('#btnPdf').addEventListener('click', function () { if (M.current) M.pdf(M.current.res, M.current.ds, M.current.meta, true); });
    $('#btnTxt').addEventListener('click', function () {
      if (!M.current) return;
      FX.download(new Blob([R.toText(M.current.res, M.current.ds, M.current.meta)], { type: 'text/plain;charset=utf-8' }), M.base() + '.txt');
    });
    $('#btnNums').addEventListener('click', function () {
      if (!M.current) return;
      if (!M.current.res.numbers) { FX.toast('Daftar angka tidak disimpan di riwayat — buka berkasnya lagi untuk mengekspor semua angka.', 'warn', 5000); return; }
      FX.download(new Blob([R.numbersCsv(M.current.res, M.current.ds)], { type: 'text/csv;charset=utf-8' }), M.base() + '_angka.csv');
    });
    $('#btnCopy').addEventListener('click', function () {
      if (!M.current) return;
      FX.copyText(R.summary(M.current.res, M.current.meta)).then(function () { FX.toast('Ringkasan tersalin ke papan klip.', 'ok'); }, function () { FX.toast('Peramban menolak menyalin — unduh berkas teks saja.', 'err'); });
    });
    $('#histSearch').addEventListener('input', M.history);
    $('#histBody').addEventListener('click', function (e) {
      var b = e.target instanceof Element ? e.target.closest('button[data-act]') : null;
      if (b) M.histAction(b.getAttribute('data-act'), b.closest('tr[data-code]').getAttribute('data-code'));
    });
    $('#btnHistCsv').addEventListener('click', M.historyCsv);
    $('#btnHistClear').addEventListener('click', async function () {
      if (!S.stats().audits) { FX.toast('Riwayat sudah kosong.', 'info'); return; }
      if (!window.confirm('Kosongkan seluruh riwayat audit di perangkat ini? Tindakan ini tidak dapat dibatalkan.')) return;
      await S.clear();
      M.selected = null;
      U.dbStatus(); M.history(); UI.heroStats();
      FX.toast('Riwayat audit dikosongkan.', 'ok');
    });
  };

  /* ---------- antrean berkas ---------- */
  M.addFiles = function (files) {
    var added = 0;
    M.queue = M.queue.filter(function (q) { return q.status === 'run' || q.status === 'wait'; });
    Array.from(files || []).forEach(function (f) {
      if (!f || !f.name) return;
      var cls = RD.classify(f);
      if (f.size > FX.MAX_FILE) { FX.toast(f.name + ' lebih besar dari 20 MB (' + FX.bytes(f.size) + ') dan dilewati.', 'err', 6500); return; }
      if (!cls) { FX.toast(f.name + ': jenis berkas tidak didukung. Gunakan CSV/TXT, Excel (.xlsx), Word (.docx), PDF, JPG, PNG, atau WEBP.', 'err', 7000); return; }
      if (M.queue.length >= MAX_QUEUE) { FX.toast('Antrean penuh (maksimal ' + MAX_QUEUE + ' berkas).', 'warn'); return; }
      M.queue.push({ id: FX.uid(), file: f, cls: cls, status: 'wait', note: 'menunggu' });
      added++;
    });
    U.queue(M.queue);
    if (added) FX.toast(added + ' berkas masuk antrean.', 'info', 2000);
    M.pump();
  };
  M.pump = async function () {
    if (M.busy) return;
    M.busy = true;
    var item, t0;
    while ((item = M.queue.filter(function (q) { return q.status === 'wait'; })[0])) {
      t0 = performance.now();
      var timer = setInterval(function () { U.timer(performance.now() - t0); }, 100);
      item.status = 'run'; item.note = 'membaca berkas';
      U.queue(M.queue); U.scanning(true);
      U.status('ANALISIS', 0.02, item.file.name);
      try {
        await M.analyze(item, function (p, log) { U.status('ANALISIS', FX.clamp(p, 0, 0.97), log || item.file.name); });
        item.status = 'done'; item.note = 'selesai';
        U.status('SELESAI', 1, item.file.name + ' selesai');
      } catch (e) {
        item.status = 'err'; item.note = String(e && e.message ? e.message : 'gagal').slice(0, 90);
        FX.toast(item.file.name + ': ' + item.note, 'err', 7500);
      }
      clearInterval(timer);
      U.scanning(false); U.queue(M.queue);
      // jeda kecil agar antrean dan status sempat tergambar sebelum berkas berikutnya
      await FX.sleep(60);
    }
    M.busy = false;
    U.status('IDLE', 4, 'siap · menunggu berkas');
    setTimeout(function () { if (!M.busy) U.timer(0); }, 5000);
  };

  /* ---------- pipeline analisis satu berkas ---------- */
  M.analyze = async function (item, prog) {
    var file = item.file, opts = M.opts(), t0 = performance.now(), halted = false;
    prog(0.03, 'membaca ' + file.name);
    var ds = await RD.read(file, item.cls, { ocr: opts.ocr, deep: opts.deep, aborted: function () { return halted; } }, prog);
    prog(0.96, 'menghitung Benford, relasi akun & model AI');
    await FX.sleep(40); // beri kesempatan bilah status tergambar sebelum perhitungan berat
    var res = await F.analyze(ds, { sensitivity: opts.sens });
    if (ds.kind === 'doc' && ds.numbersAll) { res.numbersTotal = ds.numbersAll.length; res.numbers = ds.numbersAll.slice(0, 50000); }
    var ms = performance.now() - t0, code = M.code(), doc = ds.kind === 'doc', st = ds.stats;
    var meta = {
      code: code, file: file.name, files: [{ name: file.name, size: file.size }], typeLabel: item.cls.label,
      size: file.size, time: ms, rows: doc ? st.lines : st.rows, unit: doc ? 'baris teks' : 'baris', kind: ds.kind, sens: opts.sens,
      ocr: doc ? st.ocrPages : 0, viewLimit: doc ? ds.viewLimit : 0, chars: st.chars, cols: doc ? 0 : st.cols, pages: doc ? st.pages : 0,
      date: Date.now(), dateTxt: FX.date(Date.now())
    };
    if (item.cls.k === 'xlsx' && ds.meta && ds.meta.sheet) meta.typeLabel += ' · ' + ds.meta.sheet;
    var entry = {
      code: code, file: file.name, name: file.name, date: meta.date, rows: meta.rows,
      outliers: res.forest ? res.forest.outliers.length : 0, findings: res.counts.total, score: res.score,
      time: Math.round(ms), result: S.compact(res), meta: meta
    };
    M.show(res, ds, meta);
    prog(1, 'menyimpan jejak audit');
    await S.add(entry);
    U.dbStatus(); M.history(); UI.heroStats();
    M.trail(entry);
  };
  M.code = function () { return FX.hex4(FX.uid()) + '-' + FX.hex4(FX.uid()); };
  M.show = function (res, ds, meta) {
    M.current = { res: res, ds: ds, meta: meta };
    M.selected = meta.code;
    UI.render(res, ds, meta);
  };
  /* jejak audit → gateway: metadata saja (kode audit, jenis berkas, jumlah baris, skor, jumlah temuan);
     nama berkas, isi berkas, dan angka di dalamnya tidak dikirim */
  M.trail = async function (entry) {
    if (!M.gw || !$('#optTrail').checked) return;
    try {
      await fetch('/api/audit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ code: entry.code, rows: entry.rows, outliers: entry.outliers, findings: entry.findings, score: entry.score, level: entry.result.levelLabel, time: entry.time, kind: entry.meta.kind })
      });
    } catch (e) { /* gateway tidak menerima jejak — hasil analisis tetap sah */ }
  };

  /* ---------- ekspor ---------- */
  M.base = function () {
    var c = M.current;
    return 'forensix_' + (c ? c.meta.code + '_' + c.meta.file.replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_').slice(0, 40) : 'laporan');
  };
  M.pdf = function (res, ds, meta, withChart) {
    var opts = {}, jpg;
    if (withChart && res.benford && UI.scenes.benford2) {
      try { jpg = R.jpeg(UI.scenes.benford2.snapshot(900, 506, -0.5, 0.42, 1.15), 0.85); } catch (e) { jpg = null; }
    }
    if (jpg) opts.jpg = jpg;
    FX.download(R.pdf(res, ds, meta, opts), 'forensix_' + meta.code + '_' + String(meta.file || 'laporan').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_').slice(0, 40) + '.pdf');
  };
  M.historyCsv = async function () {
    var list = await S.all();
    if (!list.length) { FX.toast('Belum ada riwayat untuk diekspor.', 'info'); return; }
    var out = ['kode;berkas;jenis;tanggal;baris;pencilan;temuan;skor;tingkat;waktu_ms;sensitivitas'];
    list.forEach(function (e) {
      out.push([e.code, e.file, e.meta ? e.meta.typeLabel : '', e.date ? FX.date(e.date) : '', e.rows, e.outliers, e.findings, e.score, e.result ? e.result.levelLabel : '', e.time, e.meta ? e.meta.sens : ''].map(FX.csvCell).join(';'));
    });
    FX.download(new Blob(['\ufeff' + out.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'forensix_riwayat.csv');
  };

  /* ---------- riwayat ---------- */
  M.history = async function () {
    var list = await S.all();
    list = list.map(function (e) { return e.code === M.selected ? Object.assign({}, e, { selected: true }) : e; });
    U.renderHistory(list, $('#histSearch').value);
  };
  M.histAction = async function (act, code) {
    if (!code) return;
    if (act === 'del') {
      await S.remove(code);
      if (M.selected === code) M.selected = null;
      U.dbStatus(); M.history(); UI.heroStats();
      return;
    }
    var entry = await S.get(code);
    if (!entry) return;
    if (act === 'pdf') { M.pdf(entry.result, null, entry.meta, false); return; }
    M.open(entry);
  };
  /* hasil dari riwayat: ringkasan lengkap, isi dokumen tidak disimpan */
  M.open = function (entry) {
    var meta = Object.assign({}, entry.meta, { fromHistory: true, files: [{ name: entry.file, size: entry.meta && entry.meta.size ? entry.meta.size : 0 }] });
    var ds = { kind: meta.kind || 'table', columns: [], rows: [], rawLines: [], rawTotal: 0, numbers: [], numbersAll: [], lines: [], pages: [], compact: true, style: 'id', stats: {} };
    M.show(entry.result, ds, meta);
    FX.toast('Hasil dibuka dari riwayat. Isi berkas tidak disimpan — unggah ulang untuk melihat baris bukti.', 'info', 5000);
  };

  M.READY = true;
  FX.M = M;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', M.init);
  else M.init();
})(window.FX);
