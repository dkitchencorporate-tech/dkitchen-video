import json
import os
import re
import shutil
import subprocess
import unicodedata
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

carpeta = os.environ["REEL_DIR"]
media_dir = os.path.join(carpeta, "assets", "media")
cap_dir = os.path.join(carpeta, "assets", "capturas")
orig_dir = os.path.join(carpeta, "audio", "originales")
sfx_dir = os.path.join(carpeta, "assets", "sfx")
os.makedirs(cap_dir, exist_ok=True)
os.makedirs(orig_dir, exist_ok=True)

def norm_txt(s):
    s = unicodedata.normalize("NFKD", s.lower())
    return "".join(c for c in s if not unicodedata.combining(c))

# 1. Validacion anti-prohibidos
BAD = ["%", "por ciento", "glovo", "uber", "just eat", "deliveroo", "gloriafood", "rappi", "umami", "templao", "catrina", "babu", "venecia", "pollo asado", "nestor", "venta el gallo"]
EM_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")
check_files = [os.path.join(carpeta, "guion.json"), os.path.join(carpeta, "index.html")]
comp_dir = os.path.join(carpeta, "compositions")
for f in sorted(os.listdir(comp_dir)):
    if f.endswith(".html"):
        check_files.append(os.path.join(comp_dir, f))
for fp in check_files:
    raw = open(fp, encoding="utf-8").read()
    body = re.sub(r"<style>.*?</style>|<script>.*?</script>|<[^>]+>", " ", raw, flags=re.S) if fp.endswith(".html") else raw
    low = norm_txt(body)
    for b in BAD:
        assert b not in low, f"FORBIDDEN '{b}' in {fp}"
    assert not EM_RE.search(raw), f"EMOJI in {fp}"
print("[Preparar v3] Prohibidos: 0")

# 2. Recorte transparente de los 6 objetos de estudio + obj_sheet.jpg
objs = ["obj_bolsa_peaje", "obj_campana_servicio", "obj_reloj_arena", "obj_escudo_soporte", "obj_llave_tienda", "obj_mano_senala"]
rembg_remove = None
try:
    from rembg import remove, new_session
    sess = new_session("u2net")
    rembg_remove = lambda im: remove(im, session=sess)
    print("[Preparar v3] rembg u2net listo")
except Exception as e:
    print("[Preparar v3] rembg no disponible, usando flood-fill:", e)

def flood_cutout(im):
    arr = np.array(im.convert("RGBA"))
    rgb = arr[:, :, :3].astype(np.int16)
    h, w = rgb.shape[:2]
    is_bg = (rgb.min(axis=2) > 224) & ((rgb.max(axis=2) - rgb.min(axis=2)) < 22)
    vis = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if is_bg[0, x]: vis[0, x] = True; q.append((0, x))
        if is_bg[h-1, x]: vis[h-1, x] = True; q.append((h-1, x))
    for y in range(h):
        if is_bg[y, 0]: vis[y, 0] = True; q.append((y, 0))
        if is_bg[y, w-1]: vis[y, w-1] = True; q.append((y, w-1))
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy-1, cx), (cy+1, cx), (cy, cx-1), (cy, cx+1)):
            if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx] and is_bg[ny, nx]:
                vis[ny, nx] = True
                q.append((ny, nx))
    alpha = np.where(vis, 0, 255).astype(np.uint8)
    alpha_img = Image.fromarray(alpha, mode="L").filter(ImageFilter.GaussianBlur(0.8))
    arr[:, :, 3] = np.array(alpha_img)
    return Image.fromarray(arr, mode="RGBA")

cut_imgs = []
for name in objs:
    src = os.path.join(media_dir, name + ".jpg")
    dst = os.path.join(media_dir, name + ".png")
    im = Image.open(src).convert("RGBA")
    if name == "obj_reloj_arena":
        # Preservar el cristal central evitando transparentarlo por dentro
        out = flood_cutout(im)
    elif rembg_remove is not None:
        try:
            out = rembg_remove(im).convert("RGBA")
        except Exception:
            out = flood_cutout(im)
    else:
        out = flood_cutout(im)
    out.save(dst, "PNG")
    cut_imgs.append((name, out))

