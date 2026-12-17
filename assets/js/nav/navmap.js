/* THE 213 nav map renderer (canvas 2D). World = game coords (x east, y north), metres. */
(function () {
  const NAV = (window.NAV = window.NAV || {});

  const THEMES = (NAV.THEMES = {
    gmaps: {
      bg: '#eceef1', ghostA: 0.5, green: '#c3e8cb', greenText: '#137333', rail: '#bfc4ca', railW: 2, railDash: [7, 5],
      road: [
        { f: '#ffffff', c: '#dcdfe3', w: 5 },
        { f: '#ffffff', c: '#d5d9de', w: 9 },
        { f: '#ffffff', c: '#d0d4d9', w: 11 },
        { f: '#ffffff', c: '#cbd0d6', w: 14 },
        { f: '#ffffff', c: '#c6cbd2', w: 11 },
      ],
      casePx: 1.1,
      label: { font: '500 11px Roboto, "Google Sans", Arial', big: '500 12px Roboto, "Google Sans", Arial', fill: '#5f6368', halo: '#ffffff', haloW: 3.2 },
      route: { fill: '#4b8bf5', edge: '#1f5fc6', w: 9, ew: 1.6, slow: '#f29900', jam: '#e94235', stop: '#a50e0e' },
      traffic: { 2: '#f29900', 3: '#e94235', 4: '#a50e0e' },
      trafficW: 4,
      dest: 'gpin',
    },
    waze: {
      bg: '#eef0f2', ghostA: 0.45, green: '#cdeccb', greenText: '#4a8a4a', rail: '#c4c8cc', railW: 2, railDash: [6, 5],
      road: [
        { f: '#ffffff', c: '#d3d8de', w: 5 },
        { f: '#ffffff', c: '#c2c8cf', w: 9 },
        { f: '#ffffff', c: '#bcc3ca', w: 11 },
        { f: '#ffffff', c: '#b5bcc4', w: 14 },
        { f: '#ffffff', c: '#adb5be', w: 11 },
      ],
      casePx: 1.4,
      label: { font: '500 11px Rubik, "Segoe UI", Arial', big: '500 12px Rubik, "Segoe UI", Arial', fill: '#7a828b', halo: '#ffffff', haloW: 3 },
      route: { fill: '#8a46f6', edge: '#5b1fc4', w: 10, ew: 1.6 },
      traffic: { 2: '#ff9a2e', 3: '#f24f4f', 4: '#b0252f' },
      trafficW: 6,
      dest: 'wflag',
    },
    p1: {
      bg: '#e8e4db', ghostA: 0.55, green: '#c6dba6', greenText: '#4f6b2c', rail: '#a3a09a', railW: 1.6, railDash: [5, 4],
      road: [
        { f: '#ffffff', c: '#d1cbc0', w: 4 },
        { f: '#ffffff', c: '#cdc6b9', w: 8 },
        { f: '#ffffff', c: '#c8c0b2', w: 10 },
        { f: '#fdf8c9', c: '#d6c98a', w: 12 },
        { f: '#fbf3a0', c: '#d2bf6a', w: 10 },
      ],
      casePx: 1,
      label: { font: '11px "Segoe UI", Arial', big: '11px "Segoe UI", Arial', fill: '#3a3a3a', halo: null },
      route: { fill: 'rgba(246,168,33,0.88)', edge: null, w: 7, ew: 0 },
      traffic: { 2: '#f08c00', 3: '#d93025', 4: '#8c1a12' },
      trafficW: 3,
      dest: 'rpin',
    },
  });

  const imgCache = new Map();
  NAV.img = function (svg) {
    if (imgCache.has(svg)) return imgCache.get(svg);
    const im = new Image();
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    imgCache.set(svg, im);
    return im;
  };
  NAV.imgReady = () => Promise.all([...imgCache.values()].map((im) => (im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; }))));

  function bboxOf(pts) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const p of pts) { if (p[0] < a) a = p[0]; if (p[1] < b) b = p[1]; if (p[0] > c) c = p[0]; if (p[1] > d) d = p[1]; }
    return [a, b, c, d];
  }

  // same-name road pieces joined end to end, so long names get room for a label
  function labelChains(D) {
    const out = [];
    const byName = new Map();
    D.roads.forEach((r) => { if (r.n && r.c > 0) { if (!byName.has(r.n)) byName.set(r.n, []); byName.get(r.n).push(r); } });
    for (const [n, rs] of byName) {
      const at = new Map();
      rs.forEach((r) => [r.a, r.b].forEach((k) => { if (!at.has(k)) at.set(k, []); at.get(k).push(r); }));
      const used = new Set();
      const walk = (node, from) => { // follow the street through nodes where it simply continues
        const seq = [];
        let cur = node, prev = from;
        for (;;) {
          const nx = (at.get(cur) || []).filter((r) => r !== prev && !used.has(r));
          if (nx.length !== 1 || (at.get(cur) || []).length > 2) break;
          const r = nx[0];
          used.add(r);
          const fwd = r.a === cur;
          seq.push(fwd ? r.p : r.p.slice().reverse());
          prev = r;
          cur = fwd ? r.b : r.a;
        }
        return seq;
      };
      for (const r of rs) {
        if (used.has(r)) continue;
        used.add(r);
        const ahead = walk(r.b, r), back = walk(r.a, r);
        let pts = back.reverse().map((p) => p.slice().reverse()).flat();
        pts = pts.concat(pts.length ? r.p.slice(1) : r.p);
        for (const p of ahead) pts = pts.concat(p.slice(1));
        out.push({ n, c: r.c, p: pts, bb: bboxOf(pts), len: pts.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) : 0), 0) });
      }
    }
    return out;
  }

  class NavMap {
    constructor(canvas, theme) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.theme = theme;
      this.T = THEMES[theme];
      const D = NAV.data();
      if (!D._bb) {
        D.roads.forEach((r) => (r.bb = bboxOf(r.p)));
        D.ghostBB = D.ghost.map(bboxOf);
        D.green.forEach((g) => (g.bb = bboxOf(g.p)));
        D.labelLines = labelChains(D);
        D._bb = true;
      }
    }
    resize(w, h, dpr) {
      this.w = w; this.h = h; this.dpr = dpr || 1;
      this.cv.width = Math.round(w * this.dpr);
      this.cv.height = Math.round(h * this.dpr);
    }
    // world -> screen (css px)
    toScreen(x, y) {
      const v = this.v, dx = x - v.x, dy = y - v.y;
      const rx = dx * v.cos - dy * v.sin, ry = dx * v.sin + dy * v.cos;
      return [v.cx + rx * v.s, v.cy - ry * v.s];
    }
    setView(x, y, rotDeg, s, ax, ay) {
      const a = (-rotDeg * Math.PI) / 180;
      this.v = { x, y, s, rot: rotDeg, cos: Math.cos(a), sin: Math.sin(a), cx: this.w * (ax == null ? 0.5 : ax), cy: this.h * (ay == null ? 0.5 : ay) };
      const R = Math.hypot(this.w, this.h) / s;
      this.vb = [x - R, y - R, x + R, y + R];
    }
    vis(bb) { const v = this.vb; return !(bb[2] < v[0] || bb[0] > v[2] || bb[3] < v[1] || bb[1] > v[3]); }

    worldTf() {
      const c = this.ctx, v = this.v, d = this.dpr;
      c.setTransform(d, 0, 0, d, 0, 0);
      c.translate(v.cx, v.cy);
      c.scale(v.s, -v.s);
      c.rotate(-Math.atan2(v.sin, v.cos) * -1);
      c.translate(-v.x, -v.y);
    }
    screenTf() { this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); }

    path(pts) {
      const c = this.ctx;
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    }

    draw(st) {
      const D = NAV.data(), T = this.T, c = this.ctx, v = this.v;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = T.bg;
      c.fillRect(0, 0, this.cv.width, this.cv.height);
      this.worldTf();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      const px = 1 / v.s;

      // parks
      c.fillStyle = T.green;
      for (const g of D.green) if (this.vis(g.bb)) { this.path(g.p); c.closePath(); c.fill(); }
      // rail
      c.strokeStyle = T.rail; c.lineWidth = T.railW * px; c.setLineDash(T.railDash.map((q) => q * px));
      for (const r of D.rail) { this.path(r); c.stroke(); }
      c.setLineDash([]);

      // ghost roads (outside the built map)
      c.globalAlpha = T.ghostA;
      const gr = T.road[1];
      c.strokeStyle = gr.c; c.lineWidth = gr.w + 2 * T.casePx * px;
      D.ghost.forEach((g, i) => { if (this.vis(D.ghostBB[i])) { this.path(g); c.stroke(); } });
      c.strokeStyle = gr.f; c.lineWidth = gr.w;
      D.ghost.forEach((g, i) => { if (this.vis(D.ghostBB[i])) { this.path(g); c.stroke(); } });
      c.globalAlpha = 1;

      // roads: casing then fill, small classes first
      const vis = D.roads.filter((r) => this.vis(r.bb)).sort((a, b) => a.c - b.c);
      for (const r of vis) { const s = T.road[r.c]; c.strokeStyle = s.c; c.lineWidth = s.w + 2 * T.casePx * px; this.path(r.p); c.stroke(); }
      for (const r of vis) { const s = T.road[r.c]; c.strokeStyle = s.f; c.lineWidth = s.w; this.path(r.p); c.stroke(); }

      // traffic
      const tr = st.traffic || {};
      for (const r of vis) {
        const lv = tr[r.i];
        if (!lv || lv < 2 || !T.traffic[lv]) continue;
        if (st.routeRoads && st.routeRoads.has(r.i)) continue;
        if (this.theme === 'waze') { c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = (T.trafficW + 2) * px; this.path(r.p); c.stroke(); }
        c.strokeStyle = T.traffic[lv]; c.lineWidth = T.trafficW * px; this.path(r.p); c.stroke();
      }

      // route (from the car onward)
      if (st.route) this.drawRoute(st);

      this.screenTf();
      this.drawLabels(st, vis);
      if (st.route && st.nextMan && this.theme !== 'p1') this.drawTurnArrow(st);
      if (st.reports) this.drawReports(st.reports);
      if (st.route) this.drawDest(st.route.dest);
      if (st.car) this.drawCar(st);
    }

    drawRoute(st) {
      const c = this.ctx, T = this.T, px = 1 / this.v.s, R = st.route;
      const start = st.prog ? st.prog.idx : 0;
      const pts = [st.prog ? [st.car.x, st.car.y] : R.pts[0]].concat(R.pts.slice(start + 1));
      if (T.route.edge) { c.strokeStyle = T.route.edge; c.lineWidth = (T.route.w + 2 * T.route.ew) * px; this.path(pts); c.stroke(); }
      c.strokeStyle = T.route.fill; c.lineWidth = T.route.w * px; this.path(pts); c.stroke();
      // traffic along the route (Google / Waze colour the route itself)
      if (st.traffic && this.theme !== 'p1') {
        const D = NAV.data();
        let k = 0;
        for (const leg of R.legs) {
          const lv = st.traffic[leg.r];
          const r = D.roads[leg.r];
          const n = Math.abs(leg.s1 - leg.s0);
          if (lv >= 2 && n > 1) {
            const col = this.theme === 'gmaps' ? (lv === 2 ? T.route.slow : lv === 3 ? T.route.jam : T.route.stop) : T.traffic[lv];
            // points of this leg
            const fwd = leg.s1 >= leg.s0;
            const sub = [];
            const lo = Math.min(leg.s0, leg.s1), hi = Math.max(leg.s0, leg.s1);
            for (let i = 0; i < r.p.length; i++) if (r.cum[i] >= lo - 0.01 && r.cum[i] <= hi + 0.01) sub.push(r.p[i]);
            if (!fwd) sub.reverse();
            if (sub.length >= 2) {
              if (this.theme === 'waze') { c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = (T.route.w * 0.55 + 2) * px; this.path(sub); c.stroke(); }
              c.strokeStyle = col; c.lineWidth = (this.theme === 'waze' ? T.route.w * 0.55 : T.route.w) * px; this.path(sub); c.stroke();
            }
          }
          k++;
        }
      }
    }

    drawTurnArrow(st) {
      const R = st.route, m = st.nextMan, c = this.ctx;
      if (!m || m.type === 'arrive' || m.type === 'straight') return;
      // route points from m.at-22 to m.at+16
      const pts = [];
      const a0 = m.at - 22, a1 = m.at + 16;
      const P = (s) => {
        let k = 0;
        while (k < R.cum.length - 2 && R.cum[k + 1] < s) k++;
        const t = (s - R.cum[k]) / (R.cum[k + 1] - R.cum[k] || 1);
        return [R.pts[k][0] + (R.pts[k + 1][0] - R.pts[k][0]) * t, R.pts[k][1] + (R.pts[k + 1][1] - R.pts[k][1]) * t];
      };
      pts.push(P(a0));
      for (let k = 0; k < R.pts.length; k++) if (R.cum[k] > a0 && R.cum[k] < a1) pts.push(R.pts[k]);
      pts.push(P(a1));
      const sp = pts.map((p) => this.toScreen(p[0], p[1]));
      const n = sp.length, e = sp[n - 1], b = sp[n - 2];
      const ang = Math.atan2(e[1] - b[1], e[0] - b[0]);
      const col = this.theme === 'waze' ? '#ffffff' : '#ffffff';
      const edge = this.theme === 'waze' ? '#5b1fc4' : '#1f5fc6';
      const stroke = (w, s) => {
        c.lineCap = 'butt'; c.lineJoin = 'round';
        c.strokeStyle = s; c.lineWidth = w;
        c.beginPath(); c.moveTo(sp[0][0], sp[0][1]);
        for (let i = 1; i < n; i++) c.lineTo(sp[i][0], sp[i][1]);
        c.stroke();
      };
      stroke(5.5, edge);
      stroke(3.4, col);
      const head = (sz, fill) => {
        c.fillStyle = fill;
        c.beginPath();
        c.moveTo(e[0] + Math.cos(ang) * sz, e[1] + Math.sin(ang) * sz);
        c.lineTo(e[0] + Math.cos(ang + 2.2) * sz, e[1] + Math.sin(ang + 2.2) * sz);
        c.lineTo(e[0] + Math.cos(ang - 2.2) * sz, e[1] + Math.sin(ang - 2.2) * sz);
        c.closePath(); c.fill();
      };
      head(9, edge);
      head(7, col);
      c.lineCap = 'round';
    }

    drawLabels(st, vis) {
      const c = this.ctx, T = this.T, L = T.label;
      const placed = (st.avoid || []).slice(); // screen boxes covered by the app's own buttons / panels
      const keep = (x, y, l, t, r, b) => placed.push([x - l, y - t, x + r, y + b]);
      for (const q of st.reports || []) { const p = this.toScreen(q.x, q.y); keep(p[0], p[1], 20, 46, 20, 8); }
      if (st.route) { const p = this.toScreen(st.route.dest[0], st.route.dest[1]); keep(p[0], p[1], 16, 40, 16, 6); }
      if (st.route && st.nextMan && this.theme !== 'p1') {
        const R = st.route, m = st.nextMan;
        let k = 0;
        while (k < R.cum.length - 2 && R.cum[k + 1] < m.at) k++;
        const p = this.toScreen(R.pts[k + 1][0], R.pts[k + 1][1]);
        if (R.cum[k + 1] - m.at > 1) { const q = this.toScreen(R.pts[k][0], R.pts[k][1]); p[0] = q[0]; p[1] = q[1]; }
        keep(p[0], p[1], 34, 34, 34, 34);
      }
      const byName = new Map();
      const W = this.w, H = this.h, sc = this.v.s;
      const carS = st.car ? this.toScreen(st.car.x, st.car.y) : null;
      const lines = (NAV.data().labelLines || vis).filter((r) => r.n && r.c > 0 && this.vis(r.bb)).sort((a, b) => b.c - a.c || b.len - a.len);
      const hit = (bx) => placed.some((q) => !(bx[2] < q[0] || bx[0] > q[2] || bx[3] < q[1] || bx[1] > q[3]));
      // labels sit at fixed spots along each street (world metres), so they stay put while the map moves
      const LADDER = [80, 120, 160, 240, 320, 480, 640, 960, 1280, 1920, 2560, 3840];
      const spacing = LADDER.find((q) => q * sc >= 300) || 3840;
      if (!this._tw) this._tw = new Map();
      for (const r of lines) {
        const name = r.n;
        const font = r.c >= 3 ? L.big : L.font;
        c.font = font;
        const key = font + '|' + name;
        let tw = this._tw.get(key);
        if (tw == null) { tw = c.measureText(name).width + 10; this._tw.set(key, tw); }
        if (!r.cum) { r.cum = [0]; for (let i = 1; i < r.p.length; i++) r.cum.push(r.cum[i - 1] + Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1])); }
        const cum = r.cum, tot = r.len, hw = tw / 2 / sc;
        if (tot < 2 * hw + 8 / sc) continue;
        const atW = (s) => {
          let lo = 0, hi = cum.length - 1;
          while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
          const t = (s - cum[lo]) / (cum[hi] - cum[lo] || 1);
          return this.toScreen(r.p[lo][0] + (r.p[hi][0] - r.p[lo][0]) * t, r.p[lo][1] + (r.p[hi][1] - r.p[lo][1]) * t);
        };
        const step = Math.min(spacing, tot);
        const anchors = [];
        if (tot < spacing) anchors.push(tot / 2);
        else for (let a = spacing / 2; a < tot; a += spacing) anchors.push(a);
        for (const a0 of anchors) {
         for (const f of [0, 0.22, -0.22]) {
          const s = a0 + f * step;
          if (s - hw < 4 / sc || s + hw > tot - 4 / sc) continue;
          const pm = atW(s);
          if (pm[0] < -40 || pm[0] > W + 40 || pm[1] < -40 || pm[1] > H + 40) break;
          const p0 = atW(s - hw), p1 = atW(s + hw);
          // straight enough?
          let bend = 0;
          for (let i = 0; i < cum.length; i++) {
            if (cum[i] <= s - hw || cum[i] >= s + hw) continue;
            const q = this.toScreen(r.p[i][0], r.p[i][1]);
            const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
            const d = Math.abs((q[0] - p0[0]) * dy - (q[1] - p0[1]) * dx) / (Math.hypot(dx, dy) || 1);
            bend = Math.max(bend, d);
          }
          if (bend > 3) continue;
          if (pm[0] < 14 || pm[0] > W - 14 || pm[1] < 14 || pm[1] > H - 14) continue;
          if (carS && Math.hypot(pm[0] - carS[0], pm[1] - carS[1]) < 46) continue;
          const same = byName.get(name) || [];
          if (same.some((q) => Math.hypot(q[0] - pm[0], q[1] - pm[1]) < 230)) continue;
          let ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
          if (ang > Math.PI / 2) ang -= Math.PI;
          if (ang < -Math.PI / 2) ang += Math.PI;
          const hx = tw / 2, hh = 7;
          const ca = Math.abs(Math.cos(ang)), sa = Math.abs(Math.sin(ang));
          const ex = hx * ca + hh * sa, ey = hx * sa + hh * ca;
          const bx = [pm[0] - ex, pm[1] - ey, pm[0] + ex, pm[1] + ey];
          if (bx[0] < 3 || bx[2] > W - 3 || bx[1] < 3 || bx[3] > H - 3) continue;
          if (hit(bx)) continue;
          placed.push(bx);
          same.push(pm);
          byName.set(name, same);
          c.save();
          c.translate(pm[0], pm[1]);
          c.rotate(ang);
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          if (L.halo) { c.strokeStyle = L.halo; c.lineWidth = L.haloW; c.lineJoin = 'round'; c.strokeText(name, 0, 0.5); }
          c.fillStyle = L.fill;
          c.fillText(name, 0, 0.5);
          c.restore();
          break;
         }
        }
      }
      // park names
      c.font = (this.theme === 'p1' ? 'italic 10px "Segoe UI", Arial' : '500 10.5px Roboto, Rubik, Arial');
      c.textAlign = 'center';
      for (const g of NAV.data().green) {
        if (!g.n || !this.vis(g.bb)) continue;
        const cx = (g.bb[0] + g.bb[2]) / 2, cy = (g.bb[1] + g.bb[3]) / 2;
        const p = this.toScreen(cx, cy);
        const tw = c.measureText(g.n).width;
        const bx = [p[0] - tw / 2, p[1] - 7, p[0] + tw / 2, p[1] + 7];
        if (p[0] < 30 || p[0] > W - 30 || p[1] < 20 || p[1] > H - 20 || hit(bx)) continue;
        if ((g.bb[2] - g.bb[0]) * this.v.s < tw * 0.6) continue;
        placed.push(bx);
        if (this.theme !== 'p1') { c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeText(g.n, p[0], p[1]); }
        c.fillStyle = this.T.greenText;
        c.fillText(g.n, p[0], p[1]);
      }
    }

    drawReports(list) {
      const c = this.ctx;
      for (const r of list) {
        const p = this.toScreen(r.x, r.y);
        if (p[0] < -20 || p[0] > this.w + 20 || p[1] < -20 || p[1] > this.h + 20) continue;
        if (this.theme === 'waze') {
          const im = NAV.img(NAV.ICON.wzPin(r.kind));
          c.drawImage(im, p[0] - 14, p[1] - 33, 28, 33);
        }
      }
    }

    drawDest(d) {
      const c = this.ctx, p = this.toScreen(d[0], d[1]);
      if (this.T.dest === 'gpin') {
        c.drawImage(NAV.img('<svg viewBox="0 0 24 34" xmlns="http://www.w3.org/2000/svg"><path d="M12 33 C12 33 1.5 20 1.5 12 A10.5 10.5 0 0 1 22.5 12 C22.5 20 12 33 12 33 Z" fill="#ea4335" stroke="#b31412" stroke-width="1.2"/><circle cx="12" cy="12" r="4" fill="#b31412"/></svg>'), p[0] - 12, p[1] - 33, 24, 34);
      } else if (this.T.dest === 'wflag') {
        c.drawImage(NAV.img('<svg viewBox="0 0 30 40" xmlns="http://www.w3.org/2000/svg"><ellipse cx="15" cy="37" rx="7" ry="2.5" fill="rgba(0,0,0,.25)"/><path d="M15 37 V6" stroke="#222" stroke-width="2.4" stroke-linecap="round"/><path d="M16 5 H28 V17 H16 Z" fill="#fff" stroke="#222" stroke-width="1.4"/><path d="M16 5h4v4h-4zM24 5h4v4h-4zM20 9h4v4h-4zM16 13h4v4h-4zM24 13h4v4h-4z" fill="#222"/></svg>'), p[0] - 15, p[1] - 38, 30, 40);
      } else {
        c.drawImage(NAV.img('<svg viewBox="0 0 22 30" xmlns="http://www.w3.org/2000/svg"><path d="M11 29 C11 29 1 17.5 1 10.5 A10 10 0 0 1 21 10.5 C21 17.5 11 29 11 29 Z" fill="#e53935"/><circle cx="11" cy="10.5" r="3.6" fill="#fff"/></svg>'), p[0] - 9, p[1] - 25, 18, 25);
      }
    }

    drawCar(st) {
      const c = this.ctx, car = st.car;
      const p = this.toScreen(car.x, car.y);
      const rel = ((car.h - this.v.rot) * Math.PI) / 180; // screen rotation (GTA heading is CCW)
      c.save();
      c.translate(p[0], p[1]);
      if (this.theme === 'gmaps') {
        c.shadowColor = 'rgba(0,0,0,0.28)'; c.shadowBlur = 8; c.shadowOffsetY = 2;
        c.fillStyle = '#fff';
        c.beginPath(); c.ellipse(0, 2, 23, 19, 0, 0, Math.PI * 2); c.fill();
        c.shadowColor = 'transparent';
        c.rotate(-rel);
        c.fillStyle = '#1a73e8';
        c.beginPath(); c.moveTo(0, -14); c.lineTo(11, 11); c.lineTo(0, 5.5); c.lineTo(-11, 11); c.closePath(); c.fill();
      } else if (this.theme === 'waze') {
        c.fillStyle = 'rgba(120,130,145,0.28)';
        c.beginPath(); c.ellipse(0, 4, 26, 15, 0, 0, Math.PI * 2); c.fill();
        c.rotate(-rel);
        const g = c.createLinearGradient(0, -16, 0, 12);
        g.addColorStop(0, '#6fd8ff'); g.addColorStop(1, '#1c8ef2');
        c.fillStyle = g; c.strokeStyle = '#ffffff'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(0, -16); c.lineTo(12, 11); c.lineTo(0, 6); c.lineTo(-12, 11); c.closePath(); c.fill(); c.stroke();
      } else {
        c.fillStyle = '#1e73d8'; c.strokeStyle = '#fff'; c.lineWidth = 2.5;
        c.beginPath(); c.arc(0, 0, 7, 0, Math.PI * 2); c.fill(); c.stroke();
        c.restore();
        // unit icon + callsign tag
        const ux = p[0] + 16, uy = p[1] - 2;
        c.save();
        c.drawImage(NAV.img('<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="11" fill="#2b2b2b" stroke="#fff" stroke-width="1.4"/><path d="M6.5 14.5 L8 10.6 Q8.4 9.6 9.5 9.6 H14.5 Q15.6 9.6 16 10.6 L17.5 14.5 V17 H16 V16 H8 V17 H6.5 Z" fill="#fff"/><path d="M9.5 6 H14.5 V8.2 H9.5Z" fill="#e53935"/><path d="M12 6 H14.5 V8.2 H12Z" fill="#1e73d8"/></svg>'), ux - 11, uy - 22, 22, 22);
        if (st.callsign) {
          c.font = '600 9.5px "Segoe UI", Arial';
          const tw = c.measureText(st.callsign).width + 8;
          c.fillStyle = '#2e7d32';
          c.fillRect(ux - tw / 2, uy + 1, tw, 13);
          c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText(st.callsign, ux, uy + 8);
        }
        c.restore();
        return;
      }
      c.restore();
      // street chip under the car
      if (st.street) {
        c.save();
        const y = p[1] + 30;
        if (this.theme === 'gmaps') {
          c.font = '500 11.5px Roboto, "Google Sans", Arial';
          const tw = c.measureText(st.street).width + 18;
          c.shadowColor = 'rgba(0,0,0,0.22)'; c.shadowBlur = 5; c.shadowOffsetY = 1;
          c.fillStyle = '#fff';
          rr(c, p[0] - tw / 2, y - 10, tw, 20, 6); c.fill();
          c.shadowColor = 'transparent';
          c.fillStyle = '#1a73e8';
        } else {
          c.font = '600 11.5px Rubik, "Segoe UI", Arial';
          const tw = c.measureText(st.street).width + 20;
          c.fillStyle = '#cdbfff';
          rr(c, p[0] - tw / 2, y - 10, tw, 20, 10); c.fill();
          c.fillStyle = '#2c1670';
        }
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(st.street, p[0], y + 0.5);
        c.restore();
      }
    }
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  NAV.rr = rr;
  NAV.NavMap = NavMap;
})();
