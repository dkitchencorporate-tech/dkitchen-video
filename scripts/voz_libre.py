import os, time, torch, torchaudio
_load = torch.load
torch.load = lambda *a, **k: _load(*a, **{**k, "map_location": "cpu"})
from chatterbox.mtl_tts import ChatterboxMultilingualTTS
os.makedirs("salida_voz_libre", exist_ok=True)
t0 = time.time()
m = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
print(f"modelo cargado en {time.time()-t0:.0f} s")
for i, txt in enumerate(os.environ["TEXTOS"].split("|")):
    t = time.time()
    wav = m.generate(txt.strip(), language_id="es", exaggeration=float(os.environ.get("EXA", "0.6")), cfg_weight=0.4)
    p = f"salida_voz_libre/frase_{i+1}.wav"
    torchaudio.save(p, wav, m.sr)
    print(f"frase {i+1}: {wav.shape[-1]/m.sr:.2f} s de audio en {time.time()-t:.0f} s de CPU")
