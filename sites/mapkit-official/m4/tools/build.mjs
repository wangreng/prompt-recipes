#!/usr/bin/env node
// One-command build of the handdrawn-map-kit site.
// Needs only Node.js and the kit (./kit, or $KIT). Every image on the page is a kit render of a
// YAML spec in specs/; this script renders them through the kit CLI, converts PNG -> WebP with the
// kit's own @napi-rs/canvas dependency, fills the few numbers in the page template and writes site/.
//
// Nothing is deleted before everything that can fail has been checked, and site/ is only replaced
// once the new one is complete: a failed build leaves the previous site exactly as it was.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kit = path.resolve(root, process.env.KIT || 'kit');
const cli = path.join(kit, 'bin', 'cli.js');
const out = path.join(root, 'site');
const work = path.join(root, 'build');
const stage = path.join(work, 'site');
const prev = path.join(work, 'site-previous');

const FONTS = ['KevinSerif-Regular.woff2', 'KevinSerif-Bold.ttf', 'KevinSans-Regular.woff2', 'KevinSans-Bold.woff2'];
const SRC = ['src/index.html', 'src/site.css', 'src/site.js'];
// spec files the page links to, published next to index.html so a visitor can save them
const PUBLISH = [['specs/japan.yaml', 'japan.yaml'], ['specs/italy.yaml', 'italy.yaml']];

