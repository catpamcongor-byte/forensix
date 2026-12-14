/* Antarmuka hasil: kartu metode flip 3D, efek muncul & tilt, pill gateway, scene 3D
   (batang Benford, peta pencilan Isolation Forest), gauge skor, panel temuan / Benford / relasi / AI. */
(function (FX) {
  'use strict';
  var UI = { scenes: {}, ctx: null, filter: 'all', tab: 'findings', forestPts: [], last: null };
  var $ = FX.$, esc = FX.esc, F = FX.F;
  var SEV = { critical: 'KRITIS', high: 'TINGGI', medium: 'SEDANG', low: 'RENDAH', info: 'INFO', pass: 'SESUAI' };
  var KIND = {
    ident: 'Identitas baris', balance: 'Saldo berjalan', ratio: 'Rasio antarperiode', tax: 'Tarif PPN',
    total: 'Total vs rincian', noTotal: 'Baris total tak ada', change: 'Kembalian', taxprinted: 'Persen pajak tercetak', repeated: 'Nilai berulang'
  };
  var LVL_COLOR = ['#34d399', '#fbbf24', '#fb923c', '#ff2d78'];
  UI.SEV = SEV;
  UI.colorOf = function (score) { return score == null ? '#94a3b8' : LVL_COLOR[F.level(score)]; };
  UI.sevBadge = function (sev) { return '<span class="sev sev-' + sev + '">' + (SEV[sev] || String(sev).toUpperCase()) + '</span>'; };
  UI.lvlBadge = function (res) { return '<span class="lvl lvl-' + (res.level == null ? 4 : res.level) + '">' + esc(res.levelLabel) + '</span>'; };
  UI.chip = function (label, value, cls) { return '<span class="chip ' + (cls || '') + '">' + esc(label) + ' <b>' + esc(value) + '</b></span>'; };
  function td(v, cls) { return '<td class="' + (cls || '') + '">' + v + '</td>'; }
  function flagSev(sev) { return '<span class="sev sev-' + sev + '">' + (sev === 'pass' ? 'SESUAI' : SEV[sev]) + '</span>'; }

  /* ---------- kartu metode (flip 3D) ---------- */
  var METHODS = [
    {
      no: '01', name: 'Uji Benford', w: 'BOBOT 35%',
      desc: 'Digit awal angka keuangan asli mengikuti pola logaritma: digit 1 muncul ±30% dan digit 9 hanya ±5%. Simpangan distribusi digit pertama dan dua digit awal diukur terhadap derau sampling yang wajar.',
      tips: ['Digit pertama: 9 kelompok, ukuran MAD dan chi-kuadrat', 'Dua digit awal: 90 kelompok (uji Nigrini)', 'Pembanding derau 0,7979·√p(1−p)/√n agar sampel besar tidak otomatis "menyimpang"', 'Kolom kuantitas dan daftar harga tidak ikut diuji', 'Simpangan = sinyal angka dibuat atau diedit']
    },
    {
      no: '02', name: 'Relasi Akun', w: 'BOBOT 30%',
      desc: 'Angka dalam satu dokumen saling terikat: rincian harus berjumlah total, saldo berjalan harus konsisten, dan pajak harus mengikuti dasar serta tarif yang berlaku.',
      tips: ['qty × harga satuan = total pada setiap baris', 'saldo(i) = saldo(i−1) ± mutasi kolom debet/kredit', 'PPN = dasar × tarif yang berlaku (10% / 11% / 12%)', 'Total struk/faktur = jumlah rincian; bayar − total = kembalian', 'Rasio antarperiode (margin, laba, kas) yang melonjak atau anjlok']
    },
    {
      no: '03', name: 'Isolation Forest', w: 'BOBOT 25%',
      desc: 'Model AI 100 pohon acak mengisolasi catatan yang sulit dipisahkan dari kebiasaan data: nilainya, waktunya, atau bentuk angkanya berbeda dari mayoritas.',
      tips: ['100 pohon, ψ = 256 sampel per pohon, kedalaman log₂ ψ', 'Fitur: log nilai, urutan waktu, hari/jam, angka bulat, kontras dengan tetangga', 'Skor isolasi ≥ ambang → pencilan (bukan otomatis curang)', 'Sensitivitas rendah / normal / tinggi dapat dipilih', 'Bibit RNG deterministik: data sama, hasil sama']
    },
    {
      no: '04', name: 'Integritas & Dokumen', w: 'BOBOT 10%',
      desc: 'OCR membaca semua tulisan dan angka dari foto, hasil scan, Word, dan PDF, lalu integritasnya diperiksa: nomor ganda, celah penomoran, baris ganda, dan halaman tanpa teks.',
      tips: ['OCR Tesseract dua tahap + koreksi huruf mirip digit (O→0, l→1, S→5, B→8)', 'Celah & nomor ganda pada kolom nomor (nota, faktur, bukti)', 'Baris ganda dan sel kosong pada kolom numerik', 'Angka hasil koreksi OCR ditandai di tampilan dokumen', 'Jejak audit tersimpan di perangkat (IndexedDB), tanpa server']
    }
  ];
  UI.initMethods = function () {
    $('#methodCards').innerHTML = METHODS.map(function (m) {
      return '<div class="flip" tabindex="0" role="button" aria-label="' + esc(m.name + ' — aktifkan untuk detail') + '">' +
        '<div class="flip-inner"><div class="face"><p class="fno">' + m.no + ' · ' + m.w + '</p><p class="fname">' + m.name + '</p><p class="fdesc">' + m.desc + '</p><p class="ftip">KLIK / SENTUH UNTUK DETAIL ⟲</p></div>' +
        '<div class="face back"><p class="fno">' + m.no + ' · DETAIL</p><p class="fname">' + m.name + '</p><ul class="fdetail">' + m.tips.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul><p class="ftip">KLIK UNTUK KEMBALI ⟲</p></div></div></div>';
    }).join('');
    document.addEventListener('click', function (e) {
      if (!(e.target instanceof Element)) return;
      if (e.target.closest('a, button')) return;
      var f = e.target.closest('.flip');
      if (f) f.classList.toggle('on');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var f = e.target instanceof Element ? e.target.closest('.flip') : null;
      if (!f) return;
      e.preventDefault(); f.classList.toggle('on');
    });
  };

  /* ---------- efek muncul (rise3d) & tilt ---------- */
  UI.initReveal = function () {
    var io = null;
    if (!FX.reducedMotion && 'IntersectionObserver' in window) {
      io = new IntersectionObserver(function (es) {
        es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
      }, { rootMargin: '0px 0px -40px 0px', threshold: 0.02 });
    }
    FX.$$('.rise3d').forEach(function (el) { if (io) io.observe(el); else el.classList.add('in'); });
    UI.reveal = function (el) {
      el.classList.remove('in');
      if (!io) return;
      io.observe(el);
      setTimeout(function () { el.classList.add('in'); }, 900); // cadangan bila observer tidak menyala
    };
  };
  UI.initTilt = function () {
    if (FX.reducedMotion || !(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches)) return;
    FX.$$('.tilt').forEach(function (el) {
      var max = el.classList.contains('hero-scene') ? 2.5 : 6;
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        el.style.setProperty('--ry', ((e.clientX - r.left) / r.width - 0.5) * max + 'deg');
        el.style.setProperty('--rx', (0.5 - (e.clientY - r.top) / r.height) * max + 'deg');
      });
      el.addEventListener('pointerleave', function () { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); });
    });
  };

  /* ---------- pill gateway ---------- */
  UI.gateway = function () {
    var pill = $('#gwPill'), dot = pill.querySelector('.dot'), label = pill.querySelector('.gw-t');
    function set(cls, text, title) { dot.className = 'dot ' + cls; label.textContent = text; pill.title = title; }
    if (location.protocol === 'file:') {
      set('dot-off', 'MODE LOKAL', 'Dibuka langsung dari berkas — seluruh analisis tetap berjalan di perangkat ini.');
      return Promise.resolve(null);
    }
    // mengembalikan data /health bila gateway merespons (null pada hosting statis)
    return fetch('/health', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (j && j.ok) set('dot-ok', 'GATEWAY AKTIF', 'Gateway ' + (j.service || 'forensix') + ' merespons: aplikasi aktif dan siap dipakai kapan saja. Berkas tetap tidak pernah diunggah.');
      else set('dot-amber', 'MODE STATIS', 'Host tidak menyediakan /health (hosting statis). Aplikasi berjalan penuh di perangkat ini tanpa server.');
      return j && j.ok ? j : null;
    }).catch(function () {
      set('dot-amber', 'MODE STATIS', 'Host tidak menyediakan /health (hosting statis). Aplikasi berjalan penuh di perangkat ini tanpa server.');
      return null;
    });
  };
  UI.heroStats = function () {
    var s = FX.S.stats();
    $('#statAudits').textContent = s.audits;
    $('#statFindings').textContent = s.findings;
    $('#statScore').textContent = s.avg == null ? '–' : s.avg;
  };

  /* ---------- scene 3D ---------- */
  UI.barModel = function (b) {
    return {
      live: true,
      digits: b.digits.map(function (x) { return { d: x.d, exp: x.exp, act: x.act, bad: Math.abs(x.z) >= 1.96 }; })
    };
  };
  UI.barTip = function (b, i) {
    var x = b ? b.digits[i] : null;
    var h = '<b>DIGIT ' + (i + 1) + '</b><br>Harapan Benford: ' + FX.pct(F.EXP1[i + 1], 1);
    if (x) {
      h += '<br>Data: ' + FX.pct(x.act, 1) + ' (' + FX.num(x.count) + ' angka)<br>Simpangan: ' + (x.dev > 0 ? '+' : '') + FX.pct(x.dev, 1);
      if (Math.abs(x.z) >= 1.96) h += '<br><span style="color:#fb7185">berbeda nyata (z ' + FX.x(x.z, 1) + ')</span>';
    } else h += '<br><span style="color:#64748b">unggah berkas untuk melihat data</span>';
    return h;
  };
  UI.initScenes = function () {
    var S = FX.Scene;
    UI.scenes.benford = new S($('#benfordScene'), { kind: 'bars', tipEl: $('#benfordTip'), tip: function (i) { return UI.barTip(UI.last && UI.last.benford, i); } });
    UI.scenes.benford.setBeam(true);
    UI.scenes.benford2 = new S($('#benfordScene2'), { kind: 'bars', tipEl: $('#benfordTip2'), tip: function (i) { return UI.barTip(UI.ctx && UI.ctx.res ? UI.ctx.res.benford : null, i); } });
    UI.scenes.forest = new S($('#forestScene'), { kind: 'scatter', tipEl: $('#forestTip'), tip: UI.forestTip });
    document.addEventListener('click', function (e) {
      if (!(e.target instanceof Element)) return;
      var b = e.target.closest('[data-scene]');
      if (!b) return;
      var sc = UI.scenes[b.getAttribute('data-scene')];
      if (!sc) return;
      var act = b.getAttribute('data-act');
      if (act === 'in') sc.zoomBy(1.25); else if (act === 'out') sc.zoomBy(0.8); else sc.reset();
    });
  };
  UI.forestTip = function (i) {
    var p = UI.forestPts[i], res = UI.ctx && UI.ctx.res, f = res && res.forest;
    if (!p || !f) return '';
    var V = f.viz || f.vizLite, idx = p.i, v = V.v[idx], pos = Math.round(V.pos[idx]), pg = V.page[idx], ds = UI.ctx.ds;
    var where = ds.kind === 'table' ? 'Baris ' + pos : ('Hal. ' + pg + ' · baris ' + (pos + 1));
    var text = ds.kind === 'table' ? (ds.rows ? UI.rowText(ds, pos) : '') : (ds.lines && ds.lines[pos] ? ds.lines[pos].text : '');
    return '<b style="color:' + (p.big ? '#fb7185' : '#67e8f9') + '">' + (p.big ? 'PENCILAN' : 'NORMAL') + ' · SKOR ' + FX.x(f.viz ? f.scores[idx] : f.vizLite.score[idx], 3) + '</b><br>' + where + ' · nilai ' + FX.num(v) + (text ? '<br><span style="color:#94a3b8">' + esc(String(text).slice(0, 70)) + '</span>' : '');
  };
  UI.rowIx = function (ds) {
    if (ds._rowIx) return ds._rowIx;
    var m = {};
    (ds.rows || []).forEach(function (r, i) { m[r.n] = i; });
    ds._rowIx = m;
    return m;
  };
  UI.rowText = function (ds, rowNum) {
    if (!ds.rows) return '';
    var r = ds.rows[UI.rowIx(ds)[rowNum]];
    if (!r) return '';
    var out = [];
    r.c.forEach(function (c) { if (c && c.raw !== '' && out.length < 4) out.push(c.raw); });
    return out.join(' · ');
  };
  UI.scatterModel = function (f) {
    // hasil penuh: viz + skor per catatan; hasil dari riwayat: vizLite (paling banyak ±900 titik)
    var full = !!(f && f.viz), src = f && (f.viz || f.vizLite);
    var v = src ? src.v : null, pos = src ? src.pos : null, sc = full ? f.scores : (src ? src.score : null), fl = full ? f.flag : (src ? src.flag : null);
    if (!v || !v.length || !pos || !sc || !fl) { UI.forestPts = []; return null; }
    var n = v.length, i, L = new Float64Array(n);
    var lo = Infinity, hi = -Infinity, p0 = Infinity, p1 = -Infinity, s0 = Infinity, s1 = -Infinity, outs = [], rest = [];
    for (i = 0; i < n; i++) {
      L[i] = Math.log10(Math.abs(v[i]) + 1);
      if (L[i] < lo) lo = L[i]; if (L[i] > hi) hi = L[i];
      if (pos[i] < p0) p0 = pos[i]; if (pos[i] > p1) p1 = pos[i];
      if (sc[i] < s0) s0 = sc[i]; if (sc[i] > s1) s1 = sc[i];
      (fl[i] ? outs : rest).push(i);
    }
    if (!(hi > lo)) hi = lo + 1;
    if (!(p1 > p0)) p1 = p0 + 1;
    if (!(s1 > s0)) s1 = s0 + 1;
    // paling banyak ~900 titik: semua pencilan bila muat, sisanya diambil merata
    function take(arr, max) {
      var st = arr.length > max ? arr.length / max : 1, out = [], k;
      for (k = 0; k < arr.length && out.length < max; k += st) out.push(arr[k | 0]);
      return out;
    }
    var keep = take(outs, 520).concat(take(rest, 380)), pts = [];
    keep.forEach(function (k) {
      pts.push({
        x: (pos[k] - p0) / (p1 - p0) * 9 - 4.5, y: 0.04 + (L[k] - lo) / (hi - lo) * 3.5,
        z: (sc[k] - s0) / (s1 - s0) * 3.6 - 1.8, big: !!fl[k], i: k
      });
    });
    UI.forestPts = pts;
    return { points: pts, thrZ: FX.clamp((f.threshold - s0) / (s1 - s0) * 3.6 - 1.8, -1.8, 1.8) };
  };

  /* ---------- tab panel ---------- */
  UI.setTab = function (name) {
    UI.tab = name;
    FX.$$('#tabs .tab').forEach(function (b) {
      var on = b.getAttribute('data-pane') === name;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    FX.$$('.pane').forEach(function (p) { p.hidden = p.id !== 'pane-' + name; });
    ['benford2', 'forest'].forEach(function (k) { var s = UI.scenes[k]; if (s) { s.resize(); s.kick(); } });
    if (name === 'text' && FX.UI2) FX.UI2.redraw();
  };
  UI.initTabs = function () {
    $('#tabs').addEventListener('click', function (e) {
      if (!(e.target instanceof Element)) return;
      var b = e.target.closest('.tab[data-pane]');
      if (b) UI.setTab(b.getAttribute('data-pane'));
    });
    document.addEventListener('click', function (e) {
      if (!(e.target instanceof Element)) return;
      var f = e.target.closest('[data-filter]');
      if (f && UI.ctx) { UI.filter = f.getAttribute('data-filter'); UI.findingsPane(UI.ctx.res); return; }
      var r = e.target.closest('.rowref');
      if (r) FX.UI2.locate({ row: r.getAttribute('data-row') || null, page: r.getAttribute('data-page') || null, li: r.getAttribute('data-li') || null, text: r.getAttribute('data-text') || '' });
    });
  };

  /* ---------- gauge & ringkasan ---------- */
  UI.gauge = function (score) {
    var cv = $('#gauge'), c = cv.getContext('2d'), W = cv.width, H = cv.height, cx = W / 2, cy = H / 2 + 4, R = 116;
    var target = score == null ? 0 : score, t0 = performance.now(), from = UI._gv == null ? 0 : UI._gv;
    var dur = FX.reducedMotion ? 1 : 700, col = UI.colorOf(score);
    var A0 = Math.PI * 0.75, A1 = Math.PI * 2.25;
    if (UI._gr) cancelAnimationFrame(UI._gr);
    function draw(val) {
      var i, a, r1 = R - 12, r2, av = A0 + (A1 - A0) * val / 100;
      c.clearRect(0, 0, W, H);
      c.lineCap = 'round';
      c.lineWidth = 14; c.strokeStyle = '#0b1424';
      c.beginPath(); c.arc(cx, cy, R, A0, A1); c.stroke();
      for (i = 0; i <= 20; i++) {
        a = A0 + (A1 - A0) * i / 20;
        r2 = i % 5 === 0 ? R - 24 : R - 18;
        c.lineWidth = 2; c.strokeStyle = i % 5 === 0 ? 'rgba(148,163,184,.6)' : 'rgba(148,163,184,.25)';
        c.beginPath(); c.moveTo(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)); c.lineTo(cx + r2 * Math.cos(a), cy + r2 * Math.sin(a)); c.stroke();
      }
      c.fillStyle = '#64748b'; c.font = '600 11px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      [0, 25, 50, 75, 100].forEach(function (t) {
        a = A0 + (A1 - A0) * t / 100;
        c.fillText(String(t), cx + (R + 22) * Math.cos(a), cy + (R + 22) * Math.sin(a));
      });
      if (val > 0.4) {
        var g = c.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, '#22d3ee'); g.addColorStop(1, col);
        c.save();
        c.shadowColor = col; c.shadowBlur = 16;
        c.lineWidth = 14; c.strokeStyle = g;
        c.beginPath(); c.arc(cx, cy, R, A0, av); c.stroke();
        c.restore();
      }
      c.fillStyle = '#f8fafc'; c.font = '800 64px "Space Grotesk", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      c.fillText(String(Math.round(val)), cx, cy - 8);
      c.fillStyle = col; c.font = '700 11px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
      c.fillText('DARI 100', cx, cy + 30);
    }
    function frame(now) {
      var k = dur <= 1 ? 1 : Math.min(1, (now - t0) / dur), val = from + (target - from) * (1 - Math.pow(1 - k, 3));
      draw(val); UI._gv = val;
      UI._gr = k < 1 ? requestAnimationFrame(frame) : 0;
    }
    draw(from);
    if (dur > 1) UI._gr = requestAnimationFrame(frame); else UI._gv = target;
  };
  UI.comps = function (res) {
    $('#comps').innerHTML = res.components.map(function (c) {
      var w = c.score == null ? 0 : c.score, col = UI.colorOf(c.score);
      return '<div class="comp"><span title="' + esc(c.note) + '">' + esc(c.name) + '</span><div class="bar"><i style="width:' + w + '%;background:' + col + '"></i></div><b>' + (c.score == null ? '–' : c.score) + '</b></div>';
    }).join('');
  };
  UI.kpis = function (res, ds, meta) {
    var st = ds.stats || {}, f = res.forest, doc = ds.kind === 'doc', cnt = res.counts;
    var nrows = meta && meta.rows != null ? meta.rows : (ds.rows ? ds.rows.length : 0), ncols = ds.columns ? ds.columns.length : 0;
    var items = [
      { v: FX.num(res.numbersTotal), l: 'Angka terdeteksi', c: '' },
      { v: FX.num(res.popCount), l: 'Populasi Benford', c: '' },
      { v: f ? FX.num(f.outliers.length) : '–', l: 'Pencilan AI', c: f && f.outliers.length ? 'warn' : '' },
      { v: FX.num(cnt.total), l: 'Temuan', c: cnt.critical || cnt.high ? 'bad' : (cnt.total ? 'warn' : '') },
      { v: doc ? FX.num(st.lines) : FX.num(nrows), l: doc ? 'Baris teks' : 'Baris data', c: '' },
      doc && st.ocrPages
        ? { v: st.confMean == null ? '—' : Math.round(st.confMean) + '/100', l: 'Keyakinan OCR', c: st.confMean != null && st.confMean < 75 ? 'bad' : '' }
        : { v: doc ? FX.num(st.pages) : ncols, l: doc ? 'Halaman' : 'Kolom data', c: '' }
    ];
    $('#kpis').innerHTML = items.map(function (k) { return '<div class="kpi ' + k.c + '"><b>' + k.v + '</b><span>' + k.l + '</span></div>'; }).join('');
  };

  /* ---------- tautan ke baris ---------- */
  function refLabel(r) {
    if (r.row != null) return 'Baris ' + r.row;
    if (r.page != null) return 'Hal. ' + r.page + (r.li != null ? ' · teks ' + (r.li + 1) : '');
    return 'Lihat';
  }
  UI.rowrefs = function (rows, max) {
    if (!rows || !rows.length) return '';
    var list = rows.slice(0, max || 16);
    return '<p style="margin-top:8px">' + list.map(function (r) {
      return '<button type="button" class="rowref" data-row="' + (r.row != null ? r.row : '') + '" data-page="' + (r.page != null ? r.page : '') + '" data-li="' + (r.li != null ? r.li : '') + '" data-text="' + esc(String(r.text || '').slice(0, 120)) + '">' + refLabel(r) + '</button>';
    }).join('') + (rows.length > list.length ? ' <span class="faint" style="font-size:11px">… +' + FX.num(rows.length - list.length) + ' lagi</span>' : '') + '</p>';
  };

  /* ---------- panel temuan ---------- */
  UI.FILTERS = [
    { k: 'all', l: 'SEMUA', ok: function () { return true; } },
    { k: 'high', l: 'KRITIS + TINGGI', ok: function (f) { return f.sev === 'critical' || f.sev === 'high'; } },
    { k: 'medium', l: 'SEDANG', ok: function (f) { return f.sev === 'medium'; } },
    { k: 'low', l: 'RENDAH + INFO', ok: function (f) { return f.sev === 'low' || f.sev === 'info'; } },
    { k: 'pass', l: 'SESUAI', ok: function (f) { return f.sev === 'pass'; } }
  ];
  UI.findingsPane = function (res) {
    var list = res.findings, shown, h;
    shown = list.filter(UI.FILTERS.filter(function (x) { return x.k === UI.filter; })[0].ok);
    h = '<div class="ph"><h3>Temuan berprioritas</h3><p>' + FX.num(res.counts.total) + ' temuan · ' + FX.num(res.counts.pass) + ' pemeriksaan sesuai · klik nomor baris untuk membuka buktinya</p></div>';
    h += '<div class="sev-filters" style="margin-bottom:12px">' + UI.FILTERS.map(function (x) {
      var n = list.filter(x.ok).length;
      return '<button type="button" class="btn btn-sm' + (x.k === UI.filter ? ' on' : '') + '" data-filter="' + x.k + '">' + x.l + ' (' + n + ')</button>';
    }).join('') + '</div>';
    if (!shown.length) h += '<p class="empty">Tidak ada temuan pada filter ini.</p>';
    else h += '<div class="findings">' + shown.map(function (f) {
      return '<div class="finding sev-' + f.sev + '">' + UI.sevBadge(f.sev) + '<div class="f-body"><div class="f-top"><h4>' + esc(f.title) + '</h4></div>' +
        '<p class="f-det">' + esc(f.detail) + '</p>' +
        (f.evidence && f.evidence.length ? '<table class="ev">' + f.evidence.map(function (e) { return '<tr>' + td(esc(e.label)) + td(esc(e.value)) + '</tr>'; }).join('') + '</table>' : '') +
        UI.rowrefs(f.rows) +
        (f.rec ? '<p class="f-rec"><b>Rekomendasi</b>' + esc(f.rec) + '</p>' : '') + '</div></div>';
    }).join('') + '</div>';
    $('#pane-findings').innerHTML = h;
  };

  /* ---------- panel Benford ---------- */
  UI.benfordPane = function (res) {
    var b = res.benford, host = $('#benfordTables');
    if (!b) {
      host.innerHTML = '<p class="empty">Uji Benford tidak dijalankan: hanya ' + res.popCount + ' angka ≥ 10 yang layak (minimal 20). ' + esc(res.notes.join(' ')) + '</p>';
      return;
    }
    var h = '<div class="det-stats">' + UI.chip('MAD', FX.num(b.mad, 4)) + UI.chip('Derau wajar', FX.num(b.noise, 4)) +
      UI.chip('Rasio', FX.num(b.ratio, 2) + '×', b.label === 'ok' ? 'chip-em' : (b.label === 'warn' ? 'chip-amber' : 'chip-pink')) +
      UI.chip('Chi-kuadrat (df=8)', FX.num(b.chi2, 2)) + UI.chip('Nilai-p', b.p < 0.0001 ? '< 0,0001' : FX.num(b.p, 4)) + UI.chip('Sampel', FX.num(b.n)) + '</div>';
    var i, x;
    h += '<div class="split"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Digit awal</th><th class="r">Harapan</th><th class="r">Data</th><th class="r">Selisih</th><th class="r">Z</th><th class="r">Banyak</th></tr></thead><tbody>';
    b.digits.forEach(function (d) {
      h += '<tr class="' + (Math.abs(d.z) >= 1.96 ? 'is-flag' : '') + '">' + td(d.d, 'num') + td(FX.pct(d.exp, 1), 'r num') + td(FX.pct(d.act, 1), 'r num') +
        td((d.dev > 0 ? '+' : '') + FX.pct(d.dev, 1), 'r num') + td(FX.x(d.z, 2), 'r num') + td(FX.num(d.count), 'r') + '</tr>';
    });
    h += '</tbody></table></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Digit kedua</th><th class="r">Harapan</th><th class="r">Data</th><th class="r">Selisih</th></tr></thead><tbody>';
    b.second.forEach(function (d) {
      h += '<tr>' + td(d.k, 'num') + td(FX.pct(d.exp, 1), 'r num') + td(FX.pct(d.act, 1), 'r num') + td((d.dev > 0 ? '+' : '') + FX.pct(d.dev, 1), 'r num') + '</tr>';
    });
    h += '</tbody></table></div></div>';
    if (b.two) {
      h += '<h3 style="margin-top:16px">Uji dua digit awal (Nigrini)</h3><p class="faint" style="font-size:12px;margin:4px 0 8px">Persentase data pada tiap kelompok digit awal; pink = penyimpangan melebihi 2× derau wajar. MAD ' + FX.num(b.two.mad, 5) + ' (' + FX.num(b.two.ratio, 2) + '× derau).</p>';
      h += '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>D1 \\ D2</th>' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (k) { return '<th class="r">' + k + '</th>'; }).join('') + '</tr></thead><tbody>';
      var n2 = b.n;
      for (i = 1; i <= 9; i++) {
        h += '<tr>' + td(i, 'num');
        for (x = 0; x <= 9; x++) {
          var g = b.two.groups[(i - 1) * 10 + x];
          var over = Math.abs(g.dev) > 2 * 0.7978845608 * Math.sqrt(g.exp * (1 - g.exp) / n2);
          h += td(FX.pct(g.act, 1), 'r num' + (over ? '' : ' faint'));
        }
        h += '</tr>';
      }
      h += '</tbody></table></div>';
      var top = b.two.groups.slice().sort(function (a, c) { return Math.abs(c.dev) - Math.abs(a.dev); }).slice(0, 10);
      h += '<div class="split" style="margin-top:12px"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Dua digit</th><th class="r">Harapan</th><th class="r">Data</th><th class="r">Banyak</th><th class="r">Selisih</th></tr></thead><tbody>';
      top.forEach(function (g) {
        h += '<tr class="is-flag">' + td(g.k, 'num') + td(FX.pct(g.exp, 2), 'r num') + td(FX.pct(g.act, 2), 'r num') + td(FX.num(g.count), 'r') + td((g.dev > 0 ? '+' : '') + FX.pct(g.dev, 2), 'r num') + '</tr>';
      });
      h += '</tbody></table></div><div><p class="faint" style="font-size:12px;line-height:1.6">Tabel kiri menampilkan 10 kelompok dua digit dengan penyimpangan terbesar. Ambang Nigrini untuk data besar: MAD ≤ 0,0012 sesuai; 0,0012–0,0018 dapat diterima; 0,0018–0,0022 marginal; di atas 0,0022 menyimpang. Hasil data ini: <b class="num">' + FX.num(b.two.mad, 5) + '</b>.</p></div></div>';
    } else {
      h += '<p class="empty">Uji dua digit awal tidak dijalankan (perlu minimal 200 angka; tersedia ' + FX.num(b.n) + ').</p>';
    }
    host.innerHTML = h;
  };

  /* ---------- panel relasi akun / dokumen ---------- */
  function rup(v) { return v == null ? '–' : FX.rupiah(v); }
  UI.chainPane = function (res, ds) {
    var rel = res.chain, h = '', checks, c, i;
    if (!rel) { $('#pane-chain').innerHTML = '<p class="empty">Tidak ada pemeriksaan relasional.</p>'; return; }
    checks = rel.checks || [];
    if (ds.kind === 'table') {
      h = '<div class="ph"><h3>Pemeriksaan konsistensi</h3><p>' + esc(rel.note) + ' · skor ' + (rel.score == null ? '–' : rel.score) + '/100</p></div>';
      if (!checks.length) h += '<p class="empty">Tidak ada kolom numerik yang dapat diuji hubungannya. Tabel hanya diuji Benford, model AI, dan integritas.</p>';
      else {
        h += '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Pemeriksaan</th><th>Aturan</th><th class="r">Dievaluasi</th><th class="r">Pelanggaran</th><th class="r">Skor</th><th>Hasil</th></tr></thead><tbody>';
        checks.forEach(function (ch) {
          var rule = ch.kind === 'balance' ? 'saldo berjalan pada kolom "' + ch.col + '"' : (ch.y ? ch.y + ' ÷ ' + ch.x : ch.expr);
          h += '<tr class="' + (ch.violations.length ? 'is-flag' : '') + '">' + td(KIND[ch.kind] || ch.kind, 'nowrap') + td(esc(rule)) + td(FX.num(ch.evaluated), 'r num') +
            td(FX.num(ch.violations.length) + ' (' + FX.pct(ch.rate, 1) + ')', 'r num') + td(ch.score, 'r num') + td(flagSev(ch.sev)) + '</tr>';
        });
        h += '</tbody></table></div>';
        checks.forEach(function (ch) {
          if (!ch.violations.length) return;
          var hasE = ch.violations[0].expect != null, hasR = ch.violations[0].ratio != null;
          h += '<h3 style="margin-top:16px">' + esc(KIND[ch.kind] || ch.kind) + ': ' + FX.num(ch.violations.length) + ' pelanggaran</h3>';
          if (hasR) h += '<p class="faint" style="font-size:12px;margin:4px 0 8px">Rasio umum (median) ' + FX.x(ch.med, 4) + '; batas simpangan ±' + FX.x(ch.band, 4) + '.</p>';
          h += '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Baris</th><th>Isi baris</th>' +
            (hasE ? '<th class="r">Harapan</th><th class="r">Terbaca</th>' : '') + (hasR ? '<th class="r">Rasio</th><th class="r">Rasio umum</th>' : '') +
            (ch.kind === 'tax' ? '<th class="r">Tarif</th>' : '') + '</tr></thead><tbody>';
          ch.violations.slice(0, 60).forEach(function (v) {
            h += '<tr class="is-flag">' + td('<button type="button" class="rowref" data-row="' + v.row + '">' + v.row + '</button>', 'nowrap') +
              td(esc(v.text)) + (hasE ? td(FX.num(v.expect, 2), 'r num') + td(FX.num(v.got, 2), 'r num') : '') +
              (hasR ? td(FX.x(v.ratio, 4), 'r num') + td(FX.x(ch.med, 4), 'r num') : '') + (ch.kind === 'tax' ? td(FX.pct(v.rate, 2), 'r num') : '') + '</tr>';
          });
          h += '</tbody></table></div>';
          if (ch.violations.length > 60) h += '<p class="faint" style="font-size:11px;margin-top:4px">… +' + FX.num(ch.violations.length - 60) + ' pelanggaran lain tidak ditampilkan</p>';
        });
      }
    } else {
      h = '<div class="ph"><h3>Pemeriksaan dokumen</h3><p>' + esc(rel.note) + ' · skor ' + (rel.score == null ? '–' : rel.score) + '/100</p></div>';
      if (!checks.length) h += '<p class="empty">Tidak ada total, pajak, atau kembalian yang dapat diperiksa pada dokumen ini.</p>';
      else {
        h += '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Hal.</th><th>Pemeriksaan</th><th>Tercetak / terhitung</th><th>Pembanding</th><th>Hasil</th></tr></thead><tbody>';
        checks.forEach(function (ch) {
          var a = '–', b = '–', extra = '';
          if (ch.kind === 'total') { a = 'Total ' + rup(ch.total); b = 'Jumlah ' + ch.items + ' rincian ' + rup(ch.computed); }
          else if (ch.kind === 'noTotal') { a = 'Tidak ada baris total'; b = 'Jumlah ' + ch.items + ' rincian ' + rup(ch.computed); }
          else if (ch.kind === 'change') { a = 'Kembalian ' + rup(ch.actual) + ' (bayar ' + rup(ch.paid) + ')'; b = 'Total ' + rup(ch.total) + ' → seharusnya ' + rup(ch.computed); }
          else if (ch.kind === 'tax') { a = 'Pajak ' + rup(ch.tax) + (ch.printed != null ? ' (tercetak ' + FX.pct(ch.printed, 0) + ')' : ''); b = 'Dasar ' + rup(ch.base) + ' → tarif ' + FX.pct(ch.rate, 2); }
          else if (ch.kind === 'taxprinted') { a = 'Tercetak ' + FX.pct(ch.printed, 0); b = 'Pajak ' + rup(ch.tax) + ' ÷ dasar ' + rup(ch.base) + ' = ' + FX.pct(ch.rate, 2); }
          else if (ch.kind === 'repeated') { a = ch.top.map(function (t) { return rup(t.v) + ' × ' + t.n; }).join('; '); b = 'Dari ' + FX.num(ch.total) + ' angka ≥ Rp 1.000'; }
          h += '<tr class="' + (ch.ok ? '' : 'is-flag') + '">' + td(ch.page, 'num') + td(KIND[ch.kind] || ch.kind) + td(esc(a)) + td(esc(b)) +
            td(flagSev(ch.ok ? 'pass' : (ch.kind === 'repeated' ? 'low' : (ch.kind === 'noTotal' || ch.kind === 'change' ? 'medium' : 'high')))) + '</tr>';
        });
        h += '</tbody></table></div>';
      }
    }
    $('#pane-chain').innerHTML = h;
  };

  /* ---------- panel model AI ---------- */
  UI.forestPane = function (res) {
    var f = res.forest, host = $('#forestTables'), h = '', i;
    $('#forestCount').textContent = f ? f.outliers.length : '–';
    if (!f) {
      host.innerHTML = '<p class="empty">Model AI tidak dijalankan. ' + esc((res.notes || []).join(' ')) + '</p>';
      return;
    }
    h = '<div class="det-stats">' + UI.chip('Pohon', f.trees) + UI.chip('ψ', f.psi) + UI.chip('Kedalaman', f.depth) + UI.chip('Ambang skor', FX.x(f.threshold, 3)) +
      UI.chip('Pencilan', FX.num(f.outliers.length) + ' (' + FX.pct(f.rate, 1) + ')', f.outliers.length ? 'chip-pink' : 'chip-em') +
      UI.chip('Skor rata-rata', FX.x(f.meanScore, 3)) + UI.chip('Tertinggi', FX.x(f.maxScore, 3)) + UI.chip('Sensitivitas', f.sens) + '</div>';
    if (!f.outliers.length) {
      host.innerHTML = h + '<p class="empty">Tidak ada catatan yang terisolasi di atas ambang ' + FX.x(f.threshold, 3) + ' dari ' + FX.num(f.n) + ' catatan.</p>';
      return;
    }
    h += '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Lokasi</th><th>Nilai</th><th class="r">Skor isolasi</th><th>Isi catatan</th></tr></thead><tbody>';
    for (i = 0; i < f.outliers.length && i < 80; i++) {
      var o = f.outliers[i];
      h += '<tr class="is-flag">' + td('<button type="button" class="rowref" data-row="' + (o.row != null ? o.row : '') + '" data-page="' + (o.page != null ? o.page : '') + '">' +
        (o.row != null ? 'Baris ' + o.row : 'Hal. ' + o.page) + '</button>', 'nowrap') + td(FX.num(o.v), 'num') +
        td(FX.x(o.score, 3), 'r num') + td(esc(o.text)) + '</tr>';
    }
    h += '</tbody></table></div>';
    if (f.outliers.length > 80) h += '<p class="faint" style="font-size:11px;margin-top:4px">… +' + FX.num(f.outliers.length - 80) + ' pencilan lain tidak ditampilkan</p>';
    host.innerHTML = h;
  };

  /* ---------- render lengkap satu hasil ---------- */
  UI.render = function (res, ds, meta) {
    var box = $('#results');
    UI.ctx = { res: res, ds: ds, meta: meta };
    UI.last = res;
    $('#cntFindings').textContent = res.counts.total;
    $('#gaugeLvl').textContent = res.levelLabel;
    $('#gaugeSub').textContent = res.levelNote;
    UI.gauge(res.score);
    UI.comps(res);
    UI.kpis(res, ds, meta);
    UI.filter = 'all';
    UI.findingsPane(res);
    UI.benfordPane(res);
    UI.chainPane(res, ds);
    UI.forestPane(res);
    FX.UI2.meta(res, ds, meta);
    FX.UI2.textPane(res, ds);
    FX.UI2.dataPane(res, ds);
    UI.scenes.benford.setModel(res.benford ? UI.barModel(res.benford) : null);
    UI.scenes.benford2.setModel(res.benford ? UI.barModel(res.benford) : null);
    UI.scenes.forest.setModel(UI.scatterModel(res.forest));
    $('#sceneState').textContent = ds.kind === 'doc' ? 'DOKUMEN · ' + FX.num(res.numbersTotal) + ' ANGKA' : 'TABEL · ' + FX.num(res.popCount) + ' ANGKA';
    $('#stateLabel').textContent = res.levelLabel;
    if (box.hidden) {
      box.hidden = false;
      box.classList.add('rise3d');
      UI.reveal(box);
    }
    UI.setTab('findings');
    ['benford', 'benford2', 'forest'].forEach(function (k) { var s = UI.scenes[k]; if (s) { s.resize(); s.kick(); } });
    box.scrollIntoView({ behavior: FX.reducedMotion ? 'auto' : 'smooth', block: 'start' });
  };
  FX.UI = UI;
})(window.FX);
