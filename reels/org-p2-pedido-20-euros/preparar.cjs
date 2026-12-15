'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const carpeta = __dirname;
const capDir = path.join(carpeta, 'assets', 'capturas');
fs.mkdirSync(capDir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5, locale: 'es-ES' });
  const page = await ctx.newPage();

  async function prep(url) {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
    for (const y of [450, 950, 1450, 0]) {
      await page.evaluate((pos) => window.scrollTo(0, pos), y);
      await page.waitForTimeout(350);
    }
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const imgs = Array.from(document.querySelectorAll('img'));
      await Promise.all(imgs.map(im => im.complete ? Promise.resolve() : new Promise(r => { im.onload = r; im.onerror = r; setTimeout(r, 4000); })));
    });
    await page.waitForTimeout(1200);
  }

  // 1. My Latin Bowl live
  await prep('https://my-latin-bowl.dkitchencorporate.es');
  await page.evaluate(() => window.scrollTo(0, 110));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(capDir, 'mlb_home.jpg'), type: 'jpeg', quality: 92 });
  const fullH = await page.evaluate(() => Math.min(2800, document.body.scrollHeight));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(capDir, 'mlb_scroll.jpg'), type: 'jpeg', quality: 92, clip: { x: 0, y: 0, width: 432, height: Math.max(960, Math.round(fullH * 0.72)) } });

  // Interact with first product / add button for live order view
  await page.evaluate(() => {
    window.scrollTo(0, 620);
    const btns = Array.from(document.querySelectorAll('button, [role="button"], article'));
    const tgt = btns.find(b => /pedir|añadir|elegir|salmón/i.test(b.innerText || '') && b.offsetHeight > 28 && b.offsetHeight < 220);
    if (tgt) tgt.click();
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(capDir, 'mlb_pedido.jpg'), type: 'jpeg', quality: 92 });

  // 2. Seven Food live
  await prep('https://sevenfood.dkitchencorporate.es');
  await page.screenshot({ path: path.join(capDir, 'sf_home.jpg'), type: 'jpeg', quality: 92 });
  await page.screenshot({ path: path.join(capDir, 'sf_scroll.jpg'), type: 'jpeg', quality: 92, fullPage: true });

  // 3. Bokadipan live
  await prep('https://bokadipan.dkitchencorporate.es');
  await page.screenshot({ path: path.join(capDir, 'bk_home.jpg'), type: 'jpeg', quality: 92 });
  await page.screenshot({ path: path.join(capDir, 'bk_scroll.jpg'), type: 'jpeg', quality: 92, fullPage: true });

  await browser.close();

  const env = Object.assign({}, process.env, { REEL_DIR: carpeta });
  execFileSync('python3', ['-m', 'pip', 'install', '-q', 'pillow', 'numpy', 'faster-whisper'], { stdio: 'inherit', env });
  execFileSync('python3', [path.join(carpeta, 'preparar_p0.py')], { stdio: 'inherit', env });
})();
