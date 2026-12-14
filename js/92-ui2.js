/* Antarmuka bagian 2: panel teks & angka (tampilan dokumen + kotak deteksi), panel data tabel,
   riwayat audit, bilah status, dan antrean berkas. */
(function (FX) {
  'use strict';
  var U = { page: 0, hist: '', hitGi: null, dw: { start: 0, count: 200 } };
  var $ = FX.$, esc = FX.esc;
  var ROLE = { id: 'nomor', date: 'tanggal', amount: 'nominal', pct: 'persen', text: 'teks' };
  var MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

  /* ---------- kepala hasil ---------- */
  U.meta = function (res, ds, meta) {
    $('#fileChips').innerHTML = (meta.files || []).map(function (f) {
      return '<span class="chip" style="white-space:normal;overflow-wrap:anywhere;max-width:100%">' + esc(f.name) + ' <b>' + FX.bytes(f.size) + '</b></span>';
    }).join('');
    $('#resFile').textContent = meta.file + (meta.fromHistory ? '  (dari riwayat)' : '');
    $('#resType').textContent = meta.typeLabel;
    $('#resCode').textContent = 'KODE ' + meta.code;
    $('#resTime').textContent = FX.secs(meta.time);
    $('#resRows').textContent = FX.num(meta.rows) + ' ' + (meta.unit || 'baris');
  };

  /* ---------- tanda pada satu baris teks ---------- */
  function marks(ln, text, style) {
    var nums = ln ? ln.nums : null;
    if (!nums) nums = FX.T.findNumbers(FX.T.maskDates(text), style).filter(function (n) { return n.kind !== 'pct' && n.kind !== 'year'; });
    var out = '', cur = 0;
    nums.forEach(function (n) {
      if (n.index < cur) return;
      out += esc(text.slice(cur, n.index));
      out += '<mark class="' + (n.fixed ? 'hit' : ((ln.conf != null && ln.conf < 60) || (n.conf != null && n.conf < 60) ? 'low' : '')) + '" title="' +
        (n.fixed ? 'koreksi OCR dari "' + esc(n.fixed) + '"' : 'nilai ' + FX.num(n.v) + (n.kind ? ' · ' + n.kind : '')) + '">' + esc(text.slice(n.index, n.index + n.len)) + '</mark>';
      cur = n.index + n.len;
    });
    return out + esc(text.slice(cur));
  }
  function lineHtml(text, gi, ln, style, extra) {
    var cls = 'tl' + (ln && ln.conf != null && ln.conf < 60 ? ' low' : '') + (extra ? ' ' + extra : '');
    return '<div class="' + cls + '" data-gi="' + gi + '"' + (extra ? ' id="fxHit"' : '') + '>' + (ln ? marks(ln, text, style) : '') + '</div>';
  }

  /* ---------- panel teks & angka ---------- */
  U.textPane = function (res, ds) {
    var pane = $('#pane-text'), st = ds.stats || {}, doc = ds.kind === 'doc', h;
    U.page = 0; U.hitGi = null;
    if (!doc) {
      var raw = ds.rawLines || [], n = raw.length, total = st.chars ? FX.num(st.chars) : '–';
      h = '<div class="ph"><h3>Teks sumber & angka</h3><p>Setiap angka yang terbaca ditandai. Tanggal dan nomor tidak dihitung sebagai nominal.</p></div>';
      h += '<div class="det-stats">' + chip('Baris', FX.num(ds.rows ? ds.rows.length : 0)) + chip('Karakter', total) + chip('Angka terdeteksi', FX.num(res.numbersTotal)) +
        chip('Gaya angka', ds.style === 'en' ? '1,234.56 (en)' : '1.234,56 (id)') + '</div>';
      if (!n) { pane.innerHTML = h + '<p class="empty">Teks sumber tidak tersedia (hasil dibuka dari riwayat — data mentah tidak disimpan).</p>'; return; }
      h += '<div class="textbox">' + raw.map(function (l, i) { return lineHtml(l, i, null, ds.style); }).join('') + '</div>';
      if (ds.rawTotal > n) h += '<p class="faint" style="font-size:11px;margin-top:6px">… ' + FX.num(ds.rawTotal - n) + ' baris lagi tidak ditampilkan (semua tetap dianalisis)</p>';
      pane.innerHTML = h;
      return;
    }
    var pages = ds.pages || [], withImg = pages.filter(function (p) { return p.img; }).length;
    h = '<div class="ph"><h3>Deteksi teks & angka</h3><p>Kotak pada gambar = angka yang terbaca. Kuning = koreksi huruf mirip digit, pink = keyakinan rendah.</p></div>';
    h += '<div class="det-stats">' + chip('Sumber', st.ocrPages ? st.ocrPages + ' hal. OCR' : 'lapisan teks') + chip('Halaman', FX.num(st.pages)) + chip('Karakter', FX.num(st.chars)) +
      chip('Baris teks', FX.num(st.lines)) + chip('Angka', FX.num(res.numbersTotal)) + chip('Nominal ≥ 10', FX.num(res.popCount)) +
      (st.confMean != null ? chip('Keyakinan rata-rata', Math.round(st.confMean) + '/100', st.confMean < 75 ? 'chip-amber' : 'chip-em') : '') +
      (st.fixed ? chip('Koreksi OCR', FX.num(st.fixed), 'chip-amber') : '') + '</div>';
    if (!pages.length) { pane.innerHTML = h + '<p class="empty">Teks dokumen tidak tersedia (hasil dibuka dari riwayat — isi dokumen tidak disimpan).</p>'; return; }
    h += '<div class="' + (withImg ? 'doc-view' : '') + '">';
    if (withImg) h += '<div class="doc-scroll"><div class="doc-img"><img id="docImg" alt="Halaman dokumen yang diperiksa"><canvas class="ov" id="docOv" aria-hidden="true"></canvas></div></div>';
    h += '<div><div class="det-tools"><button type="button" class="btn btn-sm btn-icon" id="pgPrev" aria-label="Halaman sebelumnya">◀</button>' +
      '<div class="grow"><select id="pgSel" aria-label="Pilih halaman" style="width:100%;max-width:100%">' +
      pages.map(function (p, i) { return '<option value="' + i + '">Halaman ' + p.n + ' · ' + (p.source === 'ocr' ? 'OCR' : 'teks') + '</option>'; }).join('') + '</select></div>' +
      '<button type="button" class="btn btn-sm btn-icon" id="pgNext" aria-label="Halaman berikutnya">▶</button><span class="faint" id="pgInfo"></span></div>' +
      '<div class="textbox" id="textBox" tabindex="0"></div></div></div>';
    pane.innerHTML = h;
    $('#pgPrev').addEventListener('click', function () { U.showPage(U.page - 1); });
    $('#pgNext').addEventListener('click', function () { U.showPage(U.page + 1); });
    $('#pgSel').addEventListener('change', function (e) { U.showPage(+e.target.value); });
    var img = $('#docImg');
    if (img) img.addEventListener('load', function () { U.drawPage(); });
    U.showPage(0);
  };
  function chip(label, value, cls) { return '<span class="chip ' + (cls || '') + '">' + esc(label) + ' <b>' + esc(value) + '</b></span>'; }
  U.chip = chip;

  U.showPage = function (i) {
    var ctx = FX.UI.ctx;
    if (!ctx || !ctx.ds.pages || !ctx.ds.pages.length) return;
    var pages = ctx.ds.pages, ds = ctx.ds, pg;
    U.page = FX.clamp(i, 0, pages.length - 1);
    pg = pages[U.page];
    var sel = $('#pgSel');
    if (sel && +sel.value !== U.page) sel.value = String(U.page);
    var info = $('#pgInfo'), st = ds.style;
    if (info) info.textContent = pg.chars ? FX.num(pg.chars) + ' karakter · ' + (pg.conf ? 'keyakinan ' + Math.round(pg.conf) + '/100' : 'teks penuh') : 'tidak ada teks';
    var box = $('#textBox');
    if (box) box.innerHTML = (pg.lines || []).map(function (ln, k) { return lineHtml(ln.text, pg.gi0 + k, ln, st); }).join('') || '<p class="faint">Halaman ini tidak memiliki teks yang terbaca.</p>';
    var img = $('#docImg');
    if (img && pg.img && img.getAttribute('data-idx') !== String(U.page)) {
      img.setAttribute('data-idx', String(U.page));
      img.src = pg.img;
      var ov = $('#docOv'); if (ov) ov.width = 0;
    } else U.drawPage();
  };

  /* kotak deteksi di atas gambar halaman */
  U.drawPage = function () {
    var ctx = FX.UI.ctx;
    if (!ctx || !ctx.ds.pages) return;
    var pg = ctx.ds.pages[U.page], img = $('#docImg'), ov = $('#docOv');
    if (!pg || !img || !ov) return;
    var w = img.clientWidth, h = img.clientHeight;
    if (!w || !h || !img.complete || !pg.w || !pg.h) return;
    ov.width = w; ov.height = h;
    ov.style.height = h + 'px';
    var sx = w / pg.w, sy = h / pg.h, c = ov.getContext('2d'), gi0 = pg.gi0 || 0, font = Math.max(9, Math.round(w / 115));
    c.clearRect(0, 0, w, h);
    c.lineWidth = Math.max(1, w / 800); c.font = '600 ' + font + 'px ' + MONO; c.textBaseline = 'alphabetic';
    (pg.lines || []).forEach(function (ln, k) {
      var hit = U.hitGi != null && U.hitGi === gi0 + k;
      (ln.nums || []).forEach(function (n) {
        if (!n.bbox) return;
        var b = n.bbox, x = b.x0 * sx, y = b.y0 * sy, ww = (b.x1 - b.x0) * sx, hh = Math.max(2, (b.y1 - b.y0) * sy);
        var low = (ln.conf != null && ln.conf < 60) || (n.conf != null && n.conf < 60);
        var col = hit ? '#fde68a' : (n.fixed ? '#fbbf24' : (low ? '#fb7185' : '#22d3ee'));
        c.fillStyle = n.fixed ? 'rgba(251,191,36,.22)' : (low ? 'rgba(255,45,120,.16)' : 'rgba(34,211,238,.10)');
        c.fillRect(x, y, ww, hh);
        c.strokeStyle = col; c.lineWidth = hit ? 2.5 : Math.max(1, w / 800);
        c.strokeRect(x + .5, y + .5, ww, hh);
        if (ww > font * 1.6) {
          c.fillStyle = col;
          c.fillText(FX.num(n.v), x, y > font + 2 ? y - 3 : y + hh + font);
        }
        c.lineWidth = Math.max(1, w / 800);
      });
    });
  };
  U.redraw = function () { U.drawPage(); };

  /* ---------- panel data ---------- */
  U.flagSet = function (res) {
    var s = {}, i;
    (res.findings || []).forEach(function (f) { (f.rows || []).forEach(function (r) { if (r.row != null) s[r.row] = 1; }); });
    (res.chain && res.chain.checks || []).forEach(function (c) { (c.violations || []).forEach(function (v) { s[v.row] = 1; }); });
    if (res.forest) res.forest.outliers.forEach(function (o) { if (o.row != null) s[o.row] = 1; });
    return s;
  };
  U.dataPane = function (res, ds) {
    var pane = $('#pane-data'), flags = U.flagSet(res), h, i, j;
    U.dw.start = 0;
    if (ds.kind === 'table' && ds.rows && ds.rows.length) {
      var roles = ds.columns.map(function (c) { return c.role; });
      h = '<div class="ph"><h3>Data terbaca</h3><p>' + FX.num(ds.rows.length) + ' baris · ' + ds.columns.length + ' kolom' + (ds.hasHeader ? ' · baris pertama sebagai nama kolom' : ' · tanpa baris judul') +
        (ds.meta && ds.meta.sheet ? ' · lembar "' + ds.meta.sheet + '"' : '') + '. Baris merah = disebut dalam temuan; kuning = baris yang dibuka dari temuan.</p></div>';
      h += '<div class="det-tools">' + ds.columns.map(function (c) { return chip(c.name, ROLE[c.role] || c.role, c.role === 'id' ? 'chip-cyan' : c.role === 'date' ? 'chip-amber' : c.role === 'amount' ? 'chip-pink' : ''); }).join('') + '</div>';
      h += '<div class="det-tools"><button type="button" class="btn btn-sm btn-icon" id="dataPrev" aria-label="Baris sebelumnya">◀</button><span class="faint" id="dataInfo"></span>' +
        '<button type="button" class="btn btn-sm btn-icon" id="dataNext" aria-label="Baris berikutnya">▶</button><span class="faint">jumlah baris:</span>' +
        '<div class="grow"><select id="dataCount" style="width:auto;max-width:140px"><option>50</option><option selected>200</option><option>1000</option></select></div></div>';
      h += '<div class="tbl-wrap"><table class="tbl"><thead><tr><th class="r">#</th>' + ds.columns.map(function (c) { return '<th>' + esc(c.name) + '</th>'; }).join('') + '</tr></thead><tbody id="dataBody"></tbody></table></div>';
      pane.innerHTML = h;
      U._flags = flags;
      U.renderRows();
      $('#dataPrev').addEventListener('click', function () { U.renderRows(U.dw.start - U.dw.count); });
      $('#dataNext').addEventListener('click', function () { U.renderRows(U.dw.start + U.dw.count); });
      $('#dataCount').addEventListener('change', function (e) { U.dw.count = +e.target.value; U.renderRows(0); });
      return;
    }
    if (ds.kind === 'doc' && ds.numbers && ds.numbers.length) {
      var nums = ds.numbers.slice(0, 400);
      h = '<div class="ph"><h3>Daftar angka terdeteksi</h3><p>' + FX.num(ds.numbers.length) + ' nominal yang ikut diperiksa (angka lain seperti tanggal, persen, dan tahun disaring). ' +
        (ds.numbers.length > 400 ? FX.num(ds.numbers.length - 400) + ' sisanya ada pada ekspor "Angka (.csv)".' : '') + '</p></div>';
      h += '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Hal.</th><th class="r">Baris</th><th class="r">Nilai</th><th>Teks baris</th><th>Keterangan</th></tr></thead><tbody>';
      nums.forEach(function (n) {
        h += '<tr class="' + (n.fixed ? 'is-flag' : '') + '"><td class="num">' + (n.page || '–') + '</td><td class="r num">' + (n.line != null ? n.line + 1 : '–') + '</td><td class="r num">' + FX.num(n.v) + '</td>' +
          '<td>' + esc(n.text || '') + '</td><td>' + (n.fixed ? 'koreksi OCR dari "' + esc(n.fixed) + '"' : (n.conf != null ? 'keyakinan ' + Math.round(n.conf) : 'teks')) + '</td></tr>';
      });
      h += '</tbody></table></div>';
      pane.innerHTML = h;
      return;
    }
    pane.innerHTML = '<p class="empty">' + (ds.compact ? 'Isi dokumen tidak disimpan di riwayat — buka berkasnya lagi untuk melihat data mentah.' : 'Tidak ada tabel data pada berkas ini.') + '</p>';
  };
  U.renderRows = function (start) {
    var ctx = FX.UI.ctx;
    if (!ctx || !ctx.ds.rows) return;
    var ds = ctx.ds, n = ds.rows.length, dw = U.dw, body = $('#dataBody'), i, j, r, c, h = '';
    if (start != null) dw.start = FX.clamp(start, 0, Math.max(0, n - 1));
    dw.count = dw.count || 200;
    if (start == null && dw.target != null) { // baris yang dicari di luar jendela → geser jendela
      var ix = FX.UI.rowIx(ds)[dw.target];
      if (ix != null && (ix < dw.start || ix >= dw.start + dw.count)) dw.start = FX.clamp(ix - Math.floor(dw.count / 4), 0, Math.max(0, n - dw.count));
      dw.target = null;
    }
    var end = Math.min(n, dw.start + dw.count);
    for (i = dw.start; i < end; i++) {
      r = ds.rows[i];
      h += '<tr data-row="' + r.n + '" class="' + (U._flags && U._flags[r.n] ? 'is-flag' : '') + '"><td class="r num faint">' + r.n + '</td>';
      for (j = 0; j < ds.columns.length; j++) {
        c = r.c[j];
        h += '<td class="' + (c && c.v != null ? 'num' : '') + '">' + (c ? esc(c.raw) : '<span class="faint">—</span>') + '</td>';
      }
      h += '</tr>';
    }
    body.innerHTML = h;
    $('#dataInfo').textContent = n ? 'Baris ' + ds.rows[dw.start].n + '–' + ds.rows[end - 1].n + ' dari ' + FX.num(n) : '0 baris';
  };

  /* ---------- buka baris bukti dari temuan ---------- */
  U.locate = function (r) {
    var ctx = FX.UI.ctx;
    if (!ctx) return;
    var ds = ctx.ds, el, pg = r.page ? +r.page : null, li = r.li ? +r.li : null, i, ln, gi = null;
    if (ds.kind === 'table') {
      if (!ds.rows || !ds.rows.length) { FX.toast('Data mentah tidak tersedia pada hasil dari riwayat. Unggah ulang berkasnya untuk membuka baris ini.', 'warn'); return; }
      FX.UI.setTab('data');
      U.dw.target = r.row ? +r.row : null;
      U.renderRows();
      el = $('#dataBody tr[data-row="' + r.row + '"]');
      if (!el) return;
      FX.$$('#dataBody tr.is-target').forEach(function (x) { x.classList.remove('is-target'); });
      el.classList.add('is-target');
      el.scrollIntoView({ behavior: FX.reducedMotion ? 'auto' : 'smooth', block: 'center' });
      return;
    }
    if (!ds.lines || !ds.lines.length) { FX.toast('Isi dokumen tidak tersedia pada hasil dari riwayat. Unggah ulang berkasnya untuk membuka baris ini.', 'warn'); return; }
    FX.UI.setTab('text');
    if (pg && ds.pages) {
      for (i = 0; i < ds.pages.length; i++) if (ds.pages[i].n === pg) { if (U.page !== i) U.showPage(i); break; }
      var cur = ds.pages[U.page];
      if (cur && cur.lines) {
        if (li != null && cur.lines[li]) gi = cur.gi0 + li;
        else for (i = 0; i < cur.lines.length; i++) if (r.text && cur.lines[i].text === r.text) { gi = cur.gi0 + i; break; }
      }
    } else {
      for (i = 0; i < ds.lines.length; i++) if (r.text && ds.lines[i].text === r.text && (!pg || ds.lines[i].page === pg)) { gi = i; break; }
    }
    if (gi == null) return;
    U.hitGi = gi;
    var box = $('#textBox');
    if (box) box.innerHTML = box.innerHTML.replace(' id="fxHit"', '');
    el = box ? box.querySelector('[data-gi="' + gi + '"]') : null;
    if (el) { el.id = 'fxHit'; el.scrollIntoView({ behavior: FX.reducedMotion ? 'auto' : 'smooth', block: 'center' }); }
    U.drawPage();
  };

  /* ---------- riwayat audit ---------- */
  U.renderHistory = function (list, q) {
    var body = $('#histBody'), term = (q || '').toLowerCase(), emptyEl = $('#histEmpty'), rows;
    if (!list.length) {
      body.innerHTML = ''; $('#histTable').hidden = true;
      emptyEl.textContent = U.defaultEmpty; emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;
    rows = list.filter(function (e) {
      return !term || (e.code + ' ' + e.file + ' ' + (e.name || '')).toLowerCase().indexOf(term) >= 0;
    }).slice(0, 300);
    if (!rows.length) {
      body.innerHTML = ''; $('#histTable').hidden = true;
      emptyEl.textContent = 'Tidak ada riwayat yang cocok dengan "' + q + '".'; emptyEl.hidden = false;
      return;
    }
    $('#histTable').hidden = false;
    body.innerHTML = rows.map(function (e) {
      var res = e.result || {};
      return '<tr data-code="' + esc(e.code) + '"' + (e.selected ? ' class="is-target"' : '') + '><td class="num">' + esc(e.code) + '</td><td style="white-space:normal;min-width:120px;max-width:320px;overflow-wrap:anywhere">' + esc(e.file) + '</td>' +
        '<td class="r num">' + FX.num(e.rows) + '</td><td class="r num">' + FX.num(e.outliers) + '</td>' +
        '<td class="nowrap"><span class="score-cell lvl-' + (res.level == null ? 4 : res.level) + '"><i><b style="width:' + (e.score == null ? 0 : e.score) + '%"></b></i><span class="num">' + (e.score == null ? '–' : e.score) + '</span></span> <span class="lvl lvl-' + (res.level == null ? 4 : res.level) + '">' + esc(res.levelLabel || '–') + '</span></td>' +
        '<td class="r num">' + FX.secs(e.time) + '</td>' +
        '<td class="nowrap"><button type="button" class="rowbtn" data-act="open">Lihat</button> <button type="button" class="rowbtn" data-act="pdf">PDF</button> <button type="button" class="rowbtn" data-act="del">Hapus</button></td></tr>';
    }).join('');
  };
  U.dbStatus = function () {
    var s = FX.S, led = $('#dbLed'), txt = $('#dbStatus');
    var cls = s.mode === 'indexeddb' ? 'led-ok' : (s.mode === 'localstorage' ? 'led-amber' : 'led-off');
    led.className = 'led ' + cls;
    txt.textContent = 'DB: ' + s.mode.toUpperCase() + ' · ' + FX.num(FX.S.stats().audits) + ' AUDIT';
  };

  /* ---------- bilah status & antrean ---------- */
  U.status = function (state, prog, log) {
    $('#stState').textContent = state;
    $('#stDot').className = 'dot ' + (state === 'IDLE' ? 'dot-off' : (state === 'ANALISIS' ? 'dot-pink pulse' : 'dot-ok'));
    $('#stFill').style.width = (prog == null ? 4 : Math.max(4, Math.round(prog * 100))) + '%';
    if (log != null) $('#stLog').textContent = log;
  };
  U.timer = function (ms) { $('#stTime').textContent = FX.secs(ms); };
  U.scanning = function (on) {
    var dz = $('#dropzone');
    if (dz) dz.classList.toggle('scanning', !!on);
    var led = $('#scanLed');
    if (led) led.className = 'led' + (on ? ' led-pink pulse' : '');
  };
  U.queue = function (items) {
    var q = $('#queue'), clear = $('#btnClear');
    q.hidden = !items.length;
    if (clear) clear.hidden = !items.length;
    q.innerHTML = items.map(function (it) {
      var st = it.status, led = st === 'done' ? 'led-ok' : (st === 'err' ? 'led-red' : 'led-pink pulse');
      var label = st === 'run' ? (it.note || 'diproses') : (st === 'done' ? 'selesai' : 'gagal');
      return '<div class="q-item ' + st + '"><i class="led ' + led + '"></i><span class="nm">' + esc(it.name) + '</span><span class="st">' + esc(label) + '</span></div>';
    }).join('');
  };
  U.defaultEmpty = '';
  U.init = function () { U.defaultEmpty = $('#histEmpty').textContent; };
  U.clear = function () {
    var box = $('#results');
    box.hidden = true;
    box.classList.remove('rise3d', 'in');
    ['pane-findings', 'pane-chain', 'pane-text', 'pane-data', 'benfordTables', 'forestTables'].forEach(function (id) { $('#' + id).innerHTML = ''; });
  };
  FX.UI2 = U;
})(window.FX);
