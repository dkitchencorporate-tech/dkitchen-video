'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const carpeta = __dirname;
const g = JSON.parse(fs.readFileSync(path.join(carpeta, 'guion.json'), 'utf8'));
const dirOrig = path.join(carpeta, 'audio', 'originales');
fs.mkdirSync(dirOrig, { recursive: true });

function dur(f) {
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', f], { encoding: 'utf8' }).trim());
}

console.log('[Preparar] Instalando edge-tts...');
execFileSync('pip', ['install', '-q', 'edge-tts'], { stdio: 'inherit' });

for (const t of g.tramos_voz) {
  const out = path.join(dirOrig, `voz-${t.id}.mp3`);
  const ventana = Number(t.fin_max) - Number(t.inicio);
  let generado = false;
  for (const rate of ['+12%', '+18%', '+24%', '+30%']) {
    spawnSync('python3', ['-m', 'edge_tts', '--voice', 'es-ES-AlvaroNeural', `--rate=${rate}`, '--text', t.texto, '--write-media', out], { stdio: 'inherit' });
    if (fs.existsSync(out) && fs.statSync(out).size > 1000) {
      const d = dur(out);
      console.log(`[Preparar] ${t.id} rate=${rate} dur=${d.toFixed(2)}s / ventana=${ventana.toFixed(2)}s`);
      if (d <= ventana * 1.08) { generado = true; break; }
    }
  }
  if (!generado && !fs.existsSync(out)) {
    throw new Error('No se pudo generar voz para ' + t.id);
  }
}

const musOut = path.join(dirOrig, 'musica.mp3');
if (!fs.existsSync(musOut)) {
  const r = spawnSync('curl', ['-fsSL', '-A', 'Mozilla/5.0', '-o', musOut, 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Vibing%20Over%20Venus.mp3'], { stdio: 'inherit' });
  let ok = r.status === 0 && fs.existsSync(musOut) && fs.statSync(musOut).size > 50000;
  if (ok) {
    try { if (dur(musOut) < g.duracion + 1) ok = false; } catch { ok = false; }
  }
  if (!ok) {
    const fb = path.resolve(carpeta, '../..', 'reels/lote2-r5-gastro-carta-autor/audio/originales/musica.mp3');
    console.log('[Preparar] Fallback musica ->', fb);
    fs.copyFileSync(fb, musOut);
  }
}
console.log('[Preparar] Listo. Musica dur =', dur(musOut).toFixed(2), 's');
