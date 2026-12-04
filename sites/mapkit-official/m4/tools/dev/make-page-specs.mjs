#!/usr/bin/env node
// Dev helper (not part of the build): writes specs/page-desktop.yaml and specs/page-mobile.yaml and
// keeps the block coordinates in src/index.html in step with them.
//
// The page layout lives in two places that must agree: the HTML blocks in src/index.html (positions
// in map millimetres, as --dx/--dy/--dw and --mx/--my/--mw) and the islands in these specs. This
// script keeps them in one table so the two never drift. It only writes the YAML and the block
// coordinates; the build reads the YAML.
//
// How a coast is drawn (the islands have to read as islands, not as cards with a margin):
//   * one 0.5 mm raster of the whole map holds everything solid (the frame band, the cartouche, the
//     compass, every other block's base rectangle) and the distance to it (pagegeo.mjs);
//   * every island grows outwards from its own rectangle until the water it owes its neighbours is
//     left: a channel of W mm (a slow noise, 3 to 6 mm on the desktop chart) and half the room;
//   * a second noise, private to each island, makes the same coast bulge and retreat along its
//     length, so channels meander and no island is a rectangle with a margin;
//   * then the route, the islets, the illustrations, the sea labels and the waves are placed in the
//     water that is left, each one checked against the distance field, so nothing floats over land.
//
// usage: node tools/dev/make-page-specs.mjs [--declared]
//   reads tmp/layout/measured.json (block rectangles in mm, written by tools/dev/layout.cjs) and
//   sizes every island so the measured block fits inside it.
//   --declared  ignore the measurements and use the declared heights (the first pass, which gives
//               layout.cjs a page to measure); nothing is verified in that pass.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { island, blob, spline, inside, ringBox, rng } from './island.mjs';
import { Grid, fieldOf, dist, minIn, vnoise, seaRoute, simplify, resample, findSpot, boxesTouch } from './pagegeo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const cli = path.join(root, 'kit', 'bin', 'cli.js');
const DECLARED = process.argv.includes('--declared');
const layoutDir = path.join(root, 'tmp', 'layout');
const measuredFile = path.join(layoutDir, 'measured.json');
const measured = !DECLARED && fs.existsSync(measuredFile) ? JSON.parse(fs.readFileSync(measuredFile, 'utf8')) : null;
if (!DECLARED && !measured) {
  console.error('no tmp/layout/measured.json: run tools/dev/layout.cjs first, or pass --declared for the first pass');
  process.exit(1);
}

const JAPAN_RATIO = (() => {
  const f = path.join(root, 'build', 'diag', 'japan.json');
  if (!fs.existsSync(f)) return 1540 / 1400;
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  return (d.canvas.w * d.canvas.ppm) / (d.canvas.h * d.canvas.ppm);
})();

