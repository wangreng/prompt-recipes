// Dev helper (not part of the build): the parts of laying out a page map that are easier on a
// raster than in closed form.
//
// A Grid holds one byte per 0.5 mm cell of the map (1 = land, or anything solid that a coast has to
// keep clear of). fieldOf() turns it into the distance in millimetres from every cell to the nearest
// solid cell (5-7-11 chamfer, two passes). Everything else here works on that field: seaRoute()
// finds a way through open water, findSpot() the free place nearest to a wish.
export const CELL = 0.5;

export class Grid {
  constructor(w, h, cell = CELL) {
    this.w = w;
    this.h = h;
    this.cell = cell;
    this.nx = Math.ceil(w / cell - 1e-9);
    this.ny = Math.ceil(h / cell - 1e-9);
    this.a = new Uint8Array(this.nx * this.ny);
    this.unit = cell / 5;                 // chamfer units -> millimetres
  }
  ix(x) { const i = Math.floor(x / this.cell); return i < 0 ? 0 : i >= this.nx ? this.nx - 1 : i; }
  iy(y) { const j = Math.floor(y / this.cell); return j < 0 ? 0 : j >= this.ny ? this.ny - 1 : j; }
  rect(x0, y0, x1, y1, v = 1) {
    const i0 = this.ix(x0), i1 = this.ix(x1), j0 = this.iy(y0), j1 = this.iy(y1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.a[j * this.nx + i] = v;
  }
  circle(cx, cy, r, v = 1) {
    const i0 = this.ix(cx - r), i1 = this.ix(cx + r), j0 = this.iy(cy - r), j1 = this.iy(cy + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = (i + 0.5) * this.cell - cx, dy = (j + 0.5) * this.cell - cy;
      if (dx * dx + dy * dy <= r * r) this.a[j * this.nx + i] = v;
    }
  }
  // a closed outline given as dense samples: scanline fill
  ring(pts, v = 1) {
    let y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const j0 = this.iy(y0), j1 = this.iy(y1);
    for (let j = j0; j <= j1; j++) {
      const y = (j + 0.5) * this.cell, xs = [];
      for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) {
        const a = pts[k], b = pts[i];
        if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = this.ix(xs[k]), i1 = this.ix(xs[k + 1]);
        for (let i = i0; i <= i1; i++) this.a[j * this.nx + i] = v;
      }
    }
  }
}

// Distance to the nearest solid cell, in millimetres, for every cell of the grid.
export function fieldOf(grid) {
  const nx = grid.nx, ny = grid.ny, a = grid.a;
  const d = new Float64Array(nx * ny);
  const INF = 1e7;
  for (let i = 0; i < a.length; i++) d[i] = a[i] ? 0 : INF;
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      if (d[i] === 0) continue;
      let v = d[i];
      if (x > 0 && d[i - 1] + 5 < v) v = d[i - 1] + 5;
      if (y > 0) {
        if (d[i - nx] + 5 < v) v = d[i - nx] + 5;
        if (x > 0 && d[i - nx - 1] + 7 < v) v = d[i - nx - 1] + 7;
        if (x < nx - 1 && d[i - nx + 1] + 7 < v) v = d[i - nx + 1] + 7;
      }
      d[i] = v;
    }
  }
  for (let y = ny - 1; y >= 0; y--) {
    for (let x = nx - 1; x >= 0; x--) {
      const i = y * nx + x;
      if (d[i] === 0) continue;
      let v = d[i];
      if (x < nx - 1 && d[i + 1] + 5 < v) v = d[i + 1] + 5;
      if (y < ny - 1) {
        if (d[i + nx] + 5 < v) v = d[i + nx] + 5;
        if (x < nx - 1 && d[i + nx + 1] + 7 < v) v = d[i + nx + 1] + 7;
        if (x > 0 && d[i + nx - 1] + 7 < v) v = d[i + nx - 1] + 7;
      }
      d[i] = v;
    }
  }
  return { grid, d };
}

