// Dev helper: screenshots of site/index.html (local file) at 1440x900 and 390x844, first screen + full page.
// usage: PLAYWRIGHT=/path/to/node_modules/playwright node tools/dev/shots.cjs [tag]
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const root = path.resolve(__dirname, '..', '..');
const tag = process.argv[2] ? '-' + process.argv[2] : '';
const exe = process.env.CHROME || path.join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
(async () => {
  const out = path.join(root, 'shots');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  const url = 'file://' + path.join(root, 'site', 'index.html');
  for (const [name, w, h, dpr] of [['desktop', 1440, 900, 1], ['mobile', 390, 844, 2]]) {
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
    const dims = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
    console.log(name, JSON.stringify(dims), errors.length ? 'ERRORS ' + errors.join(' | ') : 'no console errors');
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
