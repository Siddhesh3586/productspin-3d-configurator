"use strict";
/* ProductSpin — hand-built software 3D (no WebGL).
   Every product is a list of polygon faces. Each frame: rotate -> project ->
   painter-sort -> flat-shade with a view-space light. Exploded view offsets
   each part along its own assembly direction. */

const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

/* ---------------- vector helpers ---------------- */
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/* ---------------- geometry builders ----------------
   Face: { pts:[[x,y,z]...], part, explode:[x,y,z], shade, emissive, alpha } */
function face(pts, part, explode, extra) {
  return Object.assign({ pts, part, explode: explode || [0, 0, 0], shade: 0 }, extra || {});
}
function box(cx, cy, cz, w, h, d, part, explode, extra) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const quads = [
    [[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],       // front
    [[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],       // back
    [[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]],       // right
    [[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]],       // left
    [[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]],       // top
    [[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]]        // bottom
  ];
  return quads.map((q) => face(q, part, explode, extra));
}
function cylBetween(p1, p2, r1, r2, part, explode, seg, extra) {
  seg = seg || 22;
  const axis = norm(sub(p2, p1));
  const helper = Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = norm(cross(axis, helper));
  const v = cross(axis, u);
  const ring = (p, r) => {
    const pts = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pts.push(add(p, add(mul(u, Math.cos(a) * r), mul(v, Math.sin(a) * r))));
    }
    return pts;
  };
  const A = ring(p1, r1), B = ring(p2, r2), faces = [];
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    faces.push(face([A[i], A[j], B[j], B[i]], part, explode, extra));
  }
  faces.push(face(A.slice().reverse(), part, explode, extra));
  faces.push(face(B.slice(), part, explode, extra));
  return faces;
}
function torusArc(center, R, tube, a0, a1, u, v, part, explode, extra) {
  const w = norm(cross(u, v));
  const steps = 26, tubeSeg = 12, rings = [];
  for (let i = 0; i <= steps; i++) {
    const a = lerp(a0, a1, i / steps);
    const radial = add(mul(u, Math.cos(a)), mul(v, Math.sin(a)));
    const c = add(center, mul(radial, R));
    const ring = [];
    for (let j = 0; j < tubeSeg; j++) {
      const b = (j / tubeSeg) * Math.PI * 2;
      ring.push(add(c, add(mul(radial, Math.cos(b) * tube), mul(w, Math.sin(b) * tube))));
    }
    rings.push(ring);
  }
  const faces = [];
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < tubeSeg; j++) {
      const k = (j + 1) % tubeSeg;
      faces.push(face([rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]], part, explode, extra));
    }
  }
  faces.push(face(rings[0].slice().reverse(), part, explode, extra));
  faces.push(face(rings[steps].slice(), part, explode, extra));
  return faces;
}
function ellipsoid(center, rx, ry, rz, part, explode, extra) {
  const lat = 12, lon = 18, faces = [];
  const pt = (la, lo) => [
    center[0] + rx * Math.cos(la) * Math.cos(lo),
    center[1] + ry * Math.sin(la),
    center[2] + rz * Math.cos(la) * Math.sin(lo)
  ];
  for (let i = 0; i < lat; i++) {
    const la0 = -Math.PI / 2 + (i / lat) * Math.PI;
    const la1 = -Math.PI / 2 + ((i + 1) / lat) * Math.PI;
    for (let j = 0; j < lon; j++) {
      const lo0 = (j / lon) * Math.PI * 2, lo1 = ((j + 1) / lon) * Math.PI * 2;
      faces.push(face([pt(la0, lo0), pt(la0, lo1), pt(la1, lo1), pt(la1, lo0)], part, explode, extra));
    }
  }
  return faces;
}

/* ---------------- catalogue ---------------- */
const PALETTE = [
  { name: "Signal Orange", hex: "#ff4d24" }, { name: "Ink Black", hex: "#1b1c20" },
  { name: "Studio White", hex: "#f4f1ea" },  { name: "Cobalt", hex: "#2456c8" },
  { name: "Forest", hex: "#1e5c46" },        { name: "Mustard", hex: "#e0a81c" },
  { name: "Burgundy", hex: "#7a2233" },      { name: "Sage", hex: "#9db89a" },
  { name: "Blush", hex: "#e8b4a6" },         { name: "Slate", hex: "#5a6470" },
  { name: "Sand", hex: "#d8c39a" },          { name: "Lilac", hex: "#a78bca" }
];
const FINISHES = [
  { id: "matte", name: "Matte", price: 0, note: "included", spec: 0.04, shininess: 8, contrast: 0.85, weight: 0 },
  { id: "gloss", name: "Gloss", price: 999, note: "+₹999", spec: 0.55, shininess: 42, contrast: 1.12, weight: 12 },
  { id: "metallic", name: "Metallic", price: 1999, note: "+₹1,999", spec: 0.8, shininess: 70, contrast: 1.2, weight: 38, metalMix: 0.38 }
];

