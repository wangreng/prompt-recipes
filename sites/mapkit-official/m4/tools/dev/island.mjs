// Dev helper (not part of the build): print a hand-drawn-looking island outline in mm that encloses a
// rectangle. usage: node island.mjs x y w h seed [pad] [amp] [spacing]
// The outline is a rounded rectangle with seeded wobble; it never dips inside the rectangle.
const [x, y, w, h, seed = 'i', pad = '4.5', amp = '1.2', spacing = '20'] = process.argv.slice(2).map((v, i) => (i === 4 ? v : +v));
let s = 0; for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) >>> 0;
const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

const X0 = x - pad, Y0 = y - pad, X1 = x + w + pad, Y1 = y + h + pad;
const rMax = Math.min(pad >= 4 ? 9 : 4.2, (w + 2 * pad) / 2 - 1, (h + 2 * pad) / 2 - 1);
const rs = [0, 1, 2, 3].map(() => Math.max(2.6, rMax * (0.62 + 0.5 * rnd())));
const base = [];
const side = (ax, ay, bx, by, r0, r1) => {
  const len = Math.hypot(bx - ax, by - ay) - r0 - r1;
  const n = Math.max(1, Math.round(len / spacing));
  for (let i = 0; i <= n; i++) {
    const t = (r0 + (len * i) / n) / Math.hypot(bx - ax, by - ay);
    base.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
  }
};
const arc = (cx, cy, r, a0) => {
  for (let i = 1; i < 4; i++) {
    const a = a0 + (Math.PI / 2) * (i / 4);
    base.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
};
side(X0, Y0, X1, Y0, rs[0], rs[1]);
arc(X1 - rs[1], Y0 + rs[1], rs[1], -Math.PI / 2);
side(X1, Y0, X1, Y1, rs[1], rs[2]);
arc(X1 - rs[2], Y1 - rs[2], rs[2], 0);
side(X1, Y1, X0, Y1, rs[2], rs[3]);
arc(X0 + rs[3], Y1 - rs[3], rs[3], Math.PI / 2);
side(X0, Y1, X0, Y0, rs[3], rs[0]);
arc(X0 + rs[0], Y0 + rs[0], rs[0], Math.PI);

const cx = (X0 + X1) / 2, cy = (Y0 + Y1) / 2, ph = rnd() * 6.28, ph2 = rnd() * 6.28;
const pts = base.map(([px, py], i) => {
  const t = (i / base.length) * Math.PI * 2;
  // outward normal of the rounded rectangle (direction from the centre, flattened on the sides)
  const dx = px - cx, dy = py - cy;
  const nx = Math.abs(dx) / (X1 - X0), ny = Math.abs(dy) / (Y1 - Y0);
  const len = Math.hypot(nx, ny) || 1;
  const d = amp * (0.55 * Math.sin(3 * t + ph) + 0.35 * Math.sin(5 * t + ph2) + (rnd() - 0.5) * 0.9) + amp * 0.35;
  return [+(px + (Math.sign(dx) * nx / len) * d).toFixed(1), +(py + (Math.sign(dy) * ny / len) * d).toFixed(1)];
});
console.log('[' + pts.map((p) => `[${p[0]}, ${p[1]}]`).join(', ') + ']');