// name, spec, cli flags, webp quality, optional downscale width
const RENDERS = [
  { name: 'map-desktop', spec: 'specs/page-desktop.yaml', flags: ['--ppm', '6'], q: 84 },
  { name: 'map-mobile', spec: 'specs/page-mobile.yaml', flags: ['--ppm', '6'], q: 84 },
  { name: 'japan', spec: 'specs/japan.yaml', flags: ['--auto-layout'], q: 86 },
  { name: 'elements', spec: 'specs/elements-sheet.yaml', flags: ['--ppm', '6'], q: 84 },
  { name: 'card-japan', spec: 'specs/japan.yaml', flags: ['--style', 'anno-scroll', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'card-italy', spec: 'specs/italy.yaml', flags: ['--style', 'blueprint', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'card-sichuan', spec: 'specs/sichuan.yaml', flags: ['--style', 'ink-wash', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-gouache-stage', spec: 'specs/italy.yaml', flags: ['--style', 'gouache-stage', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-editorial-infographic', spec: 'specs/italy.yaml', flags: ['--style', 'editorial-infographic', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-collage-atlas', spec: 'specs/italy.yaml', flags: ['--style', 'collage-atlas', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-nocturne', spec: 'specs/italy.yaml', flags: ['--style', 'nocturne', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-watercolor-field', spec: 'specs/italy.yaml', flags: ['--style', 'watercolor-field', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-paper-relief', spec: 'specs/italy.yaml', flags: ['--style', 'paper-relief', '--fast', '--auto-layout'], q: 82, width: 720 },
];

function fail(msg) {
  console.error(`build failed: ${msg}`);
  process.exit(1);
}
function need(file, what) {
  if (!fs.existsSync(file)) fail(`${what} not found: ${file}`);
}
function run(args) {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' });
  process.stdout.write(r.stdout || '');
  process.stderr.write(r.stderr || '');
  if (r.status !== 0) throw new Error(`handdrawn-map ${args.join(' ')} failed`);
}

// ── preflight ────────────────────────────────────────────────────────────────
need(cli, 'handdrawn-map-kit CLI');

// The kit's own dependencies are resolved from the CLI file by package name, exactly the way the
// kit resolves them. That works for a nested install (kit/node_modules) and for a hoisted one
// (KIT points into a node_modules tree whose dependencies live in a parent node_modules).
const kitRequire = createRequire(cli);
let canvas = null;
let yaml = null;
try { canvas = kitRequire('@napi-rs/canvas'); } catch (e) { fail(`cannot load @napi-rs/canvas from ${kit}: ${String(e.message).split('\n')[0]}`); }
try { yaml = kitRequire('js-yaml'); } catch (e) { fail(`cannot load js-yaml from ${kit}: ${String(e.message).split('\n')[0]}`); }

// WebP is required: there is no PNG fallback, so prove the canvas can encode it before touching anything.
try {
  const c = canvas.createCanvas(8, 8);
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 8, 8);
  const probe = await c.encode('webp', 80);
  if (!probe || probe.length < 12 || probe.toString('latin1', 0, 4) !== 'RIFF' || probe.toString('latin1', 8, 12) !== 'WEBP') {
    fail('@napi-rs/canvas did not return a WebP image');
  }
} catch (e) {
  fail(`@napi-rs/canvas cannot encode WebP: ${e.message}`);
}

for (const r of RENDERS) {
  const file = path.join(root, r.spec);
  need(file, 'spec');
  try { yaml.load(fs.readFileSync(file, 'utf8')); } catch (e) { fail(`${r.spec} does not parse: ${e.message}`); }
}
for (const f of FONTS) need(path.join(kit, 'engine', 'fonts', f), 'kit font');
for (const f of SRC) need(path.join(root, f), 'page source');
for (const [from] of PUBLISH) need(path.join(root, from), 'published spec');

// ── render + assemble into build/site ────────────────────────────────────────
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(path.join(work, 'png'), { recursive: true });
fs.mkdirSync(path.join(work, 'diag'), { recursive: true });
fs.mkdirSync(path.join(stage, 'fonts'), { recursive: true });

const stats = {};
const specs = new Set();
let megapixels = 0;
let moved = false;
let tokens = null;

try {
  for (const r of RENDERS) {
    const png = path.join(work, 'png', `${r.name}.png`);
    const diag = path.join(work, 'diag', `${r.name}.json`);
    run(['render', r.spec, '-o', png, '--diagnostics', diag, ...r.flags]);
    specs.add(r.spec);
    const d = JSON.parse(fs.readFileSync(diag, 'utf8'));
    stats[r.name] = { px: [Math.round(d.canvas.w * d.canvas.ppm), Math.round(d.canvas.h * d.canvas.ppm)], ...d.summary };

    const img = await canvas.loadImage(png);
    const k = r.width ? r.width / img.width : 1;
    const c = canvas.createCanvas(Math.round(img.width * k), Math.round(img.height * k));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    const dest = path.join(stage, `${r.name}.webp`);
    fs.writeFileSync(dest, await c.encode('webp', r.q));
    megapixels += (stats[r.name].px[0] * stats[r.name].px[1]) / 1e6;
    console.log(`  ${path.relative(root, dest)}  ${(fs.statSync(dest).size / 1024).toFixed(0)} KB`);
  }

  // Template tokens: real numbers taken from the specs and their diagnostics.
  const specH = (file) => yaml.load(fs.readFileSync(path.join(root, file), 'utf8')).canvas.h;
  const japanLines = fs.readFileSync(path.join(root, 'specs/japan.yaml'), 'utf8').trimEnd().split('\n').length;
  tokens = {
    DESKTOP_MM_H: String(specH('specs/page-desktop.yaml')),
    DESKTOP_PX_H: String(stats['map-desktop'].px[1]),
    MOBILE_MM_H: String(specH('specs/page-mobile.yaml')),
    JAPAN_LINES: String(japanLines),
    JAPAN_ITEMS: String(stats.japan.totalItems),
    JAPAN_OVERLAPS: String(stats.japan.overlapCount),
    JAPAN_OOB: String(stats.japan.outOfBoundsCount),
    CARD_JAPAN_ITEMS: String(stats['card-japan'].totalItems),
    CARD_JAPAN_OVERLAPS: String(stats['card-japan'].overlapCount),
    CARD_JAPAN_OOB: String(stats['card-japan'].outOfBoundsCount),
    RENDERS: String(RENDERS.length),
    SPECS: String(specs.size),
    MP: megapixels.toFixed(1),
  };
  const fill = (text) => text.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in tokens)) throw new Error(`unknown template token ${m}`);
    return tokens[k];
  });
  fs.writeFileSync(path.join(stage, 'index.html'), fill(fs.readFileSync(path.join(root, 'src/index.html'), 'utf8')));
  fs.writeFileSync(path.join(stage, 'site.css'), fill(fs.readFileSync(path.join(root, 'src/site.css'), 'utf8')));
  fs.copyFileSync(path.join(root, 'src/site.js'), path.join(stage, 'site.js'));
  for (const f of FONTS) fs.copyFileSync(path.join(kit, 'engine', 'fonts', f), path.join(stage, 'fonts', f));
  for (const [from, to] of PUBLISH) fs.copyFileSync(path.join(root, from), path.join(stage, to));

  // ── swap the finished site in ──────────────────────────────────────────────
  if (fs.existsSync(out)) { fs.renameSync(out, prev); moved = true; }
  fs.renameSync(stage, out);
  moved = false;
  fs.rmSync(prev, { recursive: true, force: true });
} catch (e) {
  if (moved && !fs.existsSync(out)) fs.renameSync(prev, out);
  fail(e.message);
}

const bad = Object.entries(stats).filter(([, s]) => s.overlapCount || s.outOfBoundsCount);
console.log(`\nsite/ written: ${RENDERS.length} kit renders, ${specs.size} specs, ${tokens.MP} MP`);
if (bad.length) console.log(`note: layout diagnostics report overlaps/out-of-bounds for: ${bad.map(([n]) => n).join(', ')}`);