const PRODUCTS = {
  headphones: {
    name: "Aura One Headphones", kicker: "FLAGSHIP · OVER-EAR", tagline: "Studio sound, sculpted by you.",
    tab: "🎧 Aura One", base: 12999, groundY: -1.02,
    parts: [
      { id: "band", label: "Headband", def: "#1b1c20", note: "Memory-foam wrapped band. Explode the view to see it lift off the yokes." },
      { id: "cups", label: "Ear cups", def: "#ff4d24", note: "40 mm bio-cellulose drivers behind acoustic mesh." },
      { id: "cushions", label: "Cushions", def: "#f4f1ea", note: "Protein-leather cushions, magnetically swappable." },
      { id: "accent", label: "Accent rings", def: "#e0a81c", note: "The ring + logo plate. Engraving lands here." },
      { id: "metal", label: "Yokes", def: "#5a6470", note: "CNC aluminium yokes with stepless sliders." }
    ],
    hotspots: [
      { anchor: [0, 1.12, 0], normal: [0, 1, 0.3], title: "Adaptive headband", body: "Clamp force auto-balances across the crown, so hour four feels like minute one." },
      { anchor: [1.28, -0.38, 0], normal: [1, 0, 0], title: "40 mm drivers", body: "Bio-cellulose diaphragms, 8 Hz–40 kHz, with hybrid ANC cancelling up to −42 dB." },
      { anchor: [-0.86, -0.38, 0.18], normal: [-1, 0, 0.4], title: "Swap cushions", body: "Cushions pop off magnetically — wash them, or keep a summer pair and a winter pair." }
    ],
    engraveAnchor: [1.3, -0.72, 0], engraveNormal: [1, 0, 0],
    specs: (cfg, fin) => [["60 h", "Battery"], ["−42 dB", "Hybrid ANC"], [248 + fin.weight + " g", "Weight"], ["BT 5.4", "Multipoint"]],
    presets: [
      { name: "Studio Classic", desc: "Black, white, mustard", finish: "matte", colors: { band: "#1b1c20", cups: "#1b1c20", cushions: "#f4f1ea", accent: "#e0a81c", metal: "#5a6470" } },
      { name: "Signal Pop", desc: "Orange on ink", finish: "gloss", colors: { band: "#1b1c20", cups: "#ff4d24", cushions: "#1b1c20", accent: "#f4f1ea", metal: "#1b1c20" } },
      { name: "Forest Walk", desc: "Green + sand", finish: "matte", colors: { band: "#1e5c46", cups: "#1e5c46", cushions: "#d8c39a", accent: "#e0a81c", metal: "#5a6470" } },
      { name: "Gallery White", desc: "All white, lilac ring", finish: "gloss", colors: { band: "#f4f1ea", cups: "#f4f1ea", cushions: "#e8b4a6", accent: "#a78bca", metal: "#d8c39a" } }
    ],
    build() {
      const F = [];
      F.push(...torusArc([0, -0.08, 0], 1.04, 0.088, Math.PI * 0.06, Math.PI * 0.94, [1, 0, 0], [0, 1, 0], "band", [0, 0.6, 0]));
      F.push(...torusArc([0, -0.08, 0], 0.985, 0.052, Math.PI * 0.22, Math.PI * 0.78, [1, 0, 0], [0, 1, 0], "cushions", [0, 0.34, 0]));
      for (const s of [1, -1]) {
        F.push(...box(s * 1.02, 0.02, 0, 0.11, 0.46, 0.13, "metal", [s * 0.28, 0.3, 0]));
        F.push(...cylBetween([s * 0.9, -0.38, 0], [s * 1.2, -0.38, 0], 0.45, 0.42, "cups", [s * 0.55, 0, 0], 30));
        F.push(...cylBetween([s * 1.2, -0.38, 0], [s * 1.27, -0.38, 0], 0.31, 0.31, "accent", [s * 1.05, 0, 0], 30));
        F.push(...cylBetween([s * 1.27, -0.38, 0], [s * 1.3, -0.38, 0], 0.14, 0.14, "metal", [s * 1.3, 0, 0], 24));
        F.push(...cylBetween([s * 0.8, -0.38, 0], [s * 0.91, -0.38, 0], 0.37, 0.37, "cushions", [s * 0.9, 0, 0], 30));
        F.push(...cylBetween([s * 0.79, -0.38, 0], [s * 0.81, -0.38, 0], 0.25, 0.25, "cushions", [s * 0.9, 0, 0], 26, { shade: -0.3 }));
      }
      return F;
    }
  },
  lamp: {
    name: "Orbit Desk Lamp", kicker: "WORKSPACE · TASK LIGHT", tagline: "A small sun for your desk, aimed by you.",
    tab: "💡 Orbit Lamp", base: 5499, groundY: -1.22,
    parts: [
      { id: "shade", label: "Shade", def: "#2456c8", note: "Spun-aluminium shade. Explode it to float the bulb out." },
      { id: "arm", label: "Arm + stem", def: "#1b1c20", note: "Counterbalanced two-joint arm, 85 cm reach." },
      { id: "base", label: "Base", def: "#1b1c20", note: "Weighted base with a wireless charging pad on top." },
      { id: "accent", label: "Joints", def: "#ff4d24", note: "Anodised joint caps — the Orbit signature dot." },
      { id: "bulb", label: "Bulb glow", def: "#e0a81c", note: "Pick the light temperature: mustard = warm, white = daylight, cobalt = focus blue." }
    ],
    hotspots: [
      { anchor: [0.95, 0.55, 0], normal: [0.7, -0.4, 0.4], title: "1,100 lumen head", body: "CRI 97 light that makes paper white and skin tones honest. Dims to 1% for late nights." },
      { anchor: [-0.15, 0.35, 0], normal: [0, 0.4, 1], title: "Counterbalanced arm", body: "One-finger positioning. It stays exactly where you leave it — no droop, ever." },
      { anchor: [0, -1.08, 0.4], normal: [0, 0.2, 1], title: "Charging base", body: "15 W wireless pad hidden in the base, plus a USB-C port at the back." }
    ],
    engraveAnchor: [0, -1.1, 0.58], engraveNormal: [0, 0, 1],
    specs: (cfg, fin) => [[cfg.colors.bulb === "#2456c8" ? "900 lm" : "1,100 lm", "Brightness"], ["CRI 97", "Colour truth"], [2.1 + fin.weight / 100 + " kg", "Weight"], ["85 cm", "Arm reach"]],
    presets: [
      { name: "Architect", desc: "Cobalt + signal joints", finish: "gloss", colors: { shade: "#2456c8", arm: "#1b1c20", base: "#1b1c20", accent: "#ff4d24", bulb: "#e0a81c" } },
      { name: "Reading Nook", desc: "Burgundy + sand", finish: "matte", colors: { shade: "#7a2233", arm: "#d8c39a", base: "#7a2233", accent: "#e0a81c", bulb: "#e0a81c" } },
      { name: "Daylight Lab", desc: "White + sage", finish: "metallic", colors: { shade: "#f4f1ea", arm: "#9db89a", base: "#f4f1ea", accent: "#1e5c46", bulb: "#f4f1ea" } },
      { name: "Midnight Focus", desc: "Ink + blue glow", finish: "matte", colors: { shade: "#1b1c20", arm: "#1b1c20", base: "#1b1c20", accent: "#2456c8", bulb: "#2456c8" } }
    ],
    build() {
      const F = [];
      F.push(...cylBetween([0, -1.22, 0], [0, -1.04, 0], 0.58, 0.52, "base", [0, -0.4, 0], 34));
      F.push(...cylBetween([0, -1.04, 0], [0, -1.0, 0], 0.34, 0.34, "accent", [0, -0.18, 0], 30));
      F.push(...cylBetween([0, -1.02, 0], [-0.18, 0.32, 0], 0.07, 0.07, "arm", [-0.35, 0.1, 0], 16));
      F.push(...cylBetween([-0.18, 0.32, 0], [0.52, 0.94, 0], 0.06, 0.06, "arm", [0, 0.42, 0], 16));
      F.push(...ellipsoid([-0.18, 0.32, 0], 0.13, 0.13, 0.13, "accent", [-0.35, 0.35, 0]));
      F.push(...ellipsoid([0.52, 0.94, 0], 0.12, 0.12, 0.12, "accent", [0.3, 0.55, 0]));
      const shadeDir = norm([0.55, -0.62, 0]);
      const shadeTop = [0.52, 0.94, 0];
      const shadeMouth = add(shadeTop, mul(shadeDir, 0.62));
      F.push(...cylBetween(shadeTop, shadeMouth, 0.17, 0.5, "shade", mul(shadeDir, 0.55), 34));
      const bulbC = add(shadeTop, mul(shadeDir, 0.52));
      F.push(...ellipsoid(bulbC, 0.17, 0.17, 0.17, "bulb", mul(shadeDir, 1.05), { emissive: true }));
      const coneEnd = add(bulbC, mul(shadeDir, 1.25));
      F.push(...cylBetween(bulbC, coneEnd, 0.2, 0.88, "bulb", [0, 0, 0], 26, { emissive: true, alpha: 0.1, noStroke: true }));
      return F;
    }
  },
  backpack: {
    name: "Voyager Backpack", kicker: "EVERYDAY CARRY · 28 L", tagline: "Your whole day, colour-coded by you.",
    tab: "🎒 Voyager", base: 6999, groundY: -1.18,
    parts: [
      { id: "body", label: "Main body", def: "#1e5c46", note: "Recycled ballistic shell, water-repellent coating." },
      { id: "pocket", label: "Pockets + flap", def: "#d8c39a", note: "Front organiser pocket and magnetic top flap." },
      { id: "straps", label: "Straps + handle", def: "#1b1c20", note: "Spin it around — padded straps hide at the back." },
      { id: "accent", label: "Zips + logo", def: "#ff4d24", note: "Weather-sealed zips and the Voyager plate. Engraving lands here." },
      { id: "base", label: "Base panel", def: "#1b1c20", note: "Abrasion-proof base that stands upright on its own." }
    ],
    hotspots: [
      { anchor: [0, -0.3, 0.52], normal: [0, 0, 1], title: "Organiser pocket", body: "Cables, pens, passport — each in its own sleeve, none in a tangled heap." },
      { anchor: [0.32, 0.1, -0.62], normal: [0, 0, -1], title: "Luggage pass-through", body: "Slides over a trolley handle, and the straps tuck away flat for cabin bins." },
      { anchor: [0, 0.86, 0.2], normal: [0, 0.8, 0.4], title: "16-inch laptop vault", body: "Suspended padded sleeve — the laptop never touches the ground, even if the bag does." }
    ],
    engraveAnchor: [0, 0.18, 0.56], engraveNormal: [0, 0, 1],
    specs: (cfg, fin) => [["28 L", "Capacity"], ["16″", "Laptop vault"], [980 + fin.weight * 2 + " g", "Weight"], ["IPX4", "Rain-proof"]],
    presets: [
      { name: "Trailhead", desc: "Forest + sand", finish: "matte", colors: { body: "#1e5c46", pocket: "#d8c39a", straps: "#1b1c20", accent: "#ff4d24", base: "#1b1c20" } },
      { name: "City Ink", desc: "All black, orange zip", finish: "gloss", colors: { body: "#1b1c20", pocket: "#1b1c20", straps: "#1b1c20", accent: "#ff4d24", base: "#1b1c20" } },
      { name: "Sunset Trip", desc: "Burgundy + blush", finish: "matte", colors: { body: "#7a2233", pocket: "#e8b4a6", straps: "#d8c39a", accent: "#e0a81c", base: "#7a2233" } },
      { name: "Gallery Sage", desc: "Sage + white", finish: "metallic", colors: { body: "#9db89a", pocket: "#f4f1ea", straps: "#5a6470", accent: "#1e5c46", base: "#5a6470" } }
    ],
    build() {
      const F = [];
      F.push(...box(0, -0.02, 0, 1.28, 1.72, 0.64, "body", [0, 0, 0]));
      for (const sx of [1, -1]) for (const sz of [1, -1])
        F.push(...cylBetween([sx * 0.64, -0.88, sz * 0.32], [sx * 0.64, 0.84, sz * 0.32], 0.07, 0.07, "body", [0, 0, 0], 10));
      F.push(...box(0, 0.78, 0.03, 1.34, 0.3, 0.7, "pocket", [0, 0.55, 0]));
      F.push(...box(0, -0.34, 0.4, 0.86, 0.82, 0.18, "pocket", [0, 0, 0.6]));
      F.push(...box(0, 0.1, 0.5, 0.86, 0.05, 0.03, "accent", [0, 0, 0.95]));
      F.push(...box(0, 0.34, 0.36, 0.5, 0.16, 0.04, "accent", [0, 0.25, 0.8]));
      for (const s of [1, -1])
        F.push(...box(s * 0.74, -0.48, 0, 0.2, 0.58, 0.44, "pocket", [s * 0.55, 0, 0]));
      F.push(...box(0, -0.96, 0, 1.34, 0.2, 0.7, "base", [0, -0.45, 0]));
      F.push(...torusArc([0, 0.9, 0], 0.3, 0.05, 0, Math.PI, [1, 0, 0], [0, 1, 0], "straps", [0, 0.85, 0]));
      for (const s of [1, -1])
        F.push(...torusArc([s * 0.34, -0.02, -0.3], 0.78, 0.062, -Math.PI * 0.42, Math.PI * 0.42, [0, 1, 0], [0, 0, -1], "straps", [0, 0, -0.6]));
      return F;
    }
  }
};

