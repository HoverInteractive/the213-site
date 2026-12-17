/* THE 213 — city page map.
   Uses the in-game nav renderer (assets/js/nav/navmap.js) and road data (nav_data.js),
   with a dark theme to match the site. Drag to move, buttons to zoom. */
(() => {
  const box = document.getElementById("citymap");
  const NAV = window.NAV;
  if (!box || !NAV || !NAV.NavMap || !window.NAV_DATA) return;

  NAV.data = () => window.NAV_DATA;
  NAV.THEMES.site = {
    bg: "#0b0e14", ghostA: 0.4, green: "#13211b", greenText: "#6f9a7c",
    rail: "#2b313b", railW: 1.6, railDash: [5, 4],
    road: [
      { f: "#1a1f28", c: "#0b0e14", w: 5 },   // alleys / service
      { f: "#252c37", c: "#0b0e14", w: 9 },   // local streets
      { f: "#303846", c: "#0b0e14", w: 11 },  // collectors
      { f: "#454e5e", c: "#0b0e14", w: 14 },  // avenues / boulevards
      { f: "#454e5e", c: "#0b0e14", w: 13 },  // divided boulevards (median, each side drawn separately)
    ],
    casePx: 1,
    label: { font: '500 11px Inter, Arial', big: '600 11.5px Inter, Arial', fill: "#9aa3b2", halo: "#0b0e14", haloW: 3.2 },
    route: { fill: "#d9a35a", edge: null, w: 8, ew: 0 },
    traffic: {}, trafficW: 0, dest: "rpin",
  };

  const canvas = box.querySelector("canvas");
  const map = new NAV.NavMap(canvas, "site");
  const D = window.NAV_DATA;

  // bounds of every built road
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  D.roads.forEach((r) => r.p.forEach(([x, y]) => {
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }));
  const view = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: 0 };
  let fit = 0, frame = 0;

  const clampView = () => {
    view.s = Math.min(Math.max(view.s, fit * 0.9), fit * 9);
    view.x = Math.min(Math.max(view.x, x0), x1);
    view.y = Math.min(Math.max(view.y, y0), y1);
  };
  const draw = () => {
    frame = 0;
    map.setView(view.x, view.y, 0, view.s);
    map.draw({});
  };
  const redraw = () => { if (!frame) frame = requestAnimationFrame(draw); };

  function size() {
    const w = box.clientWidth, h = box.clientHeight;
    const first = !fit;
    map.resize(w, h, Math.min(devicePixelRatio || 1, 2));
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    const old = fit;
    fit = Math.min(w / (x1 - x0), h / (y1 - y0)) * 0.96;
    view.s = first ? fit * 1.15 : view.s * (fit / old);
    clampView();
    draw();
  }

  // drag to move
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    canvas.setPointerCapture(e.pointerId);
    box.classList.add("is-dragging");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    view.x = drag.vx - (e.clientX - drag.x) / view.s;
    view.y = drag.vy + (e.clientY - drag.y) / view.s;
    clampView();
    redraw();
  });
  const end = () => { drag = null; box.classList.remove("is-dragging"); };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);

  // zoom buttons
  let anim = 0;
  box.querySelectorAll("[data-zoom]").forEach((b) =>
    b.addEventListener("click", () => {
      const from = view.s, to = Math.min(Math.max(from * (b.dataset.zoom > 0 ? 1.6 : 1 / 1.6), fit * 0.9), fit * 9);
      const t0 = performance.now();
      cancelAnimationFrame(anim);
      const step = (t) => {
        const k = Math.min((t - t0) / 380, 1), e = 1 - Math.pow(1 - k, 3);
        view.s = from + (to - from) * e;
        draw();
        if (k < 1) anim = requestAnimationFrame(step);
      };
      anim = requestAnimationFrame(step);
    })
  );

  new ResizeObserver(size).observe(box);
  if (document.fonts) document.fonts.ready.then(() => { map._tw = null; draw(); });
})();
