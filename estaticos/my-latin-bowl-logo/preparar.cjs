const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const OT_DIR = '/tmp/ot-mlb';

if (!fs.existsSync(path.join(OT_DIR, 'node_modules', 'opentype.js'))) {
  fs.mkdirSync(OT_DIR, { recursive: true });
  execFileSync('npm', ['install', '--no-save', '--prefix', OT_DIR, 'opentype.js'], { stdio: 'inherit' });
}
const opentype = require(path.join(OT_DIR, 'node_modules', 'opentype.js'));

const PACIFICO_URL = 'https://fonts.gstatic.com/s/pacifico/v23/FwZY7-Qmy14u9lezJ96A.ttf';
const FREDOKA_URL = 'https://fonts.gstatic.com/s/fredoka/v17/X7nP4b87HvSqjb_WIi2yDCRwoQ_k7367_B-i2yQag0-mac3OFiXMFg.ttf';
const pacPath = '/tmp/Pacifico-Regular.ttf';
const frePath = '/tmp/Fredoka-Bold.ttf';

execFileSync('curl', ['-fsSL', PACIFICO_URL, '-o', pacPath], { stdio: 'inherit' });
execFileSync('curl', ['-fsSL', FREDOKA_URL, '-o', frePath], { stdio: 'inherit' });

function parseFont(filePath) {
  const buf = fs.readFileSync(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const f = opentype.parse(ab);
  if (!f || typeof f.getPath !== 'function') {
    throw new Error(`No se pudo parsear fuente: ${filePath}`);
  }
  return f;
}

const pacifico = parseFont(pacPath);
const fredoka = parseFont(frePath);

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
    for (const cmd of gp.commands) {
      merged.commands.push(cmd);
    }
    x += g.advanceWidth * scale;
    if (i < glyphs.length - 1) {
      x += font.getKerningValue(g, glyphs[i + 1]) * scale + trackingPx;
    }
  }
  return merged;
}

function renderCenteredPath(opentypePath, targetX, targetCenterY, fill) {
  const bb = opentypePath.getBoundingBox();
  const w = bb.x2 - bb.x1;
  const h = bb.y2 - bb.y1;
  const tx = targetX - w / 2 - bb.x1;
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

// 1. Horizontal lockup (1360 x 520, symmetrical horizontal margins ~72 px left / ~76 px right)
{
  const scriptPath = pacifico.getPath('my latin', 0, 0, 196, { kerning: true, features: { liga: true, calt: true } });
  const bowlPath = pathFromTextTracked(fredoka, 'BOWL', 158, 0.30);

  const rScript = renderCenteredPath(scriptPath, 902, 174, '#CF4326');
  const rBowl = renderCenteredPath(bowlPath, 902, 386, '#08807B');

  const accentW = 148;
  const accentX = 902 - accentW / 2;
  const accentY = 290;

  const svgHoriz = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1360 520" role="img" aria-label="My Latin Bowl — Logotipo completo">
  ${defsMatch ? defsMatch[0] : ''}
  <g transform="translate(22, 14) scale(0.96)">
    ${innerBody}
  </g>
  <g id="wordmark-horizontal">
    ${rScript.el}
    <rect x="${accentX.toFixed(1)}" y="${accentY}" width="${accentW}" height="9" rx="4.5" fill="#FFC233"/>
    ${rBowl.el}
  </g>
</svg>
`;
  fs.writeFileSync(path.join(DIR, 'my-latin-bowl-logo.svg'), svgHoriz, 'utf8');
  console.log(`[Logo H] script=[${rScript.x1.toFixed(1)}..${rScript.x2.toFixed(1)}], bowl=[${rBowl.x1.toFixed(1)}..${rBowl.x2.toFixed(1)}]`);
}

// 2. Vertical / Stacked lockup (1080 x 1080)
{
  const scriptPath = pacifico.getPath('my latin', 0, 0, 188, { kerning: true, features: { liga: true, calt: true } });
  const bowlPath = pathFromTextTracked(fredoka, 'BOWL', 154, 0.30);

  const rScript = renderCenteredPath(scriptPath, 540, 692, '#CF4326');
  const rBowl = renderCenteredPath(bowlPath, 540, 932, '#08807B');

  const accentW = 152;
  const accentX = 540 - accentW / 2;
  const accentY = 824;

  const svgVert = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080" role="img" aria-label="My Latin Bowl — Logotipo completo vertical">
  ${defsMatch ? defsMatch[0] : ''}
  <g transform="translate(243.04, 14) scale(1.16)">
    ${innerBody}
  </g>
  <g id="wordmark-vertical">
    ${rScript.el}
    <rect x="${accentX.toFixed(1)}" y="${accentY}" width="${accentW}" height="10" rx="5" fill="#FFC233"/>
    ${rBowl.el}
  </g>
</svg>
`;
  fs.writeFileSync(path.join(DIR, 'my-latin-bowl-logo-vertical.svg'), svgVert, 'utf8');
  console.log(`[Logo V] script=[${rScript.x1.toFixed(1)}..${rScript.x2.toFixed(1)}] y2=${rScript.y2.toFixed(1)}, bowl=[${rBowl.x1.toFixed(1)}..${rBowl.x2.toFixed(1)}]`);
}