/* ---------------- pricing (pure, unit-tested) ---------------- */
function priceConfig(productId, cfg) {
  const product = PRODUCTS[productId];
  const fin = FINISHES.find((f) => f.id === cfg.finish) || FINISHES[0];
  const paletteHexes = new Set(PALETTE.map((c) => c.hex.toLowerCase()));
  const customParts = product.parts.filter((p) => !paletteHexes.has((cfg.colors[p.id] || "").toLowerCase()));
  const lines = [{ label: product.name, amount: product.base }];
  if (fin.price) lines.push({ label: fin.name + " finish", amount: fin.price });
  if (customParts.length) lines.push({ label: "Custom shade × " + customParts.length, amount: 799 * customParts.length });
  if ((cfg.engraving || "").trim()) lines.push({ label: "Engraving “" + cfg.engraving.trim().toUpperCase() + "”", amount: 499 });
  if (cfg.warranty) lines.push({ label: "2-year warranty", amount: 1499 });
  if (cfg.giftWrap) lines.push({ label: "Gift wrap + card", amount: 249 });
  lines.push({ label: "Delivery", amount: 0 });
  return { lines, total: lines.reduce((s, l) => s + l.amount, 0) };
}
function buildCode(productId, cfg) {
  const s = productId + JSON.stringify(cfg);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return "PS-" + (h >>> 0).toString(16).toUpperCase().padStart(4, "0").slice(0, 4);
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { priceConfig, buildCode, PRODUCTS, FINISHES, PALETTE };
}

