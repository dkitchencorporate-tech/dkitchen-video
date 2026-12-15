import json
import os
import re
import shutil
import subprocess
import unicodedata

import numpy as np
from PIL import Image

carpeta = os.environ["REEL_DIR"]
cap_dir = os.path.join(carpeta, "assets", "capturas")
orig_dir = os.path.join(carpeta, "audio", "originales")
sfx_dir = os.path.join(carpeta, "assets", "sfx")
comp_dir = os.path.join(carpeta, "compositions")

def norm_txt(s):
    s = unicodedata.normalize("NFKD", s.lower())
    return "".join(c for c in s if not unicodedata.combining(c))

# 1. Anti-forbidden terms & anti-price/QR gate for Tarea 0
BAD = ["%", "por ciento", "glovo", "uber", "just eat", "deliveroo", "gloriafood", "rappi", "500", "700", "375", "99 €", "69 €", "150 €", "1 €", "qr", "umami", "templao", "catrina", "babu", "venecia", "pollo asado", "nestor", "venta el gallo"]
EM_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")
check_files = [os.path.join(carpeta, "guion.json"), os.path.join(carpeta, "index.html")] + [os.path.join(comp_dir, f) for f in sorted(os.listdir(comp_dir)) if f.endswith(".html")]
for fp in check_files:
    raw = open(fp, encoding="utf-8").read()
    body = re.sub(r"<style>.*?</style>|<script>.*?</script>|<[^>]+>", " ", raw, flags=re.S) if fp.endswith(".html") else raw
    low = norm_txt(body)
    for b in BAD:
        assert b not in low, f"FORBIDDEN '{b}' in {fp}"
    assert not re.search(r"\bia\b", low), f"FORBIDDEN word IA in {fp}"
    assert not EM_RE.search(raw), f"EMOJI in {fp}"
print("[Preparar P0] Validacion prohibidos/QR/precio: OK")

