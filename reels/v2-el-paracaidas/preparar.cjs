'use strict';
// V2 el paracaídas: captura real de My Latin Bowl (única marca de muestra) para el móvil de la escena 5. Solo en la nube.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const capDir = path.join(__dirname, 'assets', 'capturas');
fs.mkdirSync(capDir, { recursive: true });
(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5, locale: 'es-ES' });
  const page = await ctx.newPage();
  await page.goto('https://my-latin-bowl.dkitchencorporate.es', { waitUntil: 'networkidle', timeout: 45000 });
  for (const y of [450, 950, 1450, 0]) { await page.evaluate((p) => window.scrollTo(0, p), y); await page.waitForTimeout(350); }
  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.all(imgs.map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = r; im.onerror = r; setTimeout(r, 4000); }))));
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(capDir, 'mlb_home.jpg'), type: 'jpeg', quality: 92 });
  await page.evaluate(() => window.scrollTo(0, 640));
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(capDir, 'mlb_carta.jpg'), type: 'jpeg', quality: 92 });
  await browser.close();
  console.log('[preparar] capturas de My Latin Bowl listas');
})().catch((e) => { console.error(e); process.exit(1); });