/* ---------------- state ---------------- */
function defaultConfig(productId) {
  const colors = {};
  PRODUCTS[productId].parts.forEach((p) => { colors[p.id] = p.def; });
  return { colors, finish: "matte", engraving: "", warranty: false, giftWrap: false };
}
const state = {
  productId: "headphones",
  configs: { headphones: defaultConfig("headphones"), lamp: defaultConfig("lamp"), backpack: defaultConfig("backpack") },
  activePart: "cups",
  rotY: -0.55, rotX: 0.16, velY: 0, zoom: 1,
  autoSpin: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  showHotspots: true, explode: 0, explodeTarget: 0,
  faces: [], dragging: false
};
const cfg = () => state.configs[state.productId];
const product = () => PRODUCTS[state.productId];

/* restore shared design from URL hash */
(function restoreFromHash() {
  const m = location.hash.match(/#d=([A-Za-z0-9\-_]+)/);
  if (!m) return;
  try {
    const data = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")))));
    if (PRODUCTS[data.p]) {
      state.productId = data.p;
      state.configs[data.p] = Object.assign(defaultConfig(data.p), data.c);
      state.configs[data.p].colors = Object.assign(defaultConfig(data.p).colors, (data.c || {}).colors);
      state.activePart = PRODUCTS[data.p].parts[0].id;
    }
  } catch (e) { /* bad link: fall back to defaults */ }
})();

/* ---------------- colour shading ---------------- */
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const LIGHT = norm([-0.45, 0.8, 0.65]);
function shadeColour(hex, normal, fin, bias, emissive) {
  let [r, g, b] = hexRgb(hex);
  if (emissive) return `rgb(${r},${g},${b})`;
  if (fin.metalMix) {
    const grey = 0.299 * r + 0.587 * g + 0.114 * b;
    r = lerp(r, grey + 40, fin.metalMix); g = lerp(g, grey + 40, fin.metalMix); b = lerp(b, grey + 46, fin.metalMix);
  }
  const diff = Math.max(0, dot(normal, LIGHT));
  let f = (0.42 + 0.62 * diff * fin.contrast) * (1 + (bias || 0));
  const half = norm(add(LIGHT, [0, 0, 1]));
  const spec = Math.pow(Math.max(0, dot(normal, half)), fin.shininess) * fin.spec;
  r = clamp(r * f + spec * 255, 0, 255);
  g = clamp(g * f + spec * 255, 0, 255);
  b = clamp(b * f + spec * 255, 0, 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

/* ---------------- renderer ---------------- */
const canvas = $("#scene");
const ctx = canvas.getContext("2d");
let view = { w: 0, h: 0, cx: 0, cy: 0, scale: 1 };
function resize() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  view = { w: rect.width, h: rect.height, cx: rect.width / 2, cy: rect.height * 0.52, scale: Math.min(rect.width, rect.height) * 0.34, dpr };
}
function rotate(p) {
  const cy = Math.cos(state.rotY), sy = Math.sin(state.rotY);
  const cx = Math.cos(state.rotX), sx = Math.sin(state.rotX);
  const x = p[0] * cy + p[2] * sy;
  const z = -p[0] * sy + p[2] * cy;
  const y = p[1] * cx - z * sx;
  const z2 = p[1] * sx + z * cx;
  return [x, y, z2];
}
function project(p) {
  const persp = 4.6 / (4.6 - p[2]);
  return [view.cx + p[0] * view.scale * state.zoom * persp,
          view.cy - p[1] * view.scale * state.zoom * persp, p[2]];
}
function drawTurntable() {
  const gy = product().groundY;
  const c = project(rotate([0, gy, 0]));
  const rx = view.scale * state.zoom * 1.55, ry = rx * 0.24;
  ctx.save();
  ctx.beginPath(); ctx.ellipse(c[0], c[1] + ry * 0.4, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(16,17,20,0.10)"; ctx.fill();
  ctx.beginPath(); ctx.ellipse(c[0], c[1], rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#fbfaf7"; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = "rgba(16,17,20,0.55)"; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(c[0], c[1], rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
  ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(16,17,20,0.2)"; ctx.stroke();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + state.rotY;
    const inner = i % 9 === 0 ? 0.86 : 0.93;
    ctx.beginPath();
    ctx.moveTo(c[0] + Math.cos(a) * rx * inner, c[1] + Math.sin(a) * ry * inner);
    ctx.lineTo(c[0] + Math.cos(a) * rx * 0.99, c[1] + Math.sin(a) * ry * 0.99);
    ctx.lineWidth = i % 9 === 0 ? 2.4 : 1.2;
    ctx.strokeStyle = i === 0 ? "#ff4d24" : "rgba(16,17,20,0.45)";
    ctx.stroke();
  }
  ctx.restore();
}
function render(forExport) {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.clearRect(0, 0, view.w, view.h);
  if (forExport) {
    const grad = ctx.createRadialGradient(view.cx, 0, 40, view.cx, view.h * 0.4, view.h);
    grad.addColorStop(0, "#f7f5f0"); grad.addColorStop(0.6, "#e8e6e0"); grad.addColorStop(1, "#dcd9d1");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, view.w, view.h);
  }
  drawTurntable();
  const fin = FINISHES.find((f) => f.id === cfg().finish) || FINISHES[0];
  const ex = state.explode;
  const drawn = state.faces.map((f) => {
    const off = mul(f.explode, ex);
    const pts3 = f.pts.map((p) => rotate(add(p, off)));
    const n = norm(cross(sub(pts3[1], pts3[0]), sub(pts3[2], pts3[0])));
    const zAvg = pts3.reduce((s, p) => s + p[2], 0) / pts3.length;
    return { f, pts: pts3.map(project), n, zAvg };
  }).sort((a, b) => (a.f.alpha ? 1 : 0) - (b.f.alpha ? 1 : 0) || a.zAvg - b.zAvg);

  for (const d of drawn) {
    ctx.beginPath();
    d.pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
    ctx.closePath();
    const hex = cfg().colors[d.f.part] || "#888888";
    ctx.globalAlpha = d.f.alpha || 1;
    ctx.fillStyle = shadeColour(hex, d.n, fin, d.f.shade, d.f.emissive);
    ctx.fill();
    if (!d.f.noStroke) {
      ctx.globalAlpha = 1;
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = "rgba(16,17,20,0.16)";
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  /* engraving plate */
  const text = (cfg().engraving || "").trim().toUpperCase();
  if (text) {
    const n = rotate(product().engraveNormal);
    if (n[2] > 0.15) {
      const p = project(rotate(product().engraveAnchor));
      ctx.save();
      ctx.font = "600 12px 'IBM Plex Mono', monospace";
      const w = ctx.measureText(text).width + 20;
      ctx.fillStyle = "#101114";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(p[0] - w / 2, p[1] - 12, w, 24, 6); else ctx.rect(p[0] - w / 2, p[1] - 12, w, 24);
      ctx.fill();
      ctx.fillStyle = "#f2efe9"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(text, p[0], p[1] + 1);
      ctx.restore();
    }
  }
  positionHotspots();
  const deg = ((Math.round(-state.rotY * 180 / Math.PI) % 360) + 360) % 360;
  $("#angleReadout").textContent = String(deg).padStart(3, "0") + "°";
}

/* ---------------- hotspots ---------------- */
const hotspotLayer = $("#hotspots");
function buildHotspotDots() {
  hotspotLayer.innerHTML = "";
  product().hotspots.forEach((h, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "hotspot-dot"; b.textContent = String(i + 1);
    b.setAttribute("aria-label", "Detail: " + h.title);
    b.addEventListener("click", () => {
      $("#hotspotTitle").textContent = h.title;
      $("#hotspotBody").textContent = h.body;
      $("#hotspotCard").hidden = false;
    });
    hotspotLayer.appendChild(b);
  });
}
function positionHotspots() {
  const dots = hotspotLayer.children;
  product().hotspots.forEach((h, i) => {
    const dotEl = dots[i];
    if (!dotEl) return;
    const n = rotate(h.normal);
    const p = project(rotate(h.anchor));
    const visible = state.showHotspots && n[2] > 0.12;
    dotEl.style.display = visible ? "grid" : "none";
    dotEl.style.left = p[0] + "px";
    dotEl.style.top = p[1] + "px";
  });
}
$("#hotspotClose").addEventListener("click", () => { $("#hotspotCard").hidden = true; });

/* ---------------- animation loop ---------------- */
let lastT = performance.now();
function loop(t) {
  const dt = Math.min(50, t - lastT); lastT = t;
  if (!state.dragging) {
    if (Math.abs(state.velY) > 0.00002) { state.rotY += state.velY * dt; state.velY *= Math.pow(0.94, dt / 16); }
    else if (state.autoSpin) state.rotY -= 0.00028 * dt;
  }
  state.explode += (state.explodeTarget - state.explode) * Math.min(1, dt / 90);
  if (Math.abs(state.explodeTarget - state.explode) < 0.001) state.explode = state.explodeTarget;
  render(false);
  requestAnimationFrame(loop);
}

/* ---------------- pointer interaction ---------------- */
const pointers = new Map();
let pinchDist = 0;
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  state.dragging = true; state.velY = 0;
  $("#stageHint").style.opacity = "0.35";
});
canvas.addEventListener("pointermove", (e) => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinchDist) state.zoom = clamp(state.zoom * (d / pinchDist), 0.55, 1.9);
    pinchDist = d;
    return;
  }
  const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
  state.rotY -= dx * 0.008;
  state.rotX = clamp(state.rotX + dy * 0.005, -0.25, 0.85);
  state.velY = -dx * 0.00045;
});
const endPointer = (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (pointers.size === 0) state.dragging = false;
};
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  state.zoom = clamp(state.zoom * (e.deltaY < 0 ? 1.07 : 0.93), 0.55, 1.9);
}, { passive: false });