# 2. Contact sheet 3x2 de las capturas reales vivas
shots = ["mlb_home.jpg", "mlb_scroll.jpg", "mlb_pedido.jpg", "sf_home.jpg", "sf_scroll.jpg", "bk_home.jpg"]
sheet = Image.new("RGB", (900, 1000), (243, 251, 248))
for i, fn in enumerate(shots):
    p = os.path.join(cap_dir, fn)
    if not os.path.exists(p):
        continue
    im = Image.open(p).convert("RGB")
    im = im.crop((0, 0, im.width, min(im.height, 1920)))
    im.thumbnail((286, 485))
    col, row = i % 3, i // 3
    sheet.paste(im, (col * 300 + (300 - im.width) // 2, row * 500 + (500 - im.height) // 2))
sheet.save(os.path.join(cap_dir, "apps_vivo_sheet.jpg"), quality=90)
print("[Preparar P0] apps_vivo_sheet.jpg guardado")

# 3. Musica fallback solo si ElevenLabs Music dio 429
mus_orig = os.path.join(orig_dir, "musica.mp3")
if not os.path.exists(mus_orig) or os.path.getsize(mus_orig) < 20000:
    print("[Preparar P0] musica.mp3 ausente -> fallback Inspired.mp3 (CC-BY 4.0)")
    subprocess.run(["curl", "-fsSL", "-A", "Mozilla/5.0", "-o", mus_orig, "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Inspired.mp3"], check=True)

# 4. Transcripcion Whisper -> palabras.json y ajuste fino de cortes y EMPUJA
plan = json.load(open(os.path.join(carpeta, "timeline_plan.json"), encoding="utf-8"))
tr_starts = {t["id"]: float(t["inicio"]) for t in plan["tramos"]}
words = []
try:
    from faster_whisper import WhisperModel
    wm = WhisperModel("base", device="cpu", compute_type="int8")
    for tid, t0 in tr_starts.items():
        vp = os.path.join(orig_dir, f"voz-{tid}.mp3")
        if not os.path.exists(vp):
            continue
        segs, _ = wm.transcribe(vp, language="es", word_timestamps=True)
        for seg in segs:
            for w in getattr(seg, "words", []) or []:
                words.append({"tramo": tid, "word": w.word.strip(), "norm": norm_txt(w.word.strip()), "start": round(t0 + float(w.start), 3), "end": round(t0 + float(w.end), 3)})
    print("[Preparar P0] Whisper palabras:", len(words))
except Exception as e:
    print("[Preparar P0] Whisper fallback:", e)
open(os.path.join(carpeta, "audio", "palabras.json"), "w", encoding="utf-8").write(json.dumps(words, indent=2, ensure_ascii=False))

def find_w(tramo, aliases, min_t, max_t):
    als = [norm_txt(str(a)) for a in (aliases if isinstance(aliases, list) else [aliases])]
    for w in words:
        if w["tramo"] == tramo and min_t <= w["start"] <= max_t:
            if any(a in w["norm"] for a in als):
                return w["start"]
    return None

screens = plan["screens"]
starts = [float(s["start"]) for s in screens]
for i in range(1, len(screens)):
    s = screens[i]
    if s["tramo"] != screens[i - 1]["tramo"]:
        continue
    nom = float(s["start"])
    wt = find_w(s["tramo"], s["cue"], nom - 0.45, nom + 0.45)
    if wt is not None:
        cand = round(wt - 0.10, 3)
        if cand - starts[i - 1] >= 1.15:
            starts[i] = cand

tot = float(plan.get("duracion", 22.0))
for i, s in enumerate(screens):
    st = starts[i]
    en = starts[i + 1] if i + 1 < len(screens) else tot
    s["start"] = round(st, 3)
    s["dur"] = round(en - st, 3)
    kwt = find_w(s["tramo"], s["kw"], st + 0.15, en - 0.25)
    s["empuja_rel"] = round(kwt - st, 3) if kwt is not None else round(min(s["dur"] - 0.35, max(0.28, s["dur"] * 0.48)), 3)

idx_path = os.path.join(carpeta, "index.html")
idx_html = open(idx_path, encoding="utf-8").read()
for s in screens:
    pat = rf'(<div id="{s["id"]}"[^>]*data-start=")[\d.]+(" data-duration=")[\d.]+(")'
    idx_html = re.sub(pat, rf'\g<1>{s["start"]}\g<2>{s["dur"]}\g<3>', idx_html)
    cf = os.path.join(comp_dir, f"{s['id']}.html")
    chtml = open(cf, encoding="utf-8").read()
    chtml = re.sub(r"const DUR = [\d.]+;", f'const DUR = {s["dur"]};', chtml)
    chtml = re.sub(r"const EMPUJA = [\d.]+;", f'const EMPUJA = {s["empuja_rel"]};', chtml)
    open(cf, "w", encoding="utf-8", newline="\n").write(chtml)

def peak_offset(mp3_path):
    res = subprocess.run(["ffmpeg", "-v", "error", "-i", mp3_path, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True)
    if res.returncode != 0 or len(res.stdout) < 400:
        return (0.0, 0.8)
    sig = np.abs(np.frombuffer(res.stdout, dtype=np.float32))
    idx = int(np.argmax(sig))
    return (round(min(0.8, idx / 16000.0), 3), round(max(0.25, len(sig) / 16000.0), 3))

peaks = {fn[:-4]: peak_offset(os.path.join(sfx_dir, fn)) for fn in os.listdir(sfx_dir) if fn.endswith(".mp3")}
def sub_sfx(m):
    tag = m.group(0)
    hit = float(re.search(r'data-hit="([\d.]+)"', tag).group(1))
    nm = re.search(r'data-sfx-name="([^"]+)"', tag).group(1)
    pk, dur_s = peaks.get(nm, (0.0, 0.8))
    st = round(max(0.0, hit - pk), 3)
    d_clamped = round(min(dur_s, max(0.2, tot - 0.05 - st)), 3)
    tag = re.sub(r'data-start="[\d.]+"', f'data-start="{st}"', tag)
    return re.sub(r'data-duration="[\d.]+"', f'data-duration="{d_clamped}"', tag)

idx_html = re.sub(r'<audio id="sfx-\d+"[^>]*>', sub_sfx, idx_html)
open(idx_path, "w", encoding="utf-8", newline="\n").write(idx_html)
print("[Preparar P0] SFX peaks y timeline listos")
