// Dev helper (not part of the build): write a text-only copy of the page (no map images) to
// tmp/layout and report every text block's rectangle in map millimetres at 1440 and 390.
// usage: node tools/dev/layout.cjs [--no-measure]
const fs = require('fs');
const path = require('path');
const yaml = require(path.join(__dirname, '..', '..', 'kit', 'node_modules', 'js-yaml'));
const root = path.resolve(__dirname, '..', '..');
const dir = path.join(root, 'tmp', 'layout');
fs.mkdirSync(path.join(dir, 'fonts'), { recursive: true });
const h = (f) => yaml.load(fs.readFileSync(path.join(root, f), 'utf8')).canvas.h;
const tok = { DESKTOP_MM_H: h('specs/page-desktop.yaml'), DESKTOP_PX_H: 1, MOBILE_MM_H: h('specs/page-mobile.yaml'), JAPAN_LINES: 78, JAPAN_ITEMS: 29, JAPAN_OVERLAPS: 0, JAPAN_OOB: 0, RENDERS: 10, SPECS: 5, MP: '0.0' };
const fill = (s) => s.replace(/\{\{(\w+)\}\}/g, (m, k) => tok[k]);
fs.writeFileSync(path.join(dir, 'index.html'), fill(fs.readFileSync(path.join(root, 'src/index.html'), 'utf8')));
fs.writeFileSync(path.join(dir, 'site.css'), fill(fs.readFileSync(path.join(root, 'src/site.css'), 'utf8')));
fs.copyFileSync(path.join(root, 'src/site.js'), path.join(dir, 'site.js'));
for (const f of fs.readdirSync(path.join(dir, 'fonts'))) fs.rmSync(path.join(dir, 'fonts', f));
for (const f of ['KevinSerif-Regular.woff2', 'KevinSerif-Bold.ttf', 'KevinSans-Regular.woff2', 'KevinSans-Bold.woff2']) fs.copyFileSync(path.join(root, 'kit/engine/fonts', f), path.join(dir, 'fonts', f));
if (process.argv.includes('--no-measure')) process.exit(0);

const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
(async () => {
  const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  const out = {};
  for (const [name, width, height, mm] of [['desktop', 1440, 900, 300], ['mobile', 390, 844, 100]]) {
    const p = await b.newPage({ viewport: { width, height } });
    await p.goto('file://' + path.join(dir, 'index.html'));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(200);
    out[name] = await p.evaluate((mm) => {
      const chart = document.getElementById('chart');
      const u = chart.getBoundingClientRect().width / mm;
      const r = {};
      for (const el of chart.querySelectorAll('.b')) {
        const bb = el.getBoundingClientRect();
        r[el.id] = { x: +(bb.left / u).toFixed(1), y: +(bb.top / u).toFixed(1), w: +(bb.width / u).toFixed(1), h: +(bb.height / u).toFixed(1) };
      }
      r.__chart = { h: +(chart.getBoundingClientRect().height / u).toFixed(1) };
      return r;
    }, mm);
    await p.close();
  }
  await b.close();
  for (const name of ['desktop', 'mobile']) {
    console.log(`\n== ${name} ==`);
    for (const [id, r] of Object.entries(out[name])) console.log(id.padEnd(12), `x ${String(r.x).padStart(6)}  y ${String(r.y).padStart(6)}  w ${String(r.w).padStart(6)}  h ${String(r.h).padStart(6)}  bottom ${(r.y + r.h).toFixed(1)}`);
  }
})();
