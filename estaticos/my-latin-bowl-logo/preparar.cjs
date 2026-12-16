const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const OT_DIR = '/tmp/ot-mlb';

function fetchFile(url, dest) {
  execFileSync('curl.exe', ['-fsSL', url, '-o', dest], { stdio: 'inherit' });
}

if (!fs.existsSync(path.join(OT_DIR, 'node_modules', 'opentype.js'))) {
  fs.mkdirSync(OT_DIR, { recursive: true });
  execFileSync('npm', ['install', '--no-save', '--prefix', OT_DIR, 'opentype.js'], { stdio: 'inherit' });
}
const opentype = require(path.join(OT_DIR, 'node_modules', 'opentype.js'));

const PACIFICO_URL = 'https://fonts.gstatic.com/s/pacifico/v23/FwZY7-Qmy14u9lezJ96A.ttf';
const FREDOKA_URL = 'https://fonts.gstatic.com/s/fredoka/v17/X7nP4b87HvSqjb_WIi2yDCRwoQ_k7367_B-i2yQag0-mac3OFiXMFg.ttf';
const pacPath = '/tmp/Pacifico-Regular.ttf';
const frePath = '/tmp/Fredoka-Bold.ttf';

// Use curl on Linux VM (curl, not curl.exe)
execFileSync('curl', ['-fsSL', PACIFICO_URL, '-o', pacPath], { stdio: 'inherit' });
execFileSync('curl', ['-fsSL', FREDOKA_URL, '-o', frePath], { stdio: 'inherit' });

const pacifico = opentype.loadSync(pacPath);
const fredoka = opentype.loadSync(frePath);

const emblemaRaw = fs.readFileSync(path.join(DIR, 'emblema.raw'), 'utf8');
const defsMatch = emblemaRaw.match(/<defs>[\s\S]*?<\/defs>/);
const innerBody = emblemaRaw
  .replace(/<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '')
  .replace(/<defs>[\s\S]*?<\/defs>/, '')
  .trim();

function pathFromTextTracked(font, text, size, trackingEm) {
  const glyphs = font.stringToGlyphs(text);
  const trackingPx = size * trackingEm;
  const scale = size / font.unitsPerEm;
  const merged = new opentype.Path();
  let x = 0;
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    const gp = g.getPath(x, 0, size);
    merged.extend(gp);
    x += g.advanceWidth * scale;
    if (i < glyphs.length - 1) {
      x += font.getKerningValue(g, glyphs[i + 1]) * scale + trackingPx;
    }
  }
  return merged;
}

function renderCenteredPath(opentypePath, targetLeftX, targetCenterY, fill, centerX = false) {
  const bb = opentypePath.getBoundingBox();
  const w = bb.x2 - bb.x1;
  const h = bb.y2 - bb.y1;
  const tx = centerX ? (targetLeftX - w / 2 - bb.x1) : (targetLeftX - bb.x1);
  const ty = targetCenterY - h / 2 - bb.y1;
  const d = opentypePath.toPathData(2);
  return {
    el: `<path d="${d}" fill="${fill}" transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)})"/>`,
    width: w,
    height: h,
    x1: tx + bb.x1,
    y1: ty + bb.y1,
    x2: tx + bb.x2,
    y2: ty + bb.y2,
  };
}

// 1. Horizontal lockup (1600 x 520)
{
  const scriptPath = pacifico.getPath('my latin', 0, 0, 182, { kerning: true, features: { liga: true, calt: true } });
  const bowlPath = pathFromTextTracked(fredoka, 'BOWL', 152, 0.28);

  const sbb = scriptPath.getBoundingBox();
  const bbb = bowlPath.getBoundingBox();
  const sw = sbb.x2 - sbb.x1;
  const bw = bbb.x2 - bbb.x1;
  const maxW = Math.max(sw, bw);
  const wordmarkCenterX = 560 + maxW / 2;

  const rScript = renderCenteredPath(scriptPath, wordmarkCenterX, 178, '#CF4326', true);
  const rBowl = renderCenteredPath(bowlPath, wordmarkCenterX, 370, '#08807B', true);

  // Subtle mango pill accent flanking the script & BOWL transition
  const accentW = 148;
  const accentX = wordmarkCenterX - accentW / 2;
  const accentY = 272;

  // Emblem on left: 512x512 inner art spans roughly x 50..465, y 76..438 (center 257.5, 257)
  // Scale 0.96 -> 491.5 wide, center at (270, 260) => tx = 270 - 257.5*0.96 = 22.8, ty = 260 - 257*0.96 = 13.3
  const svgHoriz = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 520" role="img" aria-label="My Latin Bowl — Logotipo completo">
  ${defsMatch ? defsMatch[0] : ''}
  <g transform="translate(36, 16) scale(0.95)">
    ${innerBody}
  </g>
  <g id="wordmark-horizontal">
    ${rScript.el}
    <rect x="${accentX.toFixed(1)}" y="${accentY}" width="${accentW}" height="10" rx="5" fill="#FFC233"/>
    <circle cx="${(accentX - 24).toFixed(1)}" cy="${accentY + 5}" r="6" fill="#9BD149"/>
    <circle cx="${(accentX + accentW + 24).toFixed(1)}" cy="${accentY + 5}" r="6" fill="#9BD149"/>
    ${rBowl.el}
  </g>
</svg>
`;
  fs.writeFileSync(path.join(DIR, 'my-latin-bowl-logo.svg'), svgHoriz, 'utf8');
  console.log(`[Logo H] script=${sw.toFixed(1)}x${rScript.height.toFixed(1)}, bowl=${bw.toFixed(1)}x${rBowl.height.toFixed(1)}, maxX=${Math.max(rScript.x2, rBowl.x2).toFixed(1)}`);
}

// 2. Vertical / Stacked lockup (1080 x 1080)
{
  const scriptPath = pacifico.getPath('my latin', 0, 0, 178, { kerning: true, features: { liga: true, calt: true } });
  const bowlPath = pathFromTextTracked(fredoka, 'BOWL', 150, 0.28);

  const rScript = renderCenteredPath(scriptPath, 540, 708, '#CF4326', true);
  const rBowl = renderCenteredPath(bowlPath, 540, 910, '#08807B', true);

  const accentW = 160;
  const accentX = 540 - accentW / 2;
  const accentY = 805;

  // Emblem scale 1.16: 512*1.16 = 593.92 -> center X = 540 => tx = 540 - 256*1.16 = 243.04, ty = 22
  const svgVert = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080" role="img" aria-label="My Latin Bowl — Logotipo completo vertical">
  ${defsMatch ? defsMatch[0] : ''}
  <g transform="translate(243.04, 18) scale(1.16)">
    ${innerBody}
  </g>
  <g id="wordmark-vertical">
    ${rScript.el}
    <rect x="${accentX.toFixed(1)}" y="${accentY}" width="${accentW}" height="11" rx="5.5" fill="#FFC233"/>
    <circle cx="${(accentX - 26).toFixed(1)}" cy="${accentY + 5.5}" r="6.5" fill="#9BD149"/>
    <circle cx="${(accentX + accentW + 26).toFixed(1)}" cy="${accentY + 5.5}" r="6.5" fill="#9BD149"/>
    ${rBowl.el}
  </g>
</svg>
`;
  fs.writeFileSync(path.join(DIR, 'my-latin-bowl-logo-vertical.svg'), svgVert, 'utf8');
  console.log(`[Logo V] scriptBox=[${rScript.x1.toFixed(1)}..${rScript.x2.toFixed(1)}], bowlBox=[${rBowl.x1.toFixed(1)}..${rBowl.x2.toFixed(1)}]`);
}
