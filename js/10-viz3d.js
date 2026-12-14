/* Mesin 3D ringan (tanpa WebGL): kamera orbit + proyeksi perspektif.
   Dua jenis scene: 'bars' (batang Benford) dan 'scatter' (titik pencilan).
   Seret = memutar, gulir = zoom, diam = putar otomatis. */
(function (FX) {
  'use strict';
  var clamp = FX.clamp;

  function Scene(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.kind = opts.kind || 'bars';
    this.yaw0 = opts.yaw != null ? opts.yaw : -0.55;
    this.pitch0 = opts.pitch != null ? opts.pitch : 0.4;
    this.yaw = this.yaw0; this.pitch = this.pitch0;
    this.zoom = 1; this.dist = opts.dist || 11;
    this.model = null;
    this.beamOn = false; this.beamPhase = 0;
    this.hover = -1;
    this.tipEl = opts.tipEl || null;
    this.tipFn = opts.tip || null;
    this.auto = opts.auto !== false && !FX.reducedMotion;
    this.lastInput = 0;
    this.ptrs = new Map(); this.pinch0 = 0; this.zoom0 = 1;
    this.visible = true; this._raf = 0; this._last = 0; this._pts = [];
    this.w = 0; this.h = 0; this.dpr = 1;
    this._cy = 1; this._sy = 0; this._cp = 1; this._sp = 0; this._f = 100;
    this._cx = 0; this._cyy = 0;

    this.resize();
    var self = this;
    if (window.ResizeObserver) new ResizeObserver(function () { self.resize(); self.kick(); }).observe(canvas.parentElement || canvas);
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (e) { self.visible = !!(e[0] && e[0].isIntersecting); self.kick(); }, { threshold: 0.02 }).observe(canvas);
    }
    this._bind();
    document.addEventListener('visibilitychange', function () { self.kick(); });
    this.kick();
  }

  Scene.prototype.resize = function () {
    var box = this.canvas.parentElement || this.canvas;
    var w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.kick();
  };

  Scene.prototype.reset = function () {
    this.yaw = this.yaw0; this.pitch = this.pitch0; this.zoom = 1;
    this.lastInput = performance.now(); this.kick();
  };
  Scene.prototype.zoomBy = function (f) {
    this.zoom = clamp(this.zoom * f, 0.55, 3.2);
    this.lastInput = performance.now(); this.kick();
  };
  Scene.prototype.setModel = function (model) { this.model = model; this.hover = -1; this.kick(); };
  Scene.prototype.setBeam = function (on) { this.beamOn = !!on; this.kick(); };

  Scene.prototype.kick = function () {
    if (this._raf || !this.visible || document.hidden) return;
    this._last = performance.now();
    var self = this;
    this._raf = requestAnimationFrame(function (t) { self._frame(t); });
  };

  Scene.prototype._frame = function (t) {
    this._raf = 0;
    var dt = Math.min(0.05, (t - this._last) / 1000 || 0);
    this._last = t;
    var idle = performance.now() - this.lastInput > 2600;
    var anim = false;
    if (this.auto && idle) { this.yaw += dt * 0.2; anim = true; }
    if (this.beamOn && !FX.reducedMotion) { this.beamPhase += dt * 0.85; anim = true; }
    this.render();
    if (anim || this.ptrs.size) this.kick();
  };

  /* --- proyeksi --- */
  Scene.prototype.begin = function () {
    this._cy = Math.cos(this.yaw); this._sy = Math.sin(this.yaw);
    this._cp = Math.cos(this.pitch); this._sp = Math.sin(this.pitch);
    this._f = Math.min(this.w, this.h) * 0.95 * this.zoom;
    this._cx = this.w / 2; this._cyy = this.h * (this.kind === 'bars' ? 0.6 : 0.58);
  };
  Scene.prototype.proj = function (x, y, z) {
    var x1 = x * this._cy + z * this._sy, z1 = -x * this._sy + z * this._cy;
    var y1 = y * this._cp - z1 * this._sp, z2 = y * this._sp + z1 * this._cp;
    var d = this.dist + z2;
    if (d < 0.6) return null;
    return { x: this._cx + this._f * x1 / d, y: this._cyy - this._f * y1 / d, d: d };
  };
  /* z komponen normal dalam ruang kamera: > 0 berarti menghadap kamera */
  Scene.prototype.facing = function (nx, ny, nz) {
    var z1 = -nx * this._sy + nz * this._cy;
    return ny * this._sp + z1 * this._cp;
  };

  /* --- primitif --- */
  Scene.prototype.poly = function (pts, fill, stroke, lw) {
    var c = this.ctx, i, p, first = true, ok = true;
    c.beginPath();
    for (i = 0; i < pts.length; i++) {
      p = this.proj(pts[i][0], pts[i][1], pts[i][2]);
      if (!p) { ok = false; break; }
      if (first) { c.moveTo(p.x, p.y); first = false; } else c.lineTo(p.x, p.y);
    }
    if (!ok) return;
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1; c.stroke(); }
  };
  Scene.prototype.seg = function (a, b, color, lw) {
    var p = this.proj(a[0], a[1], a[2]), q = this.proj(b[0], b[1], b[2]);
    if (!p || !q) return;
    var c = this.ctx;
    c.strokeStyle = color; c.lineWidth = lw || 1;
    c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke();
  };
  Scene.prototype.txt = function (s, x, y, z, size, color, align) {
    var p = this.proj(x, y, z);
    if (!p) return;
    var c = this.ctx;
    var k = clamp(this.zoom * this.dist / p.d, 0.5, 2.4);
    c.font = '600 ' + (size * k).toFixed(1) + 'px ' + FX_FONT_MONO;
    c.fillStyle = color; c.textAlign = align || 'center'; c.textBaseline = 'middle';
    c.fillText(s, p.x, p.y);
  };
  var FX_FONT_MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

  /* kotak: pusat (cx, cz), setengah lebar hw, setengah dalam hd, tinggi h */
  Scene.prototype.box = function (cx, cz, hw, hd, h, hue, sat, light, alpha, ghost) {
    var x0 = cx - hw, x1 = cx + hw, z0 = cz - hd, z1 = cz + hd;
    var faces = [
      [[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]],
      [[x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]],
      [[x0, 0, z0], [x1, 0, z0], [x1, h, z0], [x0, h, z0]],
      [[x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]],
      [[x1, 0, z0], [x1, 0, z1], [x1, h, z1], [x1, h, z0]]
    ];
    var norm = [[0, 1, 0], [0, 0, 1], [0, 0, -1], [-1, 0, 0], [1, 0, 0]];
    var L = [0.45, 0.8, 0.5], Ln = Math.sqrt(0.45 * 0.45 + 0.8 * 0.8 + 0.25);
    var i, n, dot, shade;
    for (i = 0; i < 5; i++) {
      n = norm[i];
      if (this.facing(n[0], n[1], n[2]) <= 0) continue;
      dot = (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / Ln;
      shade = 0.34 + 0.66 * Math.max(0, dot);
      if (ghost) {
        this.poly(faces[i], 'hsla(' + hue + ',' + sat + '%,' + (light * shade) + '%,' + (alpha * 0.16) + ')', 'hsla(' + hue + ',' + sat + '%,' + Math.min(92, light + 22) + '%,' + alpha + ')', 1);
      } else {
        this.poly(faces[i], 'hsl(' + hue + ',' + sat + '%,' + (light * shade) + '%)');
      }
    }
  };

  Scene.prototype.grid = function (x0, x1, dx, z0, z1, dz, color) {
    var x, z;
    for (x = x0; x <= x1 + 1e-6; x += dx) this.seg([x, 0, z0], [x, 0, z1], color, 1);
    for (z = z0; z <= z1 + 1e-6; z += dz) this.seg([x0, 0, z], [x1, 0, z], color, 1);
  };

  /* --- render --- */
  Scene.prototype.render = function () {
    var c = this.ctx, W = this.w, H = this.h;
    if (!W || !H) return;
    this.begin();
    c.clearRect(0, 0, W, H);
    this._pts = [];
    if (this.kind === 'bars') this.drawBars(); else this.drawScatter();
  };

  Scene.prototype.drawBars = function () {
    var c = this.ctx, m = this.model, i, p, b, x, h1, h2, live;
    var PITCH = 1.08, H = 8.6;
    this.grid(-5.4, 5.4, 1.08, -1.5, 1.5, 0.75, 'rgba(34,211,238,.16)');
    var list = [];
    for (i = 0; i < 9; i++) {
      x = (i - 4) * PITCH;
      p = this.proj(x, 0.9, 0);
      if (p) list.push({ i: i, x: x, d: p.d });
    }
    list.sort(function (a, b) { return b.d - a.d; });
    var HUE_OK = 189, HUE_BAD = 337, HUE_ID = 190;
    for (var k = 0; k < list.length; k++) {
      b = list[k];
      var dg = m && m.digits ? m.digits[b.i] : null;
      var exp = dg ? dg.exp : Math.log10(1 + 1 / (b.i + 1));
      var act = dg && dg.act != null ? dg.act : null;
      var live = !!(m && m.live);
      h1 = H * exp;
      x = b.x;
      // harapan: rangka tipis saat ada data, batang solid cyan saat pracitra
      if (live) this.box(x - 0.26, 0, 0.19, 0.19, h1, HUE_ID, 25, 62, 0.55, true);
      else this.box(x, 0, 0.3, 0.3, h1, HUE_OK, 80, 56, 1, false);
      if (live && act != null) {
        h2 = H * act;
        var bad = dg.bad;
        var sel = this.hover === b.i;
        this.box(x + 0.26, 0, 0.19, 0.19, h2, bad ? HUE_BAD : HUE_OK, bad ? 92 : 78, sel ? 68 : 54, 1, false);
      }
      var mid = this.proj(x, Math.max(h1, act != null ? H * act : 0) * 0.5, 0);
      if (mid) this._pts[b.i] = mid;
      this.txt(String(b.i + 1), x, 0, 0.95, 13, this.hover === b.i ? '#f1f5f9' : '#7dd3fc');
      if (live && act != null) this.txt(FX.pct(act, 1), x + 0.26, H * act + 0.28, 0, 10, bad ? '#fb7185' : '#a5f3fc');
    }
    if (this.beamOn) {
      var yb = 0.2 + 1.3 * (0.5 + 0.5 * Math.sin(this.beamPhase));
      this.poly([[-5.4, yb, -0.95], [5.4, yb, -0.95], [5.4, yb, 1.15], [-5.4, yb, 1.15]], 'rgba(34,211,238,.10)');
      this.seg([-5.4, yb, 1.15], [5.4, yb, 1.15], 'rgba(103,232,249,.75)', 1.5);
    }
  };

  Scene.prototype.drawScatter = function () {
    var c = this.ctx, m = this.model;
    if (!m || !m.points || !m.points.length) {
      this.grid(-4.5, 4.5, 1.5, -1.8, 1.8, 0.9, 'rgba(34,211,238,.10)');
      this.txt('TIDAK ADA CATATAN UNTUK MODEL AI', 0, 1.4, 0, 15, '#64748b', 'center');
      this.txt('perlu minimal 30 catatan dengan lebih dari satu fitur', 0, 0.6, 0, 11, '#475569', 'center');
      return;
    }
    var i, p, pt;
    this.grid(-4.5, 4.5, 1.5, -1.8, 1.8, 0.9, 'rgba(34,211,238,.16)');
    // sumbu
    this.seg([-4.6, 0, 2.0], [4.6, 0, 2.0], 'rgba(125,211,252,.45)', 1);
    this.seg([-4.6, 0, 2.0], [-4.6, 3.8, 2.0], 'rgba(125,211,252,.45)', 1);
    this.seg([-4.6, 0, -2.0], [-4.6, 0, 2.0], 'rgba(125,211,252,.45)', 1);
    this.txt('URUTAN WAKTU / BARIS  \u25B6', 3.3, -0.2, 2.35, 10, '#7dd3fc', 'right');
    this.txt('NILAI (LOG)', -4.6, 4.1, 2.0, 10, '#7dd3fc', 'left');
    this.txt('SKOR ISOLASI \u25B6', -4.9, -0.2, -1.9, 10, '#7dd3fc', 'center');
    // bidang ambang
    if (m.thrZ != null) {
      var tz = m.thrZ;
      this.poly([[-4.5, 0, tz], [4.5, 0, tz], [4.5, 3.6, tz], [-4.5, 3.6, tz]], 'rgba(255,45,120,.06)', 'rgba(255,45,120,.35)', 1);
      this.txt('AMBANG', 4.5, 3.6 + 0.2, tz, 9, '#fb7185', 'right');
    }
    var pts = m.points || [], order = [];
    for (i = 0; i < pts.length; i++) {
      p = this.proj(pts[i].x, pts[i].y, pts[i].z);
      if (!p) continue;
      p.i = i; order.push(p);
    }
    order.sort(function (a, b) { return b.d - a.d; });
    this._pts = order;
    for (i = 0; i < order.length; i++) {
      p = order[i]; pt = pts[p.i];
      var k = this.zoom * this.dist / p.d;
      var sel = this.hover === p.i;
      var r = (pt.big ? 4.2 : 2.3) * k * (pt.big ? 1.25 : 1) * (sel ? 1.6 : 1);
      c.beginPath(); c.arc(p.x, p.y, r, 0, 6.2832);
      c.fillStyle = pt.big ? 'rgba(251,113,133,' + (sel ? 1 : 0.92) + ')' : 'rgba(148,163,184,' + (sel ? 0.95 : 0.5) + ')';
      c.fill();
    }
  };

  /* --- masukan --- */
  Scene.prototype._bind = function () {
    var self = this, cv = this.canvas;
    cv.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      self.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      cv.classList.add('grabbing');
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
      self.lastInput = performance.now();
      self._pinch();
      self.kick();
    });
    cv.addEventListener('pointermove', function (e) {
      if (self.ptrs.has(e.pointerId)) {
        var prev = self.ptrs.get(e.pointerId);
        if (self.ptrs.size === 1) {
          self.yaw += (e.clientX - prev.x) * 0.0085;
          self.pitch = clamp(self.pitch + (e.clientY - prev.y) * 0.0065, 0.06, 1.25);
        }
        self.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (self.ptrs.size === 2) {
          var d = self._pdist();
          if (self.pinch0 > 0) self.zoom = clamp(self.zoom0 * d / self.pinch0, 0.55, 3.2);
        }
        self.lastInput = performance.now();
        self.hideTip();
        self.kick();
      } else if (e.pointerType === 'mouse') {
        self._pick(e);
      }
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) {
      cv.addEventListener(ev, function (e) { self.ptrs.delete(e.pointerId); self._pinch(); if (!self.ptrs.size) cv.classList.remove('grabbing'); });
    });
    cv.addEventListener('pointerleave', function () { self.hover = -1; self.hideTip(); self.kick(); });
    cv.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.zoomBy(Math.exp(-e.deltaY * 0.0014));
    }, { passive: false });
  };
  Scene.prototype._pdist = function () {
    var a = [];
    this.ptrs.forEach(function (p) { a.push(p); });
    return a.length === 2 ? Math.max(20, Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y)) : 0;
  };
  Scene.prototype._pinch = function () {
    if (this.ptrs.size === 2) { this.pinch0 = this._pdist(); this.zoom0 = this.zoom; }
    else this.pinch0 = 0;
  };
  Scene.prototype._rect = function () { return this.canvas.getBoundingClientRect(); };
  Scene.prototype._pick = function (e) {
    if (!this.model) return;
    var r = this._rect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    var best = -1, bd = 26, i, p;
    if (this.kind === 'bars') {
      for (i = 0; i < 9; i++) {
        p = this._pts[i]; if (!p) continue;
        var d = Math.abs(p.x - mx);
        if (d < bd) { bd = d; best = i; }
      }
    } else {
      for (i = 0; i < this._pts.length; i++) {
        p = this._pts[i];
        var dd = Math.hypot(p.x - mx, p.y - my);
        if (dd < bd) { bd = dd; best = p.i; }
      }
    }
    if (best !== this.hover) { this.hover = best; this.kick(); }
    if (best >= 0 && this.tipEl && this.tipFn) {
      var html = this.tipFn(best);
      var q = this.kind === 'bars' ? this._pts[best] : this._pts.filter(function (p) { return p.i === best; })[0];
      if (html && q) {
        this.tipEl.innerHTML = html; this.tipEl.hidden = false;
        this.tipEl.style.left = q.x + 'px'; this.tipEl.style.top = q.y + 'px';
        return;
      }
    }
    this.hideTip();
  };
  Scene.prototype.hideTip = function () { if (this.tipEl) this.tipEl.hidden = true; };

  /* Potongan statis untuk laporan PDF (latar gelap) */
  Scene.prototype.snapshot = function (W, H, yaw, pitch, zoom) {
    var tmp = document.createElement('canvas');
    tmp.width = W; tmp.height = H;
    var keep = { ctx: this.ctx, w: this.w, h: this.h, yaw: this.yaw, pitch: this.pitch, zoom: this.zoom, hover: this.hover };
    this.ctx = tmp.getContext('2d'); this.w = W; this.h = H;
    if (yaw != null) this.yaw = yaw;
    if (pitch != null) this.pitch = pitch;
    this.zoom = zoom || 1; this.hover = -1;
    this.ctx.fillStyle = '#0a1526';
    this.ctx.fillRect(0, 0, W, H);
    this.render();
    this.ctx = keep.ctx; this.w = keep.w; this.h = keep.h; this.yaw = keep.yaw; this.pitch = keep.pitch; this.zoom = keep.zoom; this.hover = keep.hover;
    return tmp;
  };

  FX.Scene = Scene;
})(window.FX);
