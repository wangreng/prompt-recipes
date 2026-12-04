// Dev helper: screenshots of site/index.html (local file) at 1440x900 and 390x844, first screen + full page.
// Also measures what the first screen shows (block rectangles in CSS px, images loaded) and writes
// shots/measure<tag>.json, so the screenshots can be checked without looking at them.
// usage: PLAYWRIGHT=/path/to/node_modules/playwright node tools/dev/shots.cjs [tag]
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const root = path.resolve(__dirname, '..', '..');
const tag = process.argv[2] ? '-' + process.argv[2] : '';
const exe = process.env.CHROME || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'];
(async () => {
  const out = path.join(root, 'shots');
  fs.mkdirSync(out, { recursive: true });
  const url = 'file://' + path.join(root, 'site', 'index.html');
  const report = {};
  for (const [name, w, h, dpr] of [['desktop', 1440, 900, 1], ['mobile', 390, 844, 2]]) {
    // one short-lived browser per viewport: this box shares its memory with other jobs
    const browser = await chromium.launch({ executablePath: exe, args: ARGS });
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(url, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, `${name}-first${tag}.png`) });
    await page.screenshot({ path: path.join(out, `${name}-full${tag}.png`), fullPage: true });
    const m = await page.evaluate(() => {
      const vh = window.innerHeight, vw = window.innerWidth;
      const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), right: Math.round(r.right) }; };
      const blocks = {};
      for (const el of document.querySelectorAll('.b')) {
        const r = rect(el);
        blocks[el.id] = { ...r, onFirst: r.y < vh, whole: r.bottom <= vh, inWidth: r.x >= 0 && r.right <= vw };
      }
      const imgs = [...document.images].map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth, h: i.naturalHeight }));
      const copy = document.querySelector('.copy');
      const fonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight);
      return { vw, vh, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, blocks, imgs, copy: copy ? rect(copy) : null, fonts };
    });
    m.errors = errors;
    report[name] = m;
    console.log(name, 'scroll', m.scrollW + 'x' + m.scrollH, 'viewport', m.vw + 'x' + m.vh, errors.length ? 'ERRORS ' + errors.join(' | ') : 'no console errors');
    for (const [id, r] of Object.entries(m.blocks)) {
      if (r.y < m.vh) console.log('  ' + id.padEnd(12) + ' y ' + String(r.y).padStart(5) + '  bottom ' + String(r.bottom).padStart(5) + (r.whole ? '  whole block on the first screen' : '  CUT by the fold') + (r.inWidth ? '' : '  OVERFLOWS the width'));
    }
    await ctx.close();
    await browser.close();
  }
  fs.writeFileSync(path.join(out, `measure${tag}.json`), JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
