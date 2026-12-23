#!/usr/bin/env python3
"""COMIX Edition - Aufnahmen zu einem Klang-Bundle packen (BAXHAND).

  assets/comix/sound/raw/<gruppe>_<nr>.flac   geschnittene Takes, mehrere je Gruppe = Varianten
  assets/comix/sound/QUELLEN.md               Herkunft und Lizenz je Datei (Pflicht)
  ->  assets/comix/baxhand.sound.js           window.BAXHAND_SOUNDS (Base64-MP3)

Eine normale <script>-Datei mit Data-URIs läuft auch von file://. MP3, weil Safari OGG nicht
zuverlässig dekodiert. Je Take: Tiefen unter 45 Hz weg, Lautheit der Gruppe angleichen (lauteste
50 ms), Spitzen weich begrenzen, Blenden, MP3. Schleifen (LOOPS) werden nahtlos: Ende in den Anfang
geblendet, davor und dahinter 0,1 s Fortsetzung, damit die Lücke der MP3-Kodierung nicht stört.

Lizenzsperre: Ohne Zeile in QUELLEN.md mit CC0, Public Domain oder eigener Aufnahme packt das Skript nichts.

  python3 tools/sound-packer/pack-comix.py                     # braucht numpy und ffmpeg
  python3 tools/sound-packer/pack-comix.py --preview hoer.mp3  # zusätzlich alle Takes nacheinander
"""
import argparse, base64, hashlib, json, os, re, subprocess, sys
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DIR = os.path.join(ROOT, 'assets/comix/sound')
SR, PAD = 44100, 0.1
# Ziel-Lautheit in dBFS (lauteste 50 ms). Was hier fehlt, bekommt -14
LOUD = {'boom': -8, 'blast': -9, 'smash': -9, 'ball': -11, 'sign': -12, 'pan': -12, 'banjo': -13, 'bend': -13, 'swat': -11, 'fall': -11, 'splat': -11,
        'crowd': -20, 'flies': -20, 'fuse': -18, 'blizzard': -18, 'step': -20, 'cough': -17, 'page': -18, 'lighter': -20, 'clink': -19, 'debris': -16}
LOOPS = {'crowd': 1.2, 'flies': 0.25, 'fuse': 0.4}          # Gruppe: Länge der Überblendung in Sekunden
STEREO = {'crowd', 'cheer', 'laugh', 'boom'}
KBPS = {'crowd': 96, 'cheer': 96, 'laugh': 80, 'boom': 112}   # sonst 80, mono
NAME = re.compile(r'^([a-z]+)_(\d+)\.flac$')
LICENSES = ('cc0', 'public domain', 'eigene aufnahme')


def sources():
    out = {}
    for line in open(os.path.join(DIR, 'QUELLEN.md'), encoding='utf-8'):
        c = [x.strip() for x in line.strip().strip('|').split('|')]
        if len(c) >= 4 and NAME.match(c[0]):
            out[c[0]] = c[2]
    return out


def read(path, ch):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-af', 'highpass=f=45', '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<f4').reshape(-1, ch).astype('float64')


def mp3(x, kbps):
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    return subprocess.run(['ffmpeg', '-v', 'error', '-f', 's16le', '-ar', str(SR), '-ac', str(x.shape[1]), '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-f', 'mp3', '-'], input=pcm, capture_output=True, check=True).stdout


def process(x, group):
    if group in LOOPS:
        n = int(LOOPS[group] * SR); k = np.linspace(0, 1, n)[:, None]
        x = np.concatenate([x[-n:] * np.sqrt(1 - k) + x[:n] * np.sqrt(k), x[n:-n]])
    w = int(0.05 * SR); m = (x ** 2).mean(axis=1); m = np.pad(m, (0, max(0, w - len(m))))
    loud = float(np.sqrt(np.max(np.convolve(m, np.ones(w) / w, mode='valid')))); g = 10 ** (LOUD.get(group, -14) / 20) / max(loud, 1e-6)
    x = x * min(g, 1.9 / float(np.max(np.abs(x)))); x = np.where(np.abs(x) > 0.6, np.sign(x) * (0.6 + 0.33 * np.tanh((np.abs(x) - 0.6) / 0.33)), x)
    if group in LOOPS:
        n = int(PAD * SR); return np.concatenate([x[-n:], x, x[:n]]), g
    a, b = int(0.002 * SR), int(min(0.12, 0.25 * len(x) / SR) * SR); x[:a] *= np.linspace(0, 1, a)[:, None]; x[-b:] *= np.linspace(1, 0, b)[:, None] ** 1.5
    return x, g


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); ap.add_argument('--preview'); args = ap.parse_args()
    src, bad, out, prev, total = sources(), [], {}, [], 0
    for f in sorted(os.listdir(os.path.join(DIR, 'raw')), key=lambda s: (s.split('_')[0], len(s), s)):
        m = NAME.match(f)
        if not m: bad.append(f'{f}: Name passt nicht zu <gruppe>_<nr>.flac'); continue
        if f not in src: bad.append(f'{f}: fehlt in QUELLEN.md'); continue
        if not src[f].lower().startswith(LICENSES): bad.append(f'{f}: Lizenz "{src[f]}" nicht erlaubt'); continue
        g = m.group(1); x, gain = process(read(os.path.join(DIR, 'raw', f), 2 if g in STEREO else 1), g); d = mp3(x, KBPS.get(g, 80)); total += len(d)
        e = out.setdefault(g, {'takes': []}); e['takes'].append(base64.b64encode(d).decode())
        if g in LOOPS: e['loop'] = [PAD, round(len(x) / SR - PAD, 4)]
        prev += [np.repeat(x, 2, axis=1) if x.shape[1] == 1 else x, np.zeros((SR // 2, 2))]
        print(f'{f:16s} {len(x) / SR:5.2f} s  {20 * np.log10(gain):+6.1f} dB  {len(d) / 1024:5.1f} KB')
    for f in src:
        if not os.path.exists(os.path.join(DIR, 'raw', f)): bad.append(f'{f}: steht in QUELLEN.md, liegt aber nicht in raw/')
    if bad: print('NICHTS GEPACKT\n  ' + '\n  '.join(bad)); sys.exit(1)
    p = os.path.join(ROOT, 'assets/comix/baxhand.sound.js')
    with open(p, 'w', encoding='utf-8') as h:
        h.write('// Generiert von tools/sound-packer/pack-comix.py - nicht von Hand ändern. Herkunft: assets/comix/sound/QUELLEN.md\n')
        h.write('window.BAXHAND_SOUNDS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
    # assets/ stempelt bump-version.mjs nicht: Das Bundle bekommt seine Version aus dem Inhalt, sonst bleibt das alte im Browser-Cache
    page = os.path.join(ROOT, 'baxhand.html'); html = open(page, encoding='utf-8').read(); v = hashlib.sha1(open(p, 'rb').read()).hexdigest()[:10]
    html, n = re.subn(r'(assets/comix/baxhand\.sound\.js\?v=)[^"]*', r'\g<1>' + v, html)
    if n != 1: print('baxhand.html: Verweis auf baxhand.sound.js nicht gefunden'); sys.exit(1)
    open(page, 'w', encoding='utf-8').write(html)
    print(f'{len(src)} Takes in {len(out)} Gruppen, {total / 1024:.0f} KB MP3 -> {os.path.relpath(p, ROOT)} ({os.path.getsize(p) / 1024:.0f} KB)')
    if args.preview: open(args.preview, 'wb').write(mp3(np.concatenate(prev), 128))


if __name__ == '__main__':
    main()
