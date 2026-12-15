'use strict';
const path = require('path');
const { execFileSync } = require('child_process');
const env = Object.assign({}, process.env, { REEL_DIR: __dirname });
execFileSync('python3', ['-m', 'pip', 'install', '-q', 'pillow', 'numpy', 'rembg[cpu]', 'onnxruntime', 'faster-whisper'], { stdio: 'inherit', env });
execFileSync('python3', [path.join(__dirname, 'preparar_v3.py')], { stdio: 'inherit', env });