/* ---------------- UI builders ---------------- */
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg; el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2600);
}
function buildTabs() {
  const wrap = $("#productTabs");
  wrap.innerHTML = "";
  Object.entries(PRODUCTS).forEach(([id, p]) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "product-tab"; b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(id === state.productId));
    b.innerHTML = `${p.tab} <span class="tab-price">${inr(p.base)}</span>`;
    b.addEventListener("click", () => switchProduct(id));
    wrap.appendChild(b);
  });
}
function buildParts() {
  const wrap = $("#partChips");
  wrap.innerHTML = "";
  product().parts.forEach((part) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "part-chip";
    b.setAttribute("aria-pressed", String(part.id === state.activePart));
    b.innerHTML = `<span class="chip-dot" style="background:${cfg().colors[part.id]}"></span>${part.label}`;
    b.addEventListener("click", () => { state.activePart = part.id; refreshRail(); });
    wrap.appendChild(b);
  });
  const active = product().parts.find((p) => p.id === state.activePart);
  $("#partNote").textContent = active.note;
  $("#activePartName").textContent = active.label;
}
function buildSwatches() {
  const wrap = $("#swatches");
  wrap.innerHTML = "";
  const current = (cfg().colors[state.activePart] || "").toLowerCase();
  PALETTE.forEach((c) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "swatch";
    b.setAttribute("aria-pressed", String(c.hex.toLowerCase() === current));
    b.setAttribute("aria-label", c.name);
    b.innerHTML = `<span class="sw-colour" style="background:${c.hex}"></span><span class="sw-name">${c.name}</span>`;
    b.addEventListener("click", () => { cfg().colors[state.activePart] = c.hex; refreshRail(); });
    wrap.appendChild(b);
  });
  const custom = $("#customColour");
  if (/^#[0-9a-f]{6}$/i.test(current)) custom.value = current;
  $("#customColourHex").textContent = current.toUpperCase();
}
function buildFinishes() {
  const wrap = $("#finishRow");
  wrap.innerHTML = "";
  FINISHES.forEach((f) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "finish-btn";
    b.setAttribute("aria-pressed", String(f.id === cfg().finish));
    b.innerHTML = `<b>${f.name}</b><span>${f.note}</span>`;
    b.addEventListener("click", () => { cfg().finish = f.id; refreshRail(); });
    wrap.appendChild(b);
  });
}
function buildPresets() {
  const wrap = $("#presets");
  wrap.innerHTML = "";
  product().presets.forEach((preset) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "preset-btn";
    const dots = Object.values(preset.colors).map((hex) => `<i style="background:${hex}"></i>`).join("");
    b.innerHTML = `<b>${preset.name}</b><span>${preset.desc}</span><span class="preset-dots">${dots}</span>`;
    b.addEventListener("click", () => {
      cfg().colors = Object.assign({}, preset.colors);
      cfg().finish = preset.finish;
      refreshRail();
      toast(preset.name + " applied — spin it around!");
    });
    wrap.appendChild(b);
  });
}
function buildSpecs() {
  const fin = FINISHES.find((f) => f.id === cfg().finish) || FINISHES[0];
  $("#specStrip").innerHTML = product().specs(cfg(), fin)
    .map(([v, l]) => `<div class="spec-cell"><b>${v}</b><span>${l}</span></div>`).join("");
}
let displayedTotal = 0;
function buildTicket() {
  const { lines, total } = priceConfig(state.productId, cfg());
  $("#ticketLines").innerHTML = lines.map((l) =>
    `<li><span>${l.label}</span><span class="tl-amount ${l.amount === 0 ? "tl-free" : ""}">${l.amount === 0 ? "FREE" : inr(l.amount)}</span></li>`).join("");
  $("#buildCode").textContent = buildCode(state.productId, cfg());
  $("#emiLine").textContent = "or " + inr(total / 12) + "/month × 12, no-cost EMI";
  const from = displayedTotal, start = performance.now();
  (function tick(t) {
    const k = clamp((t - start) / 450, 0, 1);
    const eased = 1 - Math.pow(1 - k, 3);
    displayedTotal = Math.round(lerp(from, total, eased));
    $("#totalPrice").textContent = inr(displayedTotal);
    if (k < 1) requestAnimationFrame(tick);
  })(start);
}
function refreshRail() {
  buildParts(); buildSwatches(); buildFinishes(); buildSpecs(); buildTicket();
}
function switchProduct(id) {
  state.productId = id;
  state.activePart = product().parts[1] ? product().parts[1].id : product().parts[0].id;
  state.faces = product().build();
  state.explodeTarget = 0; state.explode = 0;
  $("#explodeRange").value = "0"; $("#explodeVal").textContent = "0%";
  $("#explodedBadge").hidden = true;
  $("#productKicker").textContent = product().kicker;
  $("#productName").textContent = product().name;
  $("#productTagline").textContent = product().tagline;
  $("#hotspotCard").hidden = true;
  $("#engraving").value = cfg().engraving || "";
  $("#warranty").checked = !!cfg().warranty;
  $("#giftWrap").checked = !!cfg().giftWrap;
  buildTabs(); buildHotspotDots(); buildPresets(); refreshRail();
}

