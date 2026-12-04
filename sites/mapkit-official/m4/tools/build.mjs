#!/usr/bin/env node
// One-command build of the handdrawn-map-kit site.
// Needs only Node.js and the kit (./kit, or $KIT). Every image on the page is a kit render of a
// YAML spec in specs/; this script renders them through the kit CLI, converts PNG -> WebP with the
// kit's own @napi-rs/canvas dependency, fills the few numbers in the page template and writes site/.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kit = path.resolve(root, process.env.KIT || 'kit');
const cli = path.join(kit, 'bin', 'cli.js');
if (!fs.existsSync(cli)) {
  console.error(`handdrawn-map-kit not found at ${kit} (set KIT=/path/to/handdrawn-map-kit)`);
  process.exit(1);
}

const out = path.join(root, 'site');
const work = path.join(root, 'build');
fs.rmSync(out, { recursive: true, force: true });
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
fs.mkdirSync(path.join(work, 'png'), { recursive: true });
fs.mkdirSync(path.join(work, 'diag'), { recursive: true });

const require = createRequire(import.meta.url);
let canvas = null;
try { canvas = require(path.join(kit, 'node_modules', '@napi-rs', 'canvas')); } catch { canvas = null; }

// spec, cli flags, output name, webp quality, optional downscale width
const RENDERS = [
  { name: 'map-desktop', spec: 'specs/page-desktop.yaml', flags: ['--ppm', '6'], q: 84 },
  { name: 'map-mobile', spec: 'specs/page-mobile.yaml', flags: ['--ppm', '6'], q: 84 },
  { name: 'japan', spec: 'specs/japan.yaml', flags: ['--auto-layout'], q: 86 },
  { name: 'elements', spec: 'specs/elements-sheet.yaml', flags: ['--ppm', '6'], q: 84 },
  { name: 'style-blueprint', spec: 'specs/italy.yaml', flags: ['--style', 'blueprint', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-gouache-stage', spec: 'specs/italy.yaml', flags: ['--style', 'gouache-stage', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-ink-wash', spec: 'specs/sichuan.yaml', flags: ['--style', 'ink-wash', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-editorial-infographic', spec: 'specs/italy.yaml', flags: ['--style', 'editorial-infographic', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-collage-atlas', spec: 'specs/italy.yaml', flags: ['--style', 'collage-atlas', '--fast', '--auto-layout'], q: 82, width: 720 },
  { name: 'style-anno-scroll', spec: 'specs/italy.yaml', flags: ['--style', 'anno-scroll', '--fast', '--auto-layout'], q: 82, width: 720 },
];

function run(args) {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' });
  process.stdout.write(r.stdout || '');
  process.stderr.write(r.stderr || '');
  if (r.status !== 0) throw new Error(`handdrawn-map ${args.join(' ')} failed`);
}

const stats = {};
const specs = new Set();
let megapixels = 0;

for (const r of RENDERS) {
  const png = path.join(work, 'png', `${r.name}.png`);
  const diag = path.join(work, 'diag', `${r.name}.json`);
  run(['render', r.spec, '-o', png, '--diagnostics', diag, ...r.flags]);
  specs.add(r.spec);
  const d = JSON.parse(fs.readFileSync(diag, 'utf8'));
  stats[r.name] = { px: [Math.round(d.canvas.w * d.canvas.ppm), Math.round(d.canvas.h * d.canvas.ppm)], ...d.summary };

  const dest = path.join(out, `${r.name}.webp`);
  if (canvas) {
    const img = await canvas.loadImage(png);
    const k = r.width ? r.width / img.width : 1;
    const c = canvas.createCanvas(Math.round(img.width * k), Math.round(img.height * k));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    fs.writeFileSync(dest, await c.encode('webp', r.q));
  } else {
    fs.copyFileSync(png, dest.replace(/\.webp$/, '.png'));
  }
  megapixels += (stats[r.name].px[0] * stats[r.name].px[1]) / 1e6;
  console.log(`  ${path.relative(root, dest)}  ${(fs.statSync(dest).size / 1024).toFixed(0)} KB`);
}

// Template tokens: real numbers taken from the specs and their diagnostics.
const yaml = require(path.join(kit, 'node_modules', 'js-yaml'));
const specH = (file) => yaml.load(fs.readFileSync(path.join(root, file), 'utf8')).canvas.h;
const desktopH = specH('specs/page-desktop.yaml');
const mobileH = specH('specs/page-mobile.yaml');
const japanLines = fs.readFileSync(path.join(root, 'specs/japan.yaml'), 'utf8').trimEnd().split('\n').length;
const tokens = {
  DESKTOP_MM_H: String(desktopH),
  DESKTOP_PX_H: String(stats['map-desktop'].px[1]),
  MOBILE_MM_H: String(mobileH),
  JAPAN_LINES: String(japanLines),
  JAPAN_ITEMS: String(stats.japan.totalItems),
  JAPAN_OVERLAPS: String(stats.japan.overlapCount),
  JAPAN_OOB: String(stats.japan.outOfBoundsCount),
  RENDERS: String(RENDERS.length),
  SPECS: String(specs.size),
  MP: megapixels.toFixed(1),
};
const fill = (text) => text.replace(/\{\{(\w+)\}\}/g, (m, k) => {
  if (!(k in tokens)) throw new Error(`unknown template token ${m}`);
  return tokens[k];
});
fs.writeFileSync(path.join(out, 'index.html'), fill(fs.readFileSync(path.join(root, 'src/index.html'), 'utf8')));
fs.writeFileSync(path.join(out, 'site.css'), fill(fs.readFileSync(path.join(root, 'src/site.css'), 'utf8')));
fs.copyFileSync(path.join(root, 'src/site.js'), path.join(out, 'site.js'));
for (const f of ['KevinSerif-Regular.woff2', 'KevinSerif-Bold.ttf', 'KevinSans-Regular.woff2', 'KevinSans-Bold.woff2']) {
  fs.copyFileSync(path.join(kit, 'engine/fonts', f), path.join(out, 'fonts', f));
}

const bad = Object.entries(stats).filter(([, s]) => s.overlapCount || s.outOfBoundsCount);
console.log(`\nsite/ written: ${RENDERS.length} kit renders, ${specs.size} specs, ${tokens.MP} MP`);
if (bad.length) console.log(`note: layout diagnostics report overlaps/out-of-bounds for: ${bad.map(([n]) => n).join(', ')}`);