export function dist(f, x, y) {
  const g = f.grid;
  return f.d[g.iy(y) * g.nx + g.ix(x)] * g.unit;
}

// Smallest distance to land anywhere inside a box.
export function minIn(f, x0, y0, x1, y1) {
  const g = f.grid;
  const i0 = g.ix(x0), i1 = g.ix(x1), j0 = g.iy(y0), j1 = g.iy(y1);
  let m = Infinity;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const v = f.d[j * g.nx + i];
      if (v < m) m = v;
    }
  }
  return m * g.unit;
}

// Smooth value noise in [0, 1] with a lattice of the given cell size (mm).
export function vnoise(seed) {
  let s = 0;
  for (const c of String(seed)) s = (Math.imul(s, 31) + c.charCodeAt(0)) >>> 0;
  const h = (i, j) => {
    let t = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + s) | 0;
    t = Math.imul(t ^ (t >>> 13), 1274126177);
    t ^= t >>> 16;
    return (t >>> 0) / 4294967296;
  };
  return (x, y, cell) => {
    const fx = x / cell, fy = y / cell;
    const i = Math.floor(fx), j = Math.floor(fy);
    const u = fx - i, v = fy - j;
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1);
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
  };
}

function astar(g, d, from, to, clear) {
  const nx = g.nx, ny = g.ny, cell = g.cell, unit = g.unit;
  const N = nx * ny;
  const gs = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  const hf = [], hi = [];
  const swap = (p, q) => { const tf = hf[p]; hf[p] = hf[q]; hf[q] = tf; const ti = hi[p]; hi[p] = hi[q]; hi[q] = ti; };
  const push = (f, i) => {
    let k = hf.length;
    hf.push(f); hi.push(i);
    while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= hf[k]) break; swap(p, k); k = p; }
  };
  const pop = () => {
    const top = hi[0];
    const lf = hf.pop(), li = hi.pop();
    if (hf.length) {
      hf[0] = lf; hi[0] = li;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < hf.length && hf[l] < hf[m]) m = l;
        if (r < hf.length && hf[r] < hf[m]) m = r;
        if (m === k) break;
        swap(m, k); k = m;
      }
    }
    return top;
  };
  const tx = to % nx, ty = Math.floor(to / nx);
  const hcost = (i) => Math.hypot((i % nx) - tx, Math.floor(i / nx) - ty) * cell;
  const open = (i) => d[i] * unit >= clear;
  gs[from] = 0;
  push(hcost(from), from);
  let visited = 0;
  while (hf.length) {
    const cur = pop();
    if (done[cur]) continue;
    done[cur] = 1;
    if (cur === to) break;
    if (++visited > 800000) return null;
    const cx = cur % nx, cy = Math.floor(cur / nx);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= nx || y >= ny) continue;
        const n = y * nx + x;
        if (done[n] || !open(n)) continue;
        if (dx && dy && (!open(cy * nx + x) || !open(y * nx + cx))) continue;   // no cutting corners
        const room = Math.max(0.5, d[n] * unit - clear + 0.5);
        const step = (dx && dy ? 1.41421356 : 1) * cell * (1 + 5 / room);
        const ng = gs[cur] + step;
        if (ng < gs[n]) { gs[n] = ng; prev[n] = cur; push(ng + hcost(n), n); }
      }
    }
  }
  if (!done[to]) return null;
  const path = [];
  for (let i = to; i !== -1; i = prev[i]) path.push(i);
  return path.reverse();
}