/* ---------------- controls ---------------- */
$("#customColour").addEventListener("input", (e) => {
  cfg().colors[state.activePart] = e.target.value;
  $("#customColourHex").textContent = e.target.value.toUpperCase();
  buildParts(); buildTicket();
});
$("#customColour").addEventListener("change", () => refreshRail());
$("#engraving").addEventListener("input", (e) => { cfg().engraving = e.target.value; buildTicket(); });
$("#warranty").addEventListener("change", (e) => { cfg().warranty = e.target.checked; buildTicket(); });
$("#giftWrap").addEventListener("change", (e) => { cfg().giftWrap = e.target.checked; buildTicket(); });
$("#explodeRange").addEventListener("input", (e) => {
  state.explodeTarget = Number(e.target.value) / 100;
  $("#explodeVal").textContent = e.target.value + "%";
  $("#explodedBadge").hidden = Number(e.target.value) < 8;
});
$("#spinBtn").addEventListener("click", (e) => {
  state.autoSpin = !state.autoSpin;
  e.currentTarget.setAttribute("aria-pressed", String(state.autoSpin));
});
$("#hotspotBtn").addEventListener("click", (e) => {
  state.showHotspots = !state.showHotspots;
  e.currentTarget.setAttribute("aria-pressed", String(state.showHotspots));
  if (!state.showHotspots) $("#hotspotCard").hidden = true;
});
$("#zoomIn").addEventListener("click", () => { state.zoom = clamp(state.zoom * 1.15, 0.55, 1.9); });
$("#zoomOut").addEventListener("click", () => { state.zoom = clamp(state.zoom * 0.87, 0.55, 1.9); });
$("#resetView").addEventListener("click", () => {
  state.rotY = -0.55; state.rotX = 0.16; state.zoom = 1; state.velY = 0;
  toast("View reset to the studio angle.");
});
$("#randomBtn").addEventListener("click", () => {
  product().parts.forEach((p) => {
    cfg().colors[p.id] = PALETTE[Math.floor(Math.random() * PALETTE.length)].hex;
  });
  cfg().finish = FINISHES[Math.floor(Math.random() * FINISHES.length)].id;
  refreshRail();
  toast("Random build " + buildCode(state.productId, cfg()) + " — lucky dip!");
});
function shareLink() {
  const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ p: state.productId, c: cfg() }))))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return location.origin + location.pathname + "#d=" + payload;
}
$("#shareBtn").addEventListener("click", async () => {
  const link = shareLink();
  try {
    if (navigator.share) { await navigator.share({ title: "My ProductSpin design", url: link }); return; }
    throw new Error("no share api");
  } catch (e) {
    try { await navigator.clipboard.writeText(link); toast("Design link copied — anyone opening it sees your exact build."); }
    catch (e2) { toast(link); }
  }
});
$("#snapshotBtn").addEventListener("click", () => {
  render(true);
  canvas.toBlob((blob) => {
    if (!blob) { toast("Snapshot failed in this browser."); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "productspin-" + buildCode(state.productId, cfg()).toLowerCase() + ".png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("PNG snapshot saved.");
  }, "image/png");
});

/* ---------------- saved designs ---------------- */
const LS_KEY = "productspin-designs-v1";
const loadSaved = () => { try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; } catch (e) { return []; } };
function renderSaved() {
  const saved = loadSaved();
  $("#savedCount").textContent = saved.length ? "(" + saved.length + ")" : "";
  $("#savedEmpty").style.display = saved.length ? "none" : "block";
  const wrap = $("#savedList");
  wrap.innerHTML = "";
  saved.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className = "saved-item";
    const dots = Object.values(item.c.colors).slice(0, 5).map((hex) => `<i style="background:${hex}"></i>`).join("");
    row.innerHTML = `<span class="preset-dots">${dots}</span>
      <span class="saved-meta"><b>${PRODUCTS[item.p].name}</b>
      <span>${buildCode(item.p, item.c)} · ${inr(priceConfig(item.p, item.c).total)}</span></span>`;
    const load = document.createElement("button");
    load.type = "button"; load.textContent = "Load";
    load.addEventListener("click", () => {
      state.configs[item.p] = JSON.parse(JSON.stringify(item.c));
      switchProduct(item.p);
      toast("Design loaded — make it even better.");
    });
    const del = document.createElement("button");
    del.type = "button"; del.textContent = "Delete";
    del.setAttribute("aria-label", "Delete saved design");
    del.addEventListener("click", () => {
      const next = loadSaved(); next.splice(idx, 1);
      localStorage.setItem(LS_KEY, JSON.stringify(next));
      renderSaved(); toast("Design deleted.");
    });
    row.append(load, del);
    wrap.appendChild(row);
  });
}
$("#saveBtn").addEventListener("click", () => {
  const saved = loadSaved();
  saved.unshift({ p: state.productId, c: JSON.parse(JSON.stringify(cfg())), at: Date.now() });
  localStorage.setItem(LS_KEY, JSON.stringify(saved.slice(0, 24)));
  renderSaved();
  toast("Saved as " + buildCode(state.productId, cfg()) + " — find it under Saved designs.");
});

/* ---------------- boot ---------------- */
$("#spinBtn").setAttribute("aria-pressed", String(state.autoSpin));
switchProduct(state.productId);
renderSaved();
resize();
window.addEventListener("resize", resize);
requestAnimationFrame(loop);
