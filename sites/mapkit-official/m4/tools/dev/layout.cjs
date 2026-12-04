// Dev helper (not part of the build): write a text-only copy of the page (no map images) to
// tmp/layout, measure every text block's rectangle in map millimetres at 1440x900 and 390x844 and
// write tmp/layout/measured.json for tools/dev/make-page-specs.mjs.
// usage: PLAYWRIGHT=/path/to/node_modules/playwright node tools/dev/layout.cjs [--no-measure]
const fs = require('fs');
const path = require('path');
const yaml = require(path.join(__dirname, '..', '..', 'kit', 'node_modules', 'js-yaml'));
const root = path.resolve(__dirname, '..', '..');
const dir = path.join(root, 'tmp', 'layout');
fs.mkdirSync(path.join(dir, 'fonts'), { recursive: true });
const h = (f) => yaml.load(fs.readFileSync(path.join(root, f), 'utf8')).canvas.h;
const tok = {
  DESKTOP_MM_H: h('specs/page-desktop.yaml'), DESKTOP_PX_H: 1, MOBILE_MM_H: h('specs/page-mobile.yaml'),
  JAPAN_LINES: fs.readFileSync(path.join(root, 'specs/japan.yaml'), 'utf8').trimEnd().split('\n').length,
  JAPAN_ITEMS: 29, JAPAN_OVERLAPS: 0, JAPAN_OOB: 0,
  CARD_JAPAN_ITEMS: 29, CARD_JAPAN_OVERLAPS: 0, CARD_JAPAN_OOB: 0,
  RENDERS: 13, SPECS: 6, MP: '25.0',
};
const fill = (s) => s.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in tok ? tok[k] : m));
fs.writeFileSync(path.join(dir, 'index.html'), fill(fs.readFileSync(path.join(root, 'src/index.html'), 'utf8')));
fs.writeFileSync(path.join(dir, 'site.css'), fill(fs.readFileSync(path.join(root, 'src/site.css'), 'utf8')));
fs.copyFileSync(path.join(root, 'src/site.js'), path.join(dir, 'site.js'));
for (const f of fs.readdirSync(path.join(dir, 'fonts'))) fs.rmSync(path.join(dir, 'fonts', f));
for (const f of ['KevinSerif-Regular.woff2', 'KevinSerif-Bold.ttf', 'KevinSans-Regular.woff2', 'KevinSans-Bold.woff2']) fs.copyFileSync(path.join(root, 'kit/engine/fonts', f), path.join(dir, 'fonts', f));
if (process.argv.includes('--no-measure')) process.exit(0);

const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const exe = process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
(async () => {
  const out = {};
  for (const [name, width, height, mm, first] of [['desktop', 1440, 900, 300, 187.5], ['mobile', 390, 844, 100, 216.4]]) {
    // one short-lived browser per viewport: this box shares its memory with other jobs
    const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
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
        r[el.id] = { x: +(bb.left / u).toFixed(2), y: +(bb.top / u).toFixed(2), w: +(bb.width / u).toFixed(2), h: +(bb.height / u).toFixed(2) };
      }
      r.__chart = { h: +(chart.getBoundingClientRect().height / u).toFixed(2) };
      return r;
    }, mm);
    out[name].__first = first;
    await p.close();
    await b.close();
  }
  fs.writeFileSync(path.join(dir, 'measured.json'), JSON.stringify(out, null, 1));
  for (const name of ['desktop', 'mobile']) {
    const first = out[name].__first;
    console.log(`\n== ${name} (first screen ${first} mm) ==`);
    for (const [id, r] of Object.entries(out[name])) {
      if (id === '__first') continue;
      const bottom = r.y + r.h;
      const flag = id === '__chart' ? '' : bottom <= first ? '  on first screen' : r.y < first ? '  CUT by the fold' : '';
      console.log(id.padEnd(12), `x ${String(r.x).padStart(6)}  y ${String(r.y).padStart(7)}  w ${String(r.w).padStart(6)}  h ${String(r.h).padStart(6)}  bottom ${bottom.toFixed(1).padStart(7)}${flag}`);
    }
  }
})().catch((e) => { console.error(e); process.exit(1); });