function elementBounds() {
  const r = spawnSync(process.execPath, [cli, 'inspect', 'elements', '--json'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('kit inspect elements failed: ' + (r.stderr || r.stdout));
  const out = {};
  for (const e of JSON.parse(r.stdout).elements) out[e.name] = e.bounds;
  return out;
}
const BOUNDS = elementBounds();

const r1 = (v) => Math.round(v * 10) / 10;
const pts = (arr) => '[' + arr.map((p) => '[' + r1(p[0]) + ', ' + r1(p[1]) + ']').join(', ') + ']';
const q = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Label boxes as the kit draws them, in millimetres relative to the label's anchor (x from the
// anchor, ascent and descent from the baseline). Measured once with a probe render, cached by
// id@size in tmp/layout/labels.json.
function labelBoxes(wanted) {
  fs.mkdirSync(layoutDir, { recursive: true });
  const file = path.join(layoutDir, 'labels.json');
  let cache = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const todo = wanted.filter((w) => !cache[w.key]);
  if (todo.length) {
    let y = 6;
    const byId = {};
    const lines = todo.map((w, i) => {
      y += w.size * 1.6;
      w.ax = w.align === 'center' ? 150 : 16;
      w.ay = y;
      byId['L' + i] = w;
      return '  - { id: L' + i + ', text: ' + q(w.text) + ', x: ' + w.ax + ', y: ' + r1(w.ay) + ', size: ' + w.size +
        (w.kind ? ', kind: ' + w.kind : '') + (w.face ? ', face: ' + w.face : '') + ', align: ' + w.align + ', fixed: true }';
    });
    const spec = [
      'schemaVersion: 1',
      'meta: { id: probe-labels, title: probe, lang: en, seed: probe }',
      'canvas: { w: 300, h: ' + Math.ceil(y + 8) + ', ppm: 4, border: false }',
      'style: { preset: vintage-atlas }',
      'labels:',
      ...lines,
      'layout: { autoPlace: false, avoidOverlap: false, padding: 1.5 }',
      '',
    ].join('\n');
    const yf = path.join(layoutDir, 'probe-labels.yaml'), pf = path.join(layoutDir, 'probe-labels.png'), jf = path.join(layoutDir, 'probe-labels.json');
    fs.writeFileSync(yf, spec);
    const r = spawnSync(process.execPath, [cli, 'render', yf, '-o', pf, '--fast', '--diagnostics', jf], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error('label probe failed: ' + (r.stderr || r.stdout));
    for (const it of JSON.parse(fs.readFileSync(jf, 'utf8')).items) {
      const w = byId[it.id];
      if (!w || (it.kind !== 'label' && it.kind !== 'seaLabel')) continue;
      cache[w.key] = { x0: +(it.x0 - w.ax).toFixed(2), x1: +(it.x1 - w.ax).toFixed(2), asc: +(w.ay - it.y0).toFixed(2), desc: +(it.y1 - w.ay).toFixed(2) };
    }
    for (const w of todo) {
      if (cache[w.key]) continue;
      const half = (w.text.length * w.size * 0.75) / 2;
      cache[w.key] = { x0: w.align === 'center' ? -half : 0, x1: w.align === 'center' ? half : 2 * half, asc: +(w.size * 0.8).toFixed(2), desc: +(w.size * 0.25).toFixed(2), estimated: true };
      console.warn('note: label ' + w.key + ' is missing from the probe diagnostics, using an estimate');
    }
    fs.writeFileSync(file, JSON.stringify(cache, null, 1));
  }
  return cache;
}

// ─────────────────────────────────────────────────────────────── desktop (300 mm wide)
const step = (key, n, text, x, nudge) => ({
  key, id: key, x, w: 76, top: 12, h: 10, nudge,
  labels: [{ id: n, text, dx: 0, dy: 7, size: 4.4, face: 'serif-bold' }],
});
const DESKTOP = {
  name: 'desktop',
  W: 300,
  first: 187.5,          // 900 px at 1440 wide
  tail: 14,
  title: 'handdrawn-map-kit — desktop chart',
  seed: 'page-desktop-3',
  border: { pad: 3.8, inner: 6.4, clear: 3.0 },
  cartouche: { x: 14, y: 10, w: 88, h: 24 },
  compass: { x: 270, y: 22, r: 6.5 },
  island: { pad: 2.8, padCap: 12, var: 9, capes: 3, capeLen: 6, lobes: 2, lobeLen: 8, bays: 2, bayLen: 4, rough: 0.6, spacing: 5.5 },
  water: { hard: 3.0, vary: 3.0, cell: 55, share: 0.5, cap: 20 },
  noiseCell: 50,
  sea: { margin: 3.2, gap: 1.6, step: 1.5, radius: 70, deep: 3.0 },
  titlePad: 7,
  titleGap: 2.2,
  rows: [
    { name: 'hero', y: 41, firstScreen: true, blocks: [
      { key: 'hero', id: 'hero', x: 18, w: 138, top: 48, h: 10, labels: [
        { id: 'h1', text: 'Hand-drawn', dx: 0, dy: 14, size: 12, face: 'serif-bold' },
        { id: 'h2', text: 'maps, drawn', dx: 0, dy: 28.5, size: 12, face: 'serif-bold' },
        { id: 'h3', text: 'by your agent.', dx: 0, dy: 43, size: 12, face: 'serif-bold' },
      ] },
      { key: 'plate', id: 'plate', x: 198, w: 78, top: 0, h: 10, inset: 3 },
    ] },
    { name: 'agent', gap: 16, firstScreen: true, blocks: [{ key: 'agent', id: 'agent', x: 18, w: 264, top: 0, h: 10 }] },
    { name: 'title-loop', gap: 40, title: { id: 't-loop', text: 'How an agent calls it', size: 6.5, cx: 150 } },
    { name: 'loop-a', gap: 46, blocks: [step('step1', 's1', '1. Inspect', 18), step('step2', 's2', '2. Write the spec', 112, -3), step('step3', 's3', '3. Plan', 206, 4)] },
    { name: 'loop-b', gap: 48, blocks: [step('step4', 's4', '4. Render and read', 112, -2), step('step5', 's5', '5. Fix and finish', 206, 4)] },
    { name: 'title-kit', gap: 40, title: { id: 't-kit', text: "What's in the kit", size: 6.5, cx: 150 } },
    { name: 'facts-a', gap: 46, blocks: [
      { key: 'fact-geo', id: 'fact-geo', x: 18, w: 110, top: 0, h: 10 },
      { key: 'fact-ill', id: 'fact-ill', x: 152, w: 130, top: 0, h: 10 },
    ] },
    { name: 'facts-b', gap: 46, blocks: [{ key: 'fact-styles', id: 'fact-styles', x: 18, w: 264, top: 0, h: 10 }] },
    { name: 'facts-c', gap: 46, blocks: [
      { key: 'fact-type', id: 'fact-type', x: 18, w: 72, top: 0, h: 10 },
      { key: 'fact-layout', id: 'fact-layout', x: 114, w: 72, top: 0, h: 10, nudge: 4 },
      { key: 'fact-deps', id: 'fact-deps', x: 210, w: 72, top: 0, h: 10, nudge: -3 },
    ] },
    { name: 'title-ask', gap: 40, title: { id: 't-ask', text: 'Ask for a map', size: 6.5, cx: 150 } },
    { name: 'cards', gap: 46, blocks: [
      { key: 'card1', id: 'card1', x: 18, w: 80, top: 0, h: 10 },
      { key: 'card2', id: 'card2', x: 114, w: 76, top: 0, h: 10, nudge: 5 },
      { key: 'card3', id: 'card3', x: 208, w: 74, top: 0, h: 10, nudge: -3 },
    ] },
    { name: 'tail', gap: 46, blocks: [
      { key: 'quick', id: 'quick', x: 18, w: 120, top: 0, h: 10 },
      { key: 'made', id: 'made', x: 162, w: 120, top: 0, h: 10, nudge: 6 },
    ] },
    { name: 'colophon', gap: 40, blocks: [{ key: 'colophon', id: 'colophon', x: 18, w: 264, top: 0, h: 10 }] },
  ],
  // the loop back: from the last step, west under the fourth, then north to the first
  route: {
    clear: 1.8,
    // step 5 loops back to step 1: west along the strait under the fourth step, north between the
    // first and the fourth, then west under the first. The lanes are stamped into the shared grid
    // so the islands leave a way through; pts are the waypoints the route is pulled through.
    plan: (lay, gapMid) => {
      const y = gapMid('loop-b', 'title-kit'), b = lay.blocks.step1.base.y1 + 11;
      const s5 = lay.blocks.step5.rect, s1 = lay.blocks.step1.rect;
      return {
        lanes: [[100, y - 1.2, 246, y + 1.2], [101.8, b, 104.2, y], [58, b - 1.2, 104.2, b + 1.2]],
        pts: [[s5.x + s5.w * 0.5, s5.y + s5.h + 2.2], [103, y], [103, b], [s1.x + s1.w * 0.62, s1.y + s1.h + 9]],
      };
    },
  },
  seaLabels: [
    { id: 'sea-top', text: 'A CHART OF THE KIT ITSELF', size: 3.2, prefer: [182, 15.5] },
    { id: 'sea-loop', text: 'until overlapCount is 0', size: 3.0, prefer: { gap: ['title-loop', 'loop-a'], x: 150 } },
    { id: 'sea-data', text: 'THE SEA OF DATA', size: 3.0, prefer: { gap: ['title-kit', 'facts-a'], x: 190 } },
  ],
  elements: [
    { id: 'sailboat', type: 'sailboat', scale: 0.5, prefer: [128, 24] },
    { id: 'balloon', type: 'hotAirBalloon', scale: 0.45, prefer: [178, 62] },
    { id: 'crane', type: 'crane', scale: 0.45, prefer: [178, 100] },
    { id: 'fish-hero', type: 'fish', scale: 0.5, prefer: [178, 134] },
    { id: 'fish-loop', type: 'fish', scale: 0.5, prefer: { gap: ['title-loop', 'loop-a'], x: 50 } },
    { id: 'whale', type: 'whale', scale: 0.5, prefer: { gap: ['loop-a', 'loop-b'], x: 75 } },
    { id: 'ship', type: 'ship', scale: 0.45, prefer: { gap: ['loop-a', 'loop-b'], x: 250, dy: -4 } },
    { id: 'koi', type: 'koi', scale: 0.6, prefer: { gap: ['title-kit', 'facts-a'], x: 60 } },
    { id: 'fish-ask', type: 'fish', scale: 0.5, prefer: { gap: ['title-ask', 'cards'], x: 60 } },
    { id: 'koi-made', type: 'koi', scale: 0.6, prefer: { gap: ['cards', 'tail'], x: 150 } },
  ],
  islets: [
    { id: 'skerry-a', near: { gap: ['loop-a', 'loop-b'], x: 160 }, rx: [3.5, 5], ry: [2.2, 3.2] },
    { id: 'skerry-b', near: { gap: ['title-loop', 'loop-a'], x: 255 }, rx: [3.5, 5], ry: [2.2, 3.2] },
    { id: 'skerry-c', near: [60, 136], rx: [3.5, 5], ry: [2.2, 3.2] },
    { id: 'skerry-d', near: { gap: ['title-kit', 'facts-a'], x: 250 }, rx: [3.5, 5], ry: [2.2, 3.2] },
    { id: 'skerry-e', near: { gap: ['title-ask', 'cards'], x: 250 }, rx: [3.5, 5], ry: [2.2, 3.2] },
    { id: 'skerry-f', near: { gap: ['facts-b', 'facts-c'], x: 150 }, rx: [3.5, 5], ry: [2.2, 3.2] },
  ],
  waves: { lattice: 30, jitter: 10, scale: [0.55, 0.7], count: 2, cap: 38 },
};

// ─────────────────────────────────────────────────────────────── mobile (100 mm wide)
const mstep = (key, n, text, x) => ({
  key, id: key, x, w: 74, top: 10, h: 10,
  labels: [{ id: n, text, dx: 0, dy: 6, size: 3.9, face: 'serif-bold' }],
});
const mrow = (key, x, gap = 30) => ({ name: key, gap, blocks: [{ key, id: key, x, w: 74, top: 0, h: 10 }] });
const MOBILE = {
  name: 'mobile',
  W: 100,
  first: 216.4,          // 844 px at 390 wide
  tail: 12,
  title: 'handdrawn-map-kit — phone chart',
  seed: 'page-mobile-3',
  border: { pad: 3.0, inner: 5.2, clear: 1.8 },
  cartouche: { x: 10, y: 8, w: 62, h: 18 },
  compass: { x: 83, y: 17, r: 4.0 },
  island: { pad: 2.0, padCap: 5, var: 2.6, capes: 2, capeLen: 3.5, lobes: 1, lobeLen: 4, bays: 1, bayLen: 2.5, rough: 0.4, spacing: 6,
    lobeW: [6, 12], lobeN: [40, 64], base: 0.15, floor: 0.25 },
  water: { hard: 2.2, vary: 2.0, cell: 30, share: 0.5, cap: 11 },
  noiseCell: 26,
  sea: { margin: 2.2, gap: 1.2, step: 1, radius: 36, deep: 2.0 },
  titlePad: 4.5,
  titleGap: 1.8,
  rows: [
    { name: 'hero', y: 32, firstScreen: true, blocks: [
      { key: 'hero', id: 'hero', x: 12, w: 76, top: 30, h: 10, labels: [
        { id: 'h1', text: 'Hand-drawn', dx: 0, dy: 8.6, size: 7, face: 'serif-bold' },
        { id: 'h2', text: 'maps, drawn', dx: 0, dy: 17.6, size: 7, face: 'serif-bold' },
        { id: 'h3', text: 'by your agent.', dx: 0, dy: 26.6, size: 7, face: 'serif-bold' },
      ] },
    ] },
    { name: 'agent', gap: 7, firstScreen: true, blocks: [{ key: 'agent', id: 'agent', x: 12, w: 76, top: 0, h: 10 }] },
    { name: 'plate', gap: 24, blocks: [{ key: 'plate', id: 'plate', x: 13, w: 74, top: 0, h: 10, inset: 2 }] },
    { name: 'title-loop', gap: 26, title: { id: 't-loop', text: 'How an agent calls it', size: 5.0, cx: 50 } },
    { name: 'step1', gap: 32, blocks: [mstep('step1', 's1', '1. Inspect', 13)] },
    { name: 'step2', gap: 32, blocks: [mstep('step2', 's2', '2. Write the spec', 12)] },
    { name: 'step3', gap: 30, blocks: [mstep('step3', 's3', '3. Plan', 14)] },
    { name: 'step4', gap: 30, blocks: [mstep('step4', 's4', '4. Render and read', 13)] },
    { name: 'step5', gap: 30, blocks: [mstep('step5', 's5', '5. Fix and finish', 12)] },
    { name: 'title-kit', gap: 26, title: { id: 't-kit', text: "What's in the kit", size: 5.0, cx: 50 } },
    mrow('fact-geo', 13, 32),
    mrow('fact-ill', 12, 32),
    mrow('fact-styles', 14),
    mrow('fact-type', 13),
    mrow('fact-layout', 12),
    mrow('fact-deps', 14),
    { name: 'title-ask', gap: 26, title: { id: 't-ask', text: 'Ask for a map', size: 5.0, cx: 50 } },
    mrow('card1', 13, 32),
    mrow('card2', 12, 32),
    mrow('card3', 14),
    mrow('quick', 13, 32),
    mrow('made', 12),
    mrow('colophon', 13),
  ],
  route: null,
  seaLabels: [
    { id: 'sea-top', text: 'A CHART OF THE KIT ITSELF', size: 2.2, prefer: { gap: ['agent', 'plate'], x: 50 } },
  ],
  elements: [],
  fishAfter: ['step2', 'fact-geo', 'card1', 'quick'],
  fishScale: 0.3,
  islets: [
    { id: 'm-skerry-a', near: { gap: ['step1', 'step2'], x: 50 }, rx: [1.8, 2.6], ry: [1.3, 1.8] },
    { id: 'm-skerry-b', near: { gap: ['fact-ill', 'fact-styles'], x: 50 }, rx: [1.8, 2.6], ry: [1.3, 1.8] },
    { id: 'm-skerry-c', near: { gap: ['card2', 'card3'], x: 50 }, rx: [1.8, 2.6], ry: [1.3, 1.8] },
  ],
  waves: { lattice: 13, jitter: 5, scale: [0.34, 0.42], count: 2, cap: 60 },
};

// ─────────────────────────────────────────────────────────────── helpers
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const boxOf = (r) => ({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h });
const grow = (b, m) => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
const boxGap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
const labelKey = (l) => l.id + '@' + l.size + ':' + l.text;

// Plate I: the Japan render sits inside an inset frame drawn by the kit; the frame is the image
// box grown by the block's inset. The image ratio comes from the <img> attributes in the page.
const PLATE = (() => {
  const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
  const m = html.match(/<figure id="plate"[\s\S]*?<img[^>]*width="(\d+)"[^>]*height="(\d+)"/);
  if (!m) throw new Error('src/index.html: no <img width height> inside <figure id="plate">');
  return { w: +m[1], h: +m[2] };
})();

function wantedLabels(def) {
  const out = [];
  for (const row of def.rows) {
    if (row.title) out.push({ id: row.title.id, text: row.title.text, size: row.title.size, face: 'serif-bold', align: 'center' });
    for (const b of row.blocks || []) for (const l of b.labels || []) out.push({ id: l.id, text: l.text, size: l.size, face: l.face, align: 'left' });
  }
  for (const l of def.seaLabels) out.push({ id: l.id, text: l.text, size: l.size, kind: 'sea', align: 'center' });
  return out.map((l) => ({ ...l, key: labelKey(l) }));
}

// A skerry: an ellipse with a noisy radius, centred on its own bounding box.
function isletShape(it, seed) {
  const rnd = rng(seed);
  const rx = it.rx[0] + (it.rx[1] - it.rx[0]) * rnd(), ry = it.ry[0] + (it.ry[1] - it.ry[0]) * rnd();
  const pts = blob(0, 0, rx, ry, seed, { rough: 0.25, n: 10 });
  const ring = spline(pts);
  const b = ringBox(ring), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const off = (p) => [p[0] - cx, p[1] - cy];
  return { pts: pts.map(off), ring: ring.map(off), box: { x0: b.x0 - cx, y0: b.y0 - cy, x1: b.x1 - cx, y1: b.y1 - cy } };
}

// Lay the rows out: a row starts `gap` mm of water after the one before it (or at row.y), and a
// block's rectangle is the measured one moved to its place in the row. An island's base rectangle
// is the block, its labels and, for the plate, the inset frame.
function build(def, m, labels) {
  const pad = def.island.pad;
  const lay = { W: def.W, H: 0, rows: {}, blocks: {}, labelList: [], frame: null };
  let prev = 0;
  for (const row of def.rows) {
    const top = row.y !== undefined ? row.y : prev + row.gap;
    const r = { name: row.name, top, bottom: top, firstScreen: !!row.firstScreen };
    lay.rows[row.name] = r;
    if (row.title) {
      const t = row.title, lb = labels[labelKey({ id: t.id, size: t.size, text: t.text })];
      const base = top + def.titlePad + lb.asc;
      const box = { x0: t.cx + lb.x0, y0: base - lb.asc, x1: t.cx + lb.x1, y1: base + lb.desc };
      const rect = { x: box.x0, y: box.y0, w: box.x1 - box.x0, h: box.y1 - box.y0 };
      const label = { id: t.id, text: t.text, size: t.size, face: 'serif-bold', align: 'center', x: t.cx, y: base, box };
      lay.blocks[row.name] = { key: row.name, id: row.name, row: row.name, rect, base: box, labels: [label], frame: null, firstScreen: r.firstScreen, title: true };
      lay.labelList.push(label);
      r.bottom = box.y1 + def.titlePad;
    }
    for (const b of row.blocks || []) {
      const mm = m && m[b.id];
      const h = mm ? mm.h : b.h;
      if (!DECLARED) {
        if (!mm) throw new Error(def.name + ' ' + b.id + ': not in tmp/layout/measured.json');
        if (Math.abs(mm.x - b.x) > 0.3 || Math.abs(mm.w - b.w) > 0.3) throw new Error(def.name + ' ' + b.id + ': measured x/w ' + mm.x + '/' + mm.w + ' but the table says ' + b.x + '/' + b.w + ' (run with --declared, then tools/dev/layout.cjs)');
      }
      const y = top + pad + (b.inset || 0) + (b.top || 0) + (b.nudge || 0);
      const rect = { x: b.x, y, w: b.w, h };
      let base = boxOf(rect);
      const ls = [];
      for (const l of b.labels || []) {
        const lb = labels[labelKey(l)];
        const by = top + pad + l.dy;
        const box = { x0: b.x + l.dx + lb.x0, y0: by - lb.asc, x1: b.x + l.dx + lb.x1, y1: by + lb.desc };
        base = union(base, box);
        const label = { id: l.id, text: l.text, size: l.size, face: l.face, align: 'left', x: b.x + l.dx, y: by, box };
        ls.push(label);
        lay.labelList.push(label);
      }
      let frame = null;
      if (b.inset) {
        frame = { x: b.x - b.inset, y: y - b.inset, w: b.w + 2 * b.inset, h: (b.w * PLATE.h) / PLATE.w + 2 * b.inset };
        base = union(base, boxOf(frame));
        lay.frame = frame;
      }
      lay.blocks[b.key] = { key: b.key, id: b.id, row: row.name, rect, base, labels: ls, frame, firstScreen: r.firstScreen, title: false };
      r.bottom = Math.max(r.bottom, base.y1 + pad);
    }
    prev = r.bottom;
  }
  lay.H = Math.ceil(prev + def.tail);
  return lay;
}
// ─────────────────────────────────────────────────────────────── the sea plan
// Everything that floats is reserved before a single coast is drawn: each item gets a box (its own
// box plus a margin) at its wish, or at the nearest place the wish can move to, and that box is
// stamped into the grid the islands grow against. So the water an item needs is still water once
// the islands have grown.
function seaPlan(def, lay, labels) {
  const W = def.W, H = lay.H, sea = def.sea, hard = def.water.hard, pad = def.island.pad;
  const fc = def.border.inner + def.border.clear;
  const c = def.cartouche, cmp = def.compass, cr = 1.5 * cmp.r + 1;
  const cart = { x0: c.x - 0.6, y0: c.y - 0.6, x1: c.x + c.w + 2, y1: c.y + c.h + 2 };
  const need = pad + hard - 0.35;
  const gapMid = (a, b) => (lay.rows[a].bottom + lay.rows[b].top) / 2;
  const wishOf = (w) => (Array.isArray(w) ? { x: w[0], y: w[1] } : { x: w.x, y: gapMid(w.gap[0], w.gap[1]) + (w.dy || 0) });
  const props = new Grid(W, H);
  props.rect(cart.x0, cart.y0, cart.x1, cart.y1);
  props.circle(cmp.x, cmp.y, cr);
  const route = def.route ? def.route.plan(lay, gapMid) : null;
  if (route) for (const l of route.lanes) props.rect(l[0], l[1], l[2], l[3]);
  const items = [];
  const free = (box) => {
    if (box.x0 < fc || box.y0 < fc || box.x1 > W - fc || box.y1 > H - fc) return false;
    for (const b of Object.values(lay.blocks)) if (boxGap(box, b.base) < need) return false;
    if (boxGap(box, cart) < hard - 0.35) return false;
    const dx = Math.max(box.x0 - cmp.x, 0, cmp.x - box.x1), dy = Math.max(box.y0 - cmp.y, 0, cmp.y - box.y1);
    if (Math.hypot(dx, dy) < cr + hard - 0.35) return false;
    return !items.some((it) => boxesTouch(box, it.reserve, sea.gap));
  };
  const add = (kind, id, rel, wish, extra = {}, margin = sea.margin) => {
    const rw = rel.x1 - rel.x0 + 2 * margin, rh = rel.y1 - rel.y0 + 2 * margin;
    const cands = [];
    for (let j = Math.ceil(fc); j <= H - fc; j += sea.step) {
      for (let i = Math.ceil(fc); i <= W - fc; i += sea.step) {
        const d = Math.hypot(i - wish.x, j - wish.y);
        if (d <= sea.radius) cands.push([d, i, j]);
      }
    }
    cands.sort((p, q) => p[0] - q[0]);
    for (const [d, x, y] of cands) {
      const box = { x0: x - rw / 2, y0: y - rh / 2, x1: x + rw / 2, y1: y + rh / 2 };
      if (!free(box)) continue;
      const it = { kind, id, ...extra, x: x - (rel.x0 + rel.x1) / 2, y: y - (rel.y0 + rel.y1) / 2,
        box: { x0: x + rel.x0, y0: y + rel.y0, x1: x + rel.x1, y1: y + rel.y1 }, reserve: box, moved: d };
      items.push(it);
      props.rect(box.x0, box.y0, box.x1, box.y1);
      return it;
    }
    console.warn('note: no water for ' + kind + ' ' + id + ' near [' + r1(wish.x) + ', ' + r1(wish.y) + ']; left out');
    return null;
  };
  for (const e of def.elements) {
    const b = BOUNDS[e.type];
    if (!b) throw new Error('unknown element ' + e.type);
    add('element', e.id, { x0: b[0] * e.scale, y0: b[1] * e.scale, x1: b[2] * e.scale, y1: b[3] * e.scale }, wishOf(e.prefer), { type: e.type, scale: e.scale });
  }
  for (const l of def.seaLabels) {
    const lb = labels[labelKey(l)];
    add('label', l.id, { x0: lb.x0, y0: -lb.asc, x1: lb.x1, y1: lb.desc }, wishOf(l.prefer), { text: l.text, size: l.size });
  }
  const rows = def.rows, fb = BOUNDS.fish, fs = def.fishScale || 0.3;
  (def.fishAfter || []).forEach((name, k) => {
    const i = rows.findIndex((r) => r.name === name);
    if (i < 0 || i + 1 >= rows.length) return;
    add('element', 'fish-' + name, { x0: fb[0] * fs, y0: fb[1] * fs, x1: fb[2] * fs, y1: fb[3] * fs },
      { x: [34, 64, 44, 70][k % 4], y: gapMid(name, rows[i + 1].name) }, { type: 'fish', scale: fs });
  });
  for (const it of def.islets) {
    const shape = isletShape(it, def.seed + '-' + it.id);
    add('islet', it.id, shape.box, wishOf(it.near), { shape }, sea.deep);
  }
  return { props, items, route, cart, cr };
}
// ─────────────────────────────────────────────────────────────── the islands
// Each island grows outwards from its base rectangle until the water it owes is left: a channel of
// W mm to every other island (half of it from each side), W mm to the cartouche, the compass, the
// route lanes and the reserved sea boxes, and the frame's clearance. W is a slow noise, so channels
// widen and narrow; a second noise, private to the island, makes its own coast bulge and retreat.
function growIslands(def, lay, plan) {
  const W = def.W, H = lay.H, pad = def.island.pad, wtr = def.water;
  const ff = def.border.inner + def.border.clear;
  const shared = vnoise(def.seed + '-water');
  const fp = fieldOf(plan.props);
  const list = Object.values(lay.blocks);
  const out = [];
  for (const b of list) {
    const tpad = b.title ? def.titlePad : pad;
    const others = new Grid(W, H);
    for (const o of list) if (o !== b) { const g = grow(o.base, o.title ? def.titlePad : pad); others.rect(g.x0, g.y0, g.x1, g.y1); }
    const fo = fieldOf(others);
    const own = vnoise(def.seed + '-' + b.key);
    const rect = { x: b.base.x0, y: b.base.y0, w: b.base.x1 - b.base.x0, h: b.base.y1 - b.base.y0 };
    const chan = (p) => wtr.hard + wtr.vary * shared(p[0], p[1], wtr.cell);
    // growth stops a little short of the frame (fg is measured from the canvas edge, so a larger
    // value is further from the border): the coast points are rounded to 0.1 mm after the legality
    // test and the spline through them bulges a little past them, and the coast must stay clear
    const fg = ff + 0.4;
    const frameT = (p, n) => {
      let t = Infinity;
      if (n[0] > 1e-6) t = Math.min(t, (W - fg - p[0]) / n[0]);
      if (n[0] < -1e-6) t = Math.min(t, (fg - p[0]) / n[0]);
      if (n[1] > 1e-6) t = Math.min(t, (H - fg - p[1]) / n[1]);
      if (n[1] < -1e-6) t = Math.min(t, (fg - p[1]) / n[1]);
      return t;
    };
    const soft = (p, n) => Math.max(0, Math.min(wtr.cap, (dist(fo, p[0], p[1]) - chan(p)) / 2, dist(fp, p[0], p[1]) - chan(p), frameT(p, n)));
    const ok = (q) => dist(fo, q[0], q[1]) >= wtr.hard - 0.35 && dist(fp, q[0], q[1]) >= wtr.hard - 0.35 &&
      q[0] >= ff - 0.35 && q[0] <= W - ff + 0.35 && q[1] >= ff - 0.35 && q[1] <= H - ff + 0.35;
    const growAt = (p) => 0.05 + 0.95 * smooth((0.65 * own(p[0], p[1], def.noiseCell) + 0.35 * own(p[0], p[1], def.noiseCell / 2.3) - 0.2) / 0.5);
    // the pad ring itself has to be legal, or there is no room for an island here at all
    const R = grow(b.base, tpad), r0 = Math.min(1.2, tpad * 0.6);
    for (let x = R.x0 + r0; x <= R.x1 - r0; x += 1) for (const y of [R.y0, R.y1]) if (!ok([x, y])) throw new Error(def.name + ' ' + b.key + ': no room for an island at [' + r1(x) + ', ' + r1(y) + ']');
    for (let y = R.y0 + r0; y <= R.y1 - r0; y += 1) for (const x of [R.x0, R.x1]) if (!ok([x, y])) throw new Error(def.name + ' ' + b.key + ': no room for an island at [' + r1(x) + ', ' + r1(y) + ']');
    const io = b.title
      ? { pad: tpad, padCap: tpad + 1.5, var: def.island.var * 0.45, capes: 1, capeLen: def.island.capeLen * 0.6, lobes: 0, bays: 0, rough: def.island.rough * 0.6, spacing: def.island.spacing }
      : { ...def.island };
    const env = { soft, ok, grow: growAt };
    let res = null, err = null;
    for (let k = 0; k < 4 && !res; k++) {
      try { res = island(rect, def.seed + '-' + b.key + (k ? '-r' + k : ''), io, env); } catch (e) { err = e; }
    }
    if (!res) throw err;
    out.push({ key: b.key, title: b.title, pts: res.pts, ring: res.ring, clearance: res.clearance, profile: res.profile, rectangularity: res.rectangularity, pad: tpad });
  }
  return out;
}
// ─────────────────────────────────────────────────────────────── the water that is left
// With the islands drawn, everything that floats is put in the water: the route is pulled through
// the channels, the islets are dropped in, and the waves are scattered over what is left. The
// distance field does the checking, so nothing ends up on land.
function sea(def, lay, isl, plan) {
  const W = def.W, H = lay.H, inner = def.border.inner, cmp = def.compass;
  const land = new Grid(W, H);
  for (const i of isl) land.ring(i.ring);
  const islets = plan.items.filter((it) => it.kind === 'islet').map((it) => {
    const ring = it.shape.ring.map((p) => [p[0] + it.x, p[1] + it.y]);
    return { id: it.id, pts: it.shape.pts.map((p) => [p[0] + it.x, p[1] + it.y]), ring };
  });
  for (const k of islets) land.ring(k.ring);
  // solid = everything a sea item must keep off: the islands, the frame band, the cartouche, the compass
  // (an islet is land itself, so it is not in here)
  const solid = new Grid(W, H);
  for (const i of isl) solid.ring(i.ring);
  solid.rect(0, 0, W, inner); solid.rect(0, H - inner, W, H);
  solid.rect(0, 0, inner, H); solid.rect(W - inner, 0, W, H);
  solid.rect(plan.cart.x0, plan.cart.y0, plan.cart.x1, plan.cart.y1);
  solid.circle(cmp.x, cmp.y, plan.cr);
  const fs = fieldOf(solid);
  // the route keeps clear of the land (islets included) and of everything else that floats
  const rg = new Grid(W, H);
  rg.a.set(solid.a);
  for (const k of islets) rg.ring(k.ring);
  for (const it of plan.items) rg.rect(it.reserve.x0, it.reserve.y0, it.reserve.x1, it.reserve.y1);
  const fr = fieldOf(rg);
  let route = null;
  if (plan.route) {
    const want = def.route.clear;
    for (const clear of [want, want - 0.4, want - 0.8, 0.6]) {
      const path = seaRoute(fr, plan.route.pts, clear);
      if (!path) continue;
      const ctrl = resample(simplify(fr, path, clear), 6);
      const curve = spline(ctrl, 0.35, false);
      if (curve.every((p) => dist(fs, p[0], p[1]) >= 0.6)) { route = { ctrl, curve, clear }; break; }
    }
    if (!route) throw new Error(def.name + ': no way through the water for the route');
  }
  const elements = plan.items.filter((it) => it.kind === 'element').map((it) => ({ id: it.id, type: it.type, x: it.x, y: it.y, scale: it.scale }));
  const labels = plan.items.filter((it) => it.kind === 'label').map((it) => ({ id: it.id, text: it.text, x: it.x, y: it.y, size: it.size }));
  // waves: a shuffled, jittered lattice; each one is nudged to the nearest water and left out when
  // the nearest water is too far away
  const wg = new Grid(W, H);
  wg.a.set(solid.a);
  for (const k of islets) wg.ring(k.ring);
  const taken = [];
  for (const it of plan.items) { wg.rect(it.box.x0, it.box.y0, it.box.x1, it.box.y1); taken.push(it.box); }
  if (route) {
    const every = Math.max(1, Math.round(2 / 0.35));
    for (let k = 0; k < route.curve.length; k += every) {
      const p = route.curve[k], b = { x0: p[0] - 1, y0: p[1] - 1, x1: p[0] + 1, y1: p[1] + 1 };
      wg.rect(b.x0, b.y0, b.x1, b.y1); taken.push(b);
    }
  }
  const fw = fieldOf(wg);
  const rnd = rng(def.seed + '-waves'), wv = def.waves, lat = wv.lattice;
  const cells = [];
  for (let y = inner + lat / 2; y < H - inner; y += lat) for (let x = inner + lat / 2; x < W - inner; x += lat) cells.push([x, y]);
  for (let k = cells.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [cells[k], cells[j]] = [cells[j], cells[k]]; }
  const waves = [];
  for (const [cx, cy] of cells) {
    if (waves.length >= wv.cap) break;
    const s = wv.scale[0] + (wv.scale[1] - wv.scale[0]) * rnd();
    const rel = { x0: 0, x1: (12 + (wv.count - 1) * 2) * s, y0: -0.68 * s, y1: (wv.count - 1) * 2 * s + 0.68 * s };
    const wish = [cx + (rnd() - 0.5) * 2 * wv.jitter, cy + (rnd() - 0.5) * 2 * wv.jitter];
    const spot = findSpot(fw, rel, wish, taken, { margin: def.sea.margin - 0.8, gap: 2.5, step: 1, radius: lat * 0.5 });
    if (!spot || spot.moved > 3) continue;
    waves.push({ x: spot.x, y: spot.y, scale: s, count: wv.count });
    taken.push(spot.box);
  }
  return { route, islets, elements, labels, waves, land, field: fs };
}
// ─────────────────────────────────────────────────────────────── checks
// Nothing is written until every promise the layout makes has been measured on the raster: blocks
// inside their islands, channels between islands, the frame's clearance, sea items off the land,
// the route in the water, and the first screen's blocks above the fold.
function verify(def, lay, isl, plan, s) {
  const W = def.W, H = lay.H, hard = def.water.hard, inner = def.border.inner, sea = def.sea;
  const bad = [];
  const asBox = (r) => ({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h });
  const ringDist = (ring, x, y) => {
    let m = Infinity;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length];
      const vx = b[0] - a[0], vy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1)));
      const d = Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t);
      if (d < m) m = d;
    }
    return m;
  };
  const pg = new Grid(W, H);
  pg.rect(plan.cart.x0, plan.cart.y0, plan.cart.x1, plan.cart.y1);
  pg.circle(def.compass.x, def.compass.y, plan.cr);
  const fp = fieldOf(pg);
  for (const b of Object.values(lay.blocks)) {
    const i = isl.find((k) => k.key === b.key);
    if (!(i.clearance >= i.pad - 0.42)) bad.push(b.key + ': coast ' + r1(i.clearance) + ' mm from the block (needs ' + r1(i.pad - 0.42) + ')');
    const boxes = [asBox(b.rect), ...(b.frame ? [asBox(b.frame)] : []), ...b.labels.map((l) => l.box)];
    for (const bx of boxes) {
      for (const [x, y] of [[bx.x0, bx.y0], [bx.x1, bx.y0], [bx.x1, bx.y1], [bx.x0, bx.y1]]) {
        if (!inside(i.ring, x, y) || ringDist(i.ring, x, y) < 1) { bad.push(b.key + ': a corner at [' + r1(x) + ', ' + r1(y) + '] is not 1 mm inside the coast'); break; }
      }
    }
    // the channel to the other islands and the islets, and to the cartouche and the compass
    const og = new Grid(W, H);
    for (const o of isl) if (o !== i && boxesTouch(ringBox(i.ring), ringBox(o.ring), 15)) og.ring(o.ring);
    for (const k of s.islets) og.ring(k.ring);
    const fo = fieldOf(og);
    let ch = Infinity, pr = Infinity, fr = Infinity;
    for (const p of i.ring) {
      ch = Math.min(ch, dist(fo, p[0], p[1]));
      pr = Math.min(pr, dist(fp, p[0], p[1]));
      fr = Math.min(fr, p[0] - inner, W - inner - p[0], p[1] - inner, H - inner - p[1]);
    }
    i.channel = ch; i.prop = pr; i.frame = fr;
    if (!(ch >= hard - 0.75)) bad.push(b.key + ': channel to the next island ' + r1(ch) + ' mm (needs ' + r1(hard - 0.75) + ')');
    if (!(pr >= hard - 0.75)) bad.push(b.key + ': only ' + r1(pr) + ' mm to the cartouche or the compass (needs ' + r1(hard - 0.75) + ')');
    if (!(fr >= def.border.clear - 0.35)) bad.push(b.key + ': coast ' + r1(fr) + ' mm from the frame (needs ' + r1(def.border.clear - 0.35) + ')');
  }
  // everything that floats: off the land, and off each other
  for (const it of plan.items) {
    const m = minIn(s.field, it.box.x0, it.box.y0, it.box.x1, it.box.y1);
    if (!(m >= sea.margin - 0.35)) bad.push(it.kind + ' ' + it.id + ': ' + r1(m) + ' mm from land (needs ' + r1(sea.margin - 0.35) + ')');
    for (const o of plan.items) {
      if (o !== it && boxGap(it.box, o.box) < sea.gap - 0.3) { bad.push(it.kind + ' ' + it.id + ': too close to ' + o.id); break; }
    }
  }
  if (s.route) {
    for (const p of s.route.curve) {
      const d = dist(s.field, p[0], p[1]);
      if (!(d >= 0.5)) { bad.push('route: passes ' + r1(d) + ' mm from land at [' + r1(p[0]) + ', ' + r1(p[1]) + ']'); break; }
      const hit = plan.items.find((it) => p[0] > it.box.x0 && p[0] < it.box.x1 && p[1] > it.box.y0 && p[1] < it.box.y1);
      if (hit) { bad.push('route: crosses ' + hit.id); break; }
    }
  }
  for (const b of Object.values(lay.blocks)) {
    if (b.firstScreen && b.rect.y + b.rect.h > def.first - 0.5) bad.push(b.key + ': block bottom ' + r1(b.rect.y + b.rect.h) + ' mm is below the first screen (' + def.first + ' mm)');
  }
  if (bad.length) throw new Error(def.name + ': ' + bad.length + ' check(s) failed\n  - ' + bad.join('\n  - '));
}
// ─────────────────────────────────────────────────────────────── the spec
function emit(def, lay, isl, s) {
  const out = [];
  out.push('# The whole ' + def.name + ' page as one kit map: ' + def.W + ' mm wide, ' + lay.H + ' mm tall.');
  out.push('# Written by tools/dev/make-page-specs.mjs; every island below is the parchment a text block of');
  out.push('# src/index.html sits on (same millimetre grid).');
  out.push('# Rendered by: npx handdrawn-map render specs/page-' + def.name + '.yaml -o build/png/map-' + def.name + '.png --ppm 6');
  out.push('schemaVersion: 1');
  out.push('meta:');
  out.push('  id: page-' + def.name);
  out.push('  title: ' + q(def.title));
  out.push('  lang: en');
  out.push('  seed: ' + def.seed);
  out.push('canvas:');
  out.push('  w: ' + def.W);
  out.push('  h: ' + lay.H);
  out.push('  ppm: 6');
  out.push('  border: true');
  out.push('  pad: ' + def.border.pad);
  out.push('  inner: ' + def.border.inner);
  out.push('style: { preset: vintage-atlas }');
  out.push('geo:');
  out.push('  waterlines: true');
  out.push('  land:');
  for (const i of isl) out.push('    - { name: ' + i.key + ', pts: ' + pts(i.pts) + ' }');
  for (const k of s.islets) out.push('    - { name: ' + k.id + ', pts: ' + pts(k.pts) + ' }');
  if (s.route || s.waves.length) {
    out.push('layers:');
    if (s.route) { out.push('  routes:'); out.push('    - pts: ' + pts(s.route.ctrl)); }
    if (s.waves.length) {
      out.push('  waves:');
      for (const w of s.waves) out.push('    - { x: ' + r1(w.x) + ', y: ' + r1(w.y) + ', scale: ' + w.scale.toFixed(2) + ', count: ' + w.count + ' }');
    }
  }
  if (s.elements.length) {
    out.push('elements:');
    for (const e of s.elements) out.push('    - { id: ' + e.id + ', type: ' + e.type + ', x: ' + r1(e.x) + ', y: ' + r1(e.y) + ', scale: ' + e.scale + ' }');
  }
  out.push('labels:');
  for (const l of lay.labelList) {
    out.push('    - { id: ' + l.id + ', text: ' + q(l.text) + ', face: ' + l.face + ', x: ' + r1(l.x) + ', y: ' + r1(l.y) + ', size: ' + l.size + ', align: ' + l.align + ', fixed: true }');
  }
  for (const l of s.labels) {
    out.push('    - { id: ' + l.id + ', text: ' + q(l.text) + ', kind: sea, x: ' + r1(l.x) + ', y: ' + r1(l.y) + ', size: ' + l.size + ', align: center, fixed: true }');
  }
  const c = def.cartouche;
  out.push('cartouche:');
  out.push('  x: ' + c.x);
  out.push('  y: ' + c.y);
  out.push('  w: ' + c.w);
  out.push('  h: ' + c.h);
  out.push('  country: handdrawn-map-kit');
  out.push('  subtitle: Maps drawn by your agent');
  out.push('  facts: []');
  out.push('  legend: []');
  out.push('compass:');
  out.push('  x: ' + def.compass.x);
  out.push('  y: ' + def.compass.y);
  out.push('  r: ' + def.compass.r);
  out.push('  rhumb: false');
  out.push('insets:');
  out.push('  # frame of Plate I (the Japan render sits inside it, see src/index.html #plate)');
  out.push('  - { id: plate, x: ' + r1(lay.frame.x) + ', y: ' + r1(lay.frame.y) + ', w: ' + r1(lay.frame.w) + ', h: ' + r1(lay.frame.h) + ' }');
  out.push('layout:');
  out.push('  autoPlace: false');
  out.push('  avoidOverlap: false');
  out.push('  padding: 1.5');
  out.push('');
  fs.writeFileSync(path.join(root, 'specs', 'page-' + def.name + '.yaml'), out.join('\n'));
}
// ─────────────────────────────────────────────────────────────── keep the HTML in step
// The blocks in src/index.html are placed with the same millimetre coordinates as the map; this
// rewrites the six numbers on every block's style line.
function patchHtml(desk, mob) {
  const file = path.join(root, 'src', 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  const n = (v) => String(Math.round(v * 100) / 100);
  let count = 0;
  for (const b of Object.values(desk.blocks)) {
    if (b.title) continue;
    const m = mob.blocks[b.key];
    if (!m) throw new Error('the mobile table has no block ' + b.key);
    const re = new RegExp('(id="' + b.key + '"[^>]*?style=")--dx:[^;\"]*;--dy:[^;\"]*;--dw:[^;\"]*;--mx:[^;\"]*;--my:[^;\"]*;--mw:[^;\"]*');
    if (!re.test(html)) throw new Error('src/index.html: no style line for block ' + b.key);
    html = html.replace(re, '$1--dx:' + n(b.rect.x) + ';--dy:' + n(b.rect.y) + ';--dw:' + n(b.rect.w) + ';--mx:' + n(m.rect.x) + ';--my:' + n(m.rect.y) + ';--mw:' + n(m.rect.w));
    count++;
  }
  fs.writeFileSync(file, html);
  console.log('src/index.html: ' + count + ' block coordinates written');
}
// ─────────────────────────────────────────────────────────────── run
const labels = labelBoxes([...wantedLabels(DESKTOP), ...wantedLabels(MOBILE)]);
const lays = [];
for (const def of [DESKTOP, MOBILE]) {
  const lay = build(def, measured ? measured[def.name] : null, labels);
  lays.push(lay);
  if (DECLARED) {
    fs.writeFileSync(path.join(root, 'specs', 'page-' + def.name + '.yaml'), [
      '# Placeholder for the first pass (tools/dev/make-page-specs.mjs --declared): the canvas height',
      '# only, so tools/dev/layout.cjs has a page of the right size to measure.',
      'schemaVersion: 1',
      'meta:',
      '  id: page-' + def.name,
      '  title: ' + q(def.title),
      '  lang: en',
      '  seed: ' + def.seed,
      'canvas:',
      '  w: ' + def.W,
      '  h: ' + lay.H,
      '  ppm: 6',
      '  border: true',
      'style: { preset: vintage-atlas }',
      'layout:',
      '  autoPlace: false',
      '  avoidOverlap: false',
      '  padding: 1.5',
      '',
    ].join('\n'));
    console.log(def.name + ': declared pass, canvas ' + def.W + ' x ' + lay.H + ' mm');
    continue;
  }
  const plan = seaPlan(def, lay, labels);
  const isl = growIslands(def, lay, plan);
  const s = sea(def, lay, isl, plan);
  verify(def, lay, isl, plan, s);
  emit(def, lay, isl, s);
  let water = 0;
  for (const v of s.land.a) if (!v) water++;
  console.log(def.name + ': ' + def.W + ' x ' + lay.H + ' mm; ' + isl.length + ' islands, ' + s.islets.length + ' islets, ' + s.elements.length + ' elements, ' + s.labels.length + ' sea labels, ' + s.waves.length + ' waves' + (s.route ? ', route clear ' + s.route.clear : '') + '; water ' + r1((100 * water) / s.land.a.length) + '%');
  for (const i of isl) {
    console.log('  ' + i.key.padEnd(12) + i.profile.padEnd(26) + ' rect ' + i.rectangularity.toFixed(2) + '  channel ' + i.channel.toFixed(1) + '  props ' + i.prop.toFixed(1) + '  frame ' + i.frame.toFixed(1));
  }
}
patchHtml(lays[0], lays[1]);