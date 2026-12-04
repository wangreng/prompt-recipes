#!/usr/bin/env node
// Dev helper (not part of the build): organic coastlines in mm for geo.land.
//
// The kit draws custom land as a closed Catmull-Rom spline through the control points
// (engine/lib/draw.js curve), so the coast can overshoot between points. This script samples that
// same spline and refuses to return an outline that dips inside the rectangle it has to carry, so
// text laid over the map can never end up in the sea.
//
// An island is grown outwards from its rectangle: every side gets its own shoulder, swell and
// profile (headlands, a tilt, an arch, a waist), every corner its own radius or a cape, and capes,
// lobes and bays are placed by distance along the coast. How far the coast may go is decided point
// by point by the caller (env), so an island fills the water it actually has and stops short of
// its neighbours.
//
// usage: node island.mjs <x> <y> <w> <h> <seed> [key=value ...]
//   pad=2.2      shoulder between the rectangle and the coast where the coast is closest (mm)
//   padCap=9     the shoulder of a side never grows beyond this (mm)
//   rho=0.05,0.5 share of the room a side's shoulder takes
//   var=7        largest swell of a side (mm)
//   capes=2 lobes=1 bays=1   number of capes (narrow spikes), lobes (broad headlands), bays (cuts)
//   capeLen=5 lobeLen=7 bayLen=4   their typical length (mm)
//   rough=0.6    per-point jitter along the coast (mm)
//   spacing=5.5  control-point spacing along the coast (mm)
//   round=0.3,1  how much of the possible corner radius a corner takes
//   lobeW=9,20 lobeN=28,46   half-width of the headlands along a side (mm) and how many there are
//   base=0.3 floor=0.34   how far the coast falls back between headlands, and the least room it takes
//   cornerCape=0.35  chance that a corner is a cape instead of a rounded corner
//   minPad=1.8   the sampled coast may never come closer than this to the rectangle (mm)
//   maxL= maxR= maxT= maxB=   hard limit on that side: the coast never reaches further than this (mm)
//
// usage: node island.mjs blob <cx> <cy> <rx> <ry> <seed> [rough=0.25] [n=10]
//   a small islet: an ellipse with a noisy radius, no rectangle to enclose.
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);

export function rng(seed) {
  let s = 0;
  for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  s = (s + 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The kit's own Catmull-Rom sampler (engine/lib/draw.js curve), so what we check is what it draws.
export function spline(c, step = 0.22, closed = true) {
  const n = c.length, out = [];
  const P = (i) => (closed ? c[(i + n) % n] : c[Math.max(0, Math.min(n - 1, i))]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const m = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < m; k++) {
      const t = k / m, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  if (!closed) out.push(c[n - 1].slice());
  return out;
}

export function inside(poly, px, py) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] <= py) !== (b[1] <= py) && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

export function ringArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return Math.abs(a) / 2;
}

export function ringBox(ring) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of ring) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

// How far a point is outside the rectangle (negative when inside it).
export function clearance(r, px, py) {
  const dx = Math.max(r.x - px, 0, px - (r.x + r.w));
  const dy = Math.max(r.y - py, 0, py - (r.y + r.h));
  if (dx === 0 && dy === 0) return -Math.min(px - r.x, r.x + r.w - px, py - r.y, r.y + r.h - py);
  return Math.hypot(dx, dy);
}

const SIDES = ['T', 'R', 'B', 'L'];
const ALONG = [[1, 0], [0, 1], [-1, 0], [0, -1]];      // direction of travel along side T, R, B, L
const CORNER = [[1, 0], [1, 1], [0, 1], [0, 0]];       // the rectangle corner where side T, R, B, L ends
const pair = (v, d) => (Array.isArray(v) ? v : String(v).split(',').map(Number).concat(d).slice(0, d.length));

// env (optional): {
//   soft(p, n) -> mm the coast may still grow from p along n,
//   ok(q)      -> may the coast pass through q,
//   grow(p)    -> 0..1, how much of the growth this island wants at p (a per-island noise, so the
//                 same coast bulges and retreats along its length instead of following its rectangle)
// }
export function island(rect, seed, o = {}, env = null) {
  const { x, y, w, h } = rect;
  const opt = {
    pad: 2.2, padCap: 9, rho: [0.05, 0.5], var: 7, capes: 2, capeLen: 5, lobes: 1, lobeLen: 7, bays: 1, bayLen: 4,
    rough: 0.6, spacing: 5.5, round: [0.5, 1], cornerCape: 0.35, minPad: null,
    lobeW: [9, 20], lobeN: [28, 46], base: 0.3, floor: 0.34,
  };
  for (const [k, v] of Object.entries(o)) if (v !== undefined) opt[k] = v;
  opt.rho = pair(opt.rho, [0.05, 0.5]);
  opt.round = pair(opt.round, [0.3, 1]);
  opt.lobeW = pair(opt.lobeW, [9, 20]);
  opt.lobeN = pair(opt.lobeN, [28, 46]);
  const pad = opt.pad;
  const minPad = opt.minPad ?? pad - 0.4;
  const max = { L: Infinity, R: Infinity, T: Infinity, B: Infinity, ...(o.max || {}) };
  const rnd = rng(seed);
  const U = (a, b) => a + (b - a) * rnd();

  // ── reference ring: the rectangle grown by pad, with a tiny corner radius ──
  const X0 = x - pad, Y0 = y - pad, X1 = x + w + pad, Y1 = y + h + pad;
  const r0 = Math.min(1.2, pad * 0.6);
  const base = [];
  const side = (k, ax, ay, bx, by) => {
    const full = Math.hypot(bx - ax, by - ay), len = full - 2 * r0;
    const n = Math.max(2, Math.round(len / opt.spacing));
    for (let i = 0; i <= n; i++) {
      const s = (len * i) / n, t = (r0 + s) / full;
      base.push({ p: [ax + (bx - ax) * t, ay + (by - ay) * t], n: [(by - ay) / full, -(bx - ax) / full], k, s, len, t: s / len });
    }
  };
  const corner = (c, cx, cy, a0) => {
    for (let i = 1; i < 4; i++) {
      const a = a0 + (Math.PI / 2) * (i / 4);
      base.push({ p: [cx + r0 * Math.cos(a), cy + r0 * Math.sin(a)], n: [Math.cos(a), Math.sin(a)], c, phi: i / 4 });
    }
  };
  side(0, X0, Y0, X1, Y0); corner(0, X1 - r0, Y0 + r0, -Math.PI / 2);
  side(1, X1, Y0, X1, Y1); corner(1, X1 - r0, Y1 - r0, 0);
  side(2, X1, Y1, X0, Y1); corner(2, X0 + r0, Y1 - r0, Math.PI / 2);
  side(3, X0, Y1, X0, Y0); corner(3, X0 + r0, Y0 + r0, Math.PI);

  // ── room: how far each point may still grow ──
  let squeezed = 0;
  for (const b of base) {
    let lim = Infinity;
    if (b.n[0] > 1e-6) lim = Math.min(lim, (x + w + max.R - b.p[0]) / b.n[0]);
    if (b.n[0] < -1e-6) lim = Math.min(lim, (x - max.L - b.p[0]) / b.n[0]);
    if (b.n[1] > 1e-6) lim = Math.min(lim, (y + h + max.B - b.p[1]) / b.n[1]);
    if (b.n[1] < -1e-6) lim = Math.min(lim, (y - max.T - b.p[1]) / b.n[1]);
    if (lim < -1e-6) throw new Error('island ' + seed + ': max' + SIDES[b.k ?? b.c] + ' leaves less than the ' + pad + ' mm shoulder');
    b.lim = Math.max(0, lim);
    b.soft = Math.max(0, Math.min(b.lim, env ? env.soft(b.p, b.n) : Infinity));
    if (env && !env.ok(b.p)) squeezed++;
  }

  // ── one shoulder, swell and profile per side ──
  // corners that are cut sharp instead of rounded into a headland
  const sharp = [0, 1, 2, 3].map(() => rnd() >= 0.78);
  const sides = SIDES.map((name, k) => {
    const pts = base.filter((b) => b.k === k);
    const room = Math.max(...pts.map((b) => b.soft));
    const shoulder = pad + Math.min(opt.padCap - pad, U(opt.rho[0], opt.rho[1]) * room);
    const amp = Math.max(0, Math.min(opt.var, (room - (shoulder - pad)) * U(0.35, 0.95)));
    const full = k % 2 === 0 ? X1 - X0 : Y1 - Y0;
    const f = Math.max(0.7, full / 70);
    const p1 = rnd(), p2 = rnd(), p3 = rnd();
    const fine = (t) => 0.5 + 0.5 * Math.sin(2 * Math.PI * (3.1 * f * t + p3));
    const bumps = (t) => 0.5 + 0.5 * (0.6 * Math.sin(2 * Math.PI * (f * t + p1)) + 0.4 * Math.sin(2 * Math.PI * (2.1 * f * t + p2)));
    const a = 0.1 + 0.8 * rnd(), b = 0.1 + 0.8 * rnd();
    const pw = 0.7 + 1.1 * rnd();
    let kind;
    if (room < 1) kind = 'flat';
    else {
      const kinds = full < 110 ? ['bumps', 'ramp', 'arch', 'waist', 'ramp', 'bumps'] : ['bumps', 'ramp', 'swell', 'swell', 'bumps', 'arch', 'waist'];
      kind = kinds[Math.floor(rnd() * kinds.length)];
    }
    const g = {
      bumps,
      ramp: (t) => a + (b - a) * t,
      arch: (t) => 0.1 + 0.9 * Math.pow(Math.max(0, Math.sin(Math.PI * t)), pw),
      waist: (t) => 0.95 - 0.82 * Math.pow(Math.max(0, Math.sin(Math.PI * t)), pw),
      swell: (t) => 0.5 + 0.5 * Math.sin(2 * Math.PI * (f * t + p1)),
      flat: () => 0.1,
    }[kind];
    // lobes: capes along the side, and a rounded corner where the corner is not cut. Between the
    // lobes the coast falls back to the shoulder, so the outline is a coast, not a margin.
    const lobes = [];
    const nl = Math.max(1, Math.round(full / U(opt.lobeN[0], opt.lobeN[1])));
    for (let j = 0; j < nl; j++) lobes.push({ at: (j + U(0.15, 0.85)) / nl, w: U(opt.lobeW[0], opt.lobeW[1]) / full });
    if (!sharp[k]) lobes.push({ at: 0, w: U(6, 12) / full });
    if (!sharp[(k + 1) % 4]) lobes.push({ at: 1, w: U(6, 12) / full });
    const lobed = (t) => {
      let m = 0;
      for (const l of lobes) { const u = 1 - Math.abs(t - l.at) / l.w; if (u > 0) m = Math.max(m, u * u * (3 - 2 * u)); }
      return m;
    };
    const gg = (t) => Math.min(1, Math.max(0, opt.base + (1 - opt.base) * lobed(t) * (0.6 + 0.4 * g(t)) + 0.12 * (fine(t) - 0.5)));
    for (const q of pts) { q.g = gg(q.t); q.want0 = shoulder + amp * q.g; }
    return { name, pts, room, shoulder, amp, kind };
  });

  // ── what the coast wants ──
  // With an env, the room each point really has decides how far the coast may go, and the shape only
  // decides how much of that room it takes: a mix of the side's profile and the island's own noise,
  // so the coast bulges into the water where both are high, falls back to the shoulder where they
  // are low, and facing coasts do not bulge at the same place. Without an env (the CLI) the profile
  // is read as millimetres.
  const grow = (p) => (env && env.grow ? Math.max(0, Math.min(1, env.grow(p))) : 1);
  const shape = (q) => Math.max(0, Math.min(1, q.g * (0.35 + 0.65 * grow(q.p))));
  // even where the shape is lowest the coast keeps a third of the room, so no side ever falls back
  // to a straight line at the shoulder
  const reach = (q, f) => (env ? pad + Math.max(0, q.soft - 0.3) * (opt.floor + (1 - opt.floor) * Math.max(0, Math.min(1, f))) : pad + (q.want0 - pad) * grow(q.p));
  for (const q of base) if (q.g !== undefined) q.want = reach(q, shape(q));
  // where a corner is not cut sharp, the coast at its two ends takes a full share of the room, so
  // the corner can carry a large radius (an island, not a box)
  for (const k of [0, 1, 2, 3]) {
    const pts = sides[k].pts;
    if (!sharp[k]) pts[0].want = reach(pts[0], Math.max(shape(pts[0]), 0.8));
    if (!sharp[(k + 1) % 4]) pts[pts.length - 1].want = reach(pts[pts.length - 1], Math.max(shape(pts[pts.length - 1]), 0.8));
  }

  // ── corners: a radius that the shoulder allows, or a cape ──
  const acc = [0];
  for (let i = 1; i <= base.length; i++) {
    const a = base[i - 1].p, b = base[i % base.length].p;
    acc.push(acc[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = acc[base.length];
  const features = [];
  const corners = [];
  for (let c = 0; c < 4; c++) {
    const a = sides[c], b = sides[(c + 1) % 4];
    const ea = a.pts[a.pts.length - 1].want, eb = b.pts[0].want;
    const pc = Math.max(pad, Math.min(ea, eb));
    const half = Math.min(a.pts[0].len / 2 + r0, b.pts[0].len / 2 + r0);
    const rLim = (Math.SQRT2 * pc - minPad - 0.25) / (Math.SQRT2 - 1);
    let R = Math.max(r0, Math.min(rLim * U(opt.round[0], opt.round[1]), half, 34));
    const mid = base.find((q) => q.c === c && q.phi === 0.5);
    let cape = false;
    if (rnd() < opt.cornerCape && mid.soft + pad - pc > 3) {
      R = r0;
      cape = true;
      features.push({ at: acc[base.indexOf(mid)], half: 4.5, len: Math.min(opt.capeLen * U(0.9, 1.8), mid.soft + pad - pc - 0.3), sign: +1, shape: 'point' });
    }
    corners.push({ c, pc, R, ea, eb, cape });
    const ea0 = a.pts[a.pts.length - 1].want0, eb0 = b.pts[0].want0;
    const fa = shape(a.pts[a.pts.length - 1]), fb = shape(b.pts[0]);
    for (const q of base) if (q.c === c) q.want = env ? reach(q, fa + (fb - fa) * q.phi) : pad + (ea0 + (eb0 - ea0) * q.phi - pad) * grow(q.p);
  }

  // ── capes, lobes and bays, placed by distance along the coast ──
  const add = (sign, count, halfBase, lenBase, shape, where) => {
    for (let n = 0; n < count; n++) {
      for (let tries = 0; tries < 16; tries++) {
        const at = rnd() * total;
        let i = 0;
        while (i < base.length - 1 && acc[i + 1] < at) i++;
        const q = base[i];
        if (where && !where(q)) continue;
        const half = Math.max(3, halfBase * U(0.6, 1.4));
        const want = lenBase * U(0.6, 1.4);
        const len = sign > 0 ? Math.min(want, q.soft + pad - q.want - 0.3) : Math.min(want, q.want - pad);
        if (len < 1) continue;
        features.push({ at, half, len, sign, shape });
        break;
      }
    }
  };
  add(+1, opt.lobes, 14, opt.lobeLen, 'round');
  add(+1, opt.capes, 5.5, opt.capeLen, 'point');
  add(-1, opt.bays, 7, opt.bayLen, 'round', (q) => q.want - pad > 2.5);

  for (let i = 0; i < base.length; i++) {
    let d = base[i].want;
    for (const f of features) {
      let ds = Math.abs(acc[i] - f.at);
      ds = Math.min(ds, total - ds);
      if (ds < f.half) { const u = 1 - ds / f.half; d += f.sign * f.len * (f.shape === 'point' ? Math.pow(u, 1.6) : u * u * (3 - 2 * u)); }
    }
    base[i].d = d + (rnd() - 0.5) * 2 * opt.rough;
  }

  // ── rounded corners: the coast follows an arc of radius R around the rectangle's corner ──
  for (const { c, pc, R, cape } of corners) {
    if (cape) continue;
    const cut = (q, dist) => {
      const u = R - pc - dist;
      if (u <= 0) return;
      q.d = Math.min(q.d, Math.max(pad, pc - R + Math.sqrt(Math.max(0, R * R - u * u))));
    };
    const a = sides[c], b = sides[(c + 1) % 4];
    for (const q of a.pts) cut(q, q.len - q.s);
    for (const q of b.pts) cut(q, q.s);
    const cc = [x + w * CORNER[c][0], y + h * CORNER[c][1]];
    const C = [cc[0] - (R - pc) * (ALONG[c][0] + ALONG[(c + 1) % 4][0]), cc[1] - (R - pc) * (ALONG[c][1] + ALONG[(c + 1) % 4][1])];
    for (const q of base) {
      if (q.c !== c) continue;
      const vx = q.p[0] - C[0], vy = q.p[1] - C[1];
      const bq = vx * q.n[0] + vy * q.n[1];
      const cq = vx * vx + vy * vy - R * R;
      q.d = Math.max(pad, pad - bq + Math.sqrt(Math.max(0, bq * bq - cq)));
    }
  }

  const pts = base.map((b) => {
    const d = Math.max(pad, Math.min(b.d, pad + b.soft - 0.3, pad + b.lim - 0.3));
    return [+(b.p[0] + b.n[0] * (d - pad)).toFixed(1), +(b.p[1] + b.n[1] * (d - pad)).toFixed(1)];
  });

  if (pts.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) {
    const who = base.map((b, i) => ({ b, i })).filter(({ i }) => !Number.isFinite(pts[i][0]))
      .map(({ b, i }) => i + ':' + (b.k ?? 'c' + b.c) + ' w0=' + b.want0 + ' w=' + b.want + ' d=' + b.d + ' soft=' + b.soft + ' lim=' + b.lim);
    throw new Error('island ' + seed + ': coast points are not numbers: ' + who.join(' | '));
  }

  // ── verify against the spline the kit will draw ──
  for (let pass = 0; pass < 80; pass++) {
    const ring = spline(pts);
    let worst = Infinity, wi = -1, bad = Infinity, bi = -1;
    ring.forEach((p, k) => {
      const c = clearance(rect, p[0], p[1]);
      if (c < worst) { worst = c; wi = k; }
      if (env && c > bad && !env.ok(p)) { bad = c; bi = k; }
    });
    const out = worst < minPad - 0.02;                       // dips into the rectangle: push outwards
    const inn = !out && bi >= 0;                             // too close to a neighbour: pull inwards
    if (!out && !inn) {
      const cornersOk = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].every(([cx, cy]) => inside(ring, cx, cy));
      if (!cornersOk) throw new Error('island ' + seed + ': outline does not enclose its rectangle');
      const box = ringBox(ring);
      return {
        pts,
        ring,
        clearance: worst,
        box,
        // how far the coast reaches on each side (mm beyond the rectangle)
        ext: { L: x - box.x0, R: box.x1 - (x + w), T: y - box.y0, B: box.y1 - (y + h) },
        profile: sides.map((s) => s.kind).join(' '),
        // 1 = a plain rectangle, lower = a more irregular outline
        rectangularity: ringArea(ring) / (box.w * box.h),
        squeezed,
      };
    }
    const target = ring[out ? wi : bi];
    const dir = out ? 1 : -1;
    const near = pts.map((p, i) => ({ i, d: Math.hypot(p[0] - target[0], p[1] - target[1]) })).sort((a, b) => a.d - b.d).slice(0, 3);
    const step = out ? Math.min(3, minPad - worst + 0.4) : 0.8;
    for (const { i } of near) {
      const n = base[i].n;
      pts[i] = [+(pts[i][0] + n[0] * step * dir).toFixed(1), +(pts[i][1] + n[1] * step * dir).toFixed(1)];
    }
  }
  throw new Error('island ' + seed + ': could not settle the coast (rectangle clearance ' + minPad + ' mm, neighbours)');
}

export function blob(cx, cy, rx, ry, seed, o = {}) {
  const { rough = 0.25, n = 10 } = o;
  const rnd = rng(seed);
  const ph = rnd() * 6.283;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + (rnd() - 0.5) * 0.25;
    const k = 1 + rough * (0.7 * Math.sin(2 * a + ph) + (rnd() - 0.5) * 1.6);
    pts.push([+(cx + Math.cos(a) * rx * k).toFixed(1), +(cy + Math.sin(a) * ry * k).toFixed(1)]);
  }
  return pts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (argv[0] === 'blob') {
    const [, cx, cy, rx, ry, seed] = argv;
    const o = {};
    for (const a of argv.slice(6)) { const [k, v] = a.split('='); o[k] = +v; }
    process.stdout.write('[' + blob(+cx, +cy, +rx, +ry, seed, o).map((p) => '[' + p[0] + ', ' + p[1] + ']').join(', ') + ']\n');
  } else {
    const [x, y, w, h, seed] = argv;
    const o = { max: {} };
    for (const a of argv.slice(5)) {
      const [k, v] = a.split('=');
      if (k.startsWith('max')) o.max[k.slice(3)] = +v;
      else if (k === 'rho' || k === 'round') o[k] = v;
      else o[k] = +v;
    }
    const res = island({ x: +x, y: +y, w: +w, h: +h }, seed, o);
    process.stdout.write('[' + res.pts.map((p) => '[' + p[0] + ', ' + p[1] + ']').join(', ') + ']\n');
  }
}