// A path through water that keeps `clear` mm from every coast, from waypoint to waypoint.
// Returns the cell centres along the way, or null when there is no such path.
export function seaRoute(f, pts, clear) {
  const g = f.grid, nx = g.nx, ny = g.ny, cell = g.cell, unit = g.unit, d = f.d;
  const snap = (p) => {
    const ci = g.ix(p[0]), cj = g.iy(p[1]);
    for (let r = 0; r <= 60; r++) {
      let best = -1, bd = Infinity;
      for (let j = cj - r; j <= cj + r; j++) {
        for (let i = ci - r; i <= ci + r; i++) {
          if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
          const k = j * nx + i;
          if (d[k] * unit < clear) continue;
          const dd = Math.hypot((i + 0.5) * cell - p[0], (j + 0.5) * cell - p[1]);
          if (dd < bd) { bd = dd; best = k; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  };
  const centre = (k) => [((k % nx) + 0.5) * cell, (Math.floor(k / nx) + 0.5) * cell];
  let from = snap(pts[0]);
  if (from < 0) return null;
  const out = [centre(from)];
  for (let s = 1; s < pts.length; s++) {
    const to = snap(pts[s]);
    if (to < 0) return null;
    const leg = astar(g, d, from, to, clear);
    if (!leg) return null;
    for (let k = 1; k < leg.length; k++) out.push(centre(leg[k]));
    from = to;
  }
  return out;
}

function clearLine(f, a, b, clear) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (f.grid.cell * 0.5)));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    if (dist(f, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) < clear) return false;
  }
  return true;
}

// Keep only the corners of a path that are needed to stay clear of the coast.
export function simplify(f, path, clear) {
  const out = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let j = Math.min(path.length - 1, i + 240);
    while (j > i + 1 && !clearLine(f, path[i], path[j], clear)) j--;
    out.push(path[j]);
    i = j;
  }
  return out;
}

// Evenly spaced points along a polyline (the first and last are kept).
export function resample(path, step) {
  const out = [path[0].slice()];
  let carry = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-9) continue;
    let t = step - carry;
    while (t <= L) {
      out.push([a[0] + (b[0] - a[0]) * (t / L), a[1] + (b[1] - a[1]) * (t / L)]);
      t += step;
    }
    carry = L - (t - step);
  }
  const last = path[path.length - 1], tail = out[out.length - 1];
  if (out.length > 1 && Math.hypot(last[0] - tail[0], last[1] - tail[1]) < step * 0.4) out[out.length - 1] = last.slice();
  else out.push(last.slice());
  return out;
}

export function boxesTouch(a, b, gap) {
  return a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;
}

// The free anchor nearest to a wish. `rel` is the box of the thing relative to its anchor (mm); a
// candidate is free when the box keeps `margin` mm from the nearest coast and `gap` mm from every
// box already taken. Returns { x, y, box, moved } or null.
export function findSpot(f, rel, prefer, taken, o = {}) {
  const margin = o.margin ?? 3, gap = o.gap ?? 1.5, step = o.step ?? 1.5, radius = o.radius ?? 80;
  const g = f.grid;
  const i0 = Math.max(0, Math.ceil(-rel.x0 / step)), i1 = Math.floor((g.w - rel.x1) / step);
  const j0 = Math.max(0, Math.ceil(-rel.y0 / step)), j1 = Math.floor((g.h - rel.y1) / step);
  const cands = [];
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const x = i * step, y = j * step;
      const dd = Math.hypot(x + (rel.x0 + rel.x1) / 2 - prefer[0], y + (rel.y0 + rel.y1) / 2 - prefer[1]);
      if (dd <= radius) cands.push([dd, x, y]);
    }
  }
  cands.sort((p, q) => p[0] - q[0]);
  for (const c of cands) {
    const box = { x0: c[1] + rel.x0, y0: c[2] + rel.y0, x1: c[1] + rel.x1, y1: c[2] + rel.y1 };
    if (minIn(f, box.x0, box.y0, box.x1, box.y1) < margin) continue;
    if (taken.some((t) => boxesTouch(box, t, gap))) continue;
    return { x: c[1], y: c[2], box, moved: c[0] };
  }
  return null;
}