sheet = Image.new("RGB", (900, 800), (247, 245, 242))
for i, (nm, im) in enumerate(cut_imgs):
    col, row = i % 3, i // 3
    cell = Image.new("RGBA", (300, 400), (247, 245, 242, 255))
    im_r = im.copy()
    im_r.thumbnail((280, 380))
    cell.alpha_composite(im_r, ((300 - im_r.width) // 2, 400 - im_r.height))
    sheet.paste(cell.convert("RGB"), (col * 300, row * 400))
sheet.save(os.path.join(cap_dir, "obj_sheet.jpg"), quality=90)
shutil.copyfile(os.path.join(cap_dir, "obj_sheet.jpg"), os.path.join(carpeta, "obj_sheet.jpg"))
print("[Preparar v3] obj_sheet.jpg generado (6/6 PNG transparentes)")

# 3. Musica fallback si ElevenLabs Music dio 429 + dinamica por actos
mus_orig = os.path.join(orig_dir, "musica.mp3")
mus_master = os.path.join(orig_dir, "musica_master.mp3")
if not os.path.exists(mus_orig) or os.path.getsize(mus_orig) < 20000:
    print("[Preparar v3] musica.mp3 ausente -> descargando Crypto.mp3 (CC-BY 4.0)")
    subprocess.run(["curl", "-fsSL", "-A", "Mozilla/5.0", "-o", mus_orig, "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Crypto.mp3"], check=True)
if not os.path.exists(mus_master):
    shutil.copyfile(mus_orig, mus_master)
vol_expr = "if(between(t,15.85,21.05),0.32,if(between(t,21.05,21.46),0.0001,1.0))"
subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", mus_master, "-af", f"volume='{vol_expr}':eval=frame", "-c:a", "libmp3lame", "-b:a", "192k", mus_orig], check=True)
print("[Preparar v3] Dinamica musical por actos aplicada (silencio 21.05-21.46 s)")

# 4. Transcripcion de voz con faster-whisper -> palabras.json y ajuste fino de pantallas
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
    print("[Preparar v3] faster-whisper palabras:", len(words))
except Exception as e:
    print("[Preparar v3] Whisper fallback proporcional:", e)

open(os.path.join(carpeta, "audio", "palabras.json"), "w", encoding="utf-8").write(json.dumps(words, indent=2, ensure_ascii=False))

def find_word_time(tramo, cue_aliases, min_t, max_t):
    aliases = cue_aliases if isinstance(cue_aliases, list) else [cue_aliases]
    aliases = [norm_txt(str(a)) for a in aliases]
    for w in words:
        if w["tramo"] == tramo and min_t <= w["start"] <= max_t:
            if any(a in w["norm"] for a in aliases):
                return w["start"]
    return None

screens = plan["screens"]
starts = [float(s["start"]) for s in screens]
for i in range(1, len(screens)):
    s = screens[i]
    nom = float(s["start"])
    if s["tramo"] != screens[i - 1]["tramo"]:
        continue
    wt = find_word_time(s["tramo"], s["cue"], nom - 0.40, nom + 0.40)
    if wt is not None:
        cand = round(wt - 0.10, 3)
        if cand - starts[i - 1] >= 0.90:
            starts[i] = cand

# Clamp end cleanly to 36.00
for i, s in enumerate(screens):
    st = starts[i]
    en = starts[i + 1] if i + 1 < len(screens) else 36.00
    s["start"] = round(st, 3)
    s["dur"] = round(en - st, 3)
    kwt = find_word_time(s["tramo"], s["kw"], st + 0.15, en - 0.25)
    s["empuja_rel"] = round(kwt - st, 3) if kwt is not None else round(min(s["dur"] - 0.42, max(0.32, s["dur"] * 0.48)), 3)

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

# 5. Pico acustico de cada SFX y alineacion al hit
def peak_offset_s(mp3_path):
    res = subprocess.run(["ffmpeg", "-v", "error", "-i", mp3_path, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True)
    if res.returncode != 0 or len(res.stdout) < 400:
        return (0.0, 1.0)
    sig = np.abs(np.frombuffer(res.stdout, dtype=np.float32))
    idx = int(np.argmax(sig))
    dur_s = round(max(0.25, len(sig) / 16000.0), 3)
    return (round(min(1.4, idx / 16000.0), 3), dur_s)

peaks = {}
for fn in os.listdir(sfx_dir):
    if fn.endswith(".mp3"):
        peaks[fn[:-4]] = peak_offset_s(os.path.join(sfx_dir, fn))

def sub_sfx(m):
    tag = m.group(0)
    hit = float(re.search(r'data-hit="([\d.]+)"', tag).group(1))
    nm = re.search(r'data-sfx-name="([^"]+)"', tag).group(1)
    pk, d_sfx = peaks.get(nm, (0.0, 1.0))
    st = round(max(0.0, hit - pk), 3)
    d_clamped = round(min(d_sfx, max(0.2, 35.95 - st)), 3)
    tag = re.sub(r'data-start="[\d.]+"', f'data-start="{st}"', tag)
    return re.sub(r'data-duration="[\d.]+"', f'data-duration="{d_clamped}"', tag)

idx_html = re.sub(r'<audio id="sfx-\d+"[^>]*>', sub_sfx, idx_html)
open(idx_path, "w", encoding="utf-8", newline="\n").write(idx_html)
print("[Preparar v3] SFX peaks alineados:", peaks)
