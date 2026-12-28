"""Cuts, loops and shrinks the CC0 sounds in art/raw/sounds into public/sounds.

blender --background --factory-startup --python art/sounds.py
Sources and licences: public/sounds/SOURCES.md. Uses only Blender's own audio tools.
Loops are .ogg because .mp3 adds a tiny silence at the join. Single sounds are .mp3.
"""
from pathlib import Path

import aud
import numpy as np

HERE = Path(__file__).resolve().parent
RAW, OUT = HERE / 'raw' / 'sounds', HERE.parent / 'public' / 'sounds'
OUT.mkdir(parents=True, exist_ok=True)
db = lambda v: 20 * np.log10(max(float(v), 1e-9))


def read(name, low_cut=0):
    sound = aud.Sound(str(RAW / name))
    if low_cut:
        sound = sound.highpass(low_cut)
    rate, channels = sound.specs
    return np.array(sound.data(), dtype=np.float32).reshape(-1, channels), int(rate)


def level(x, loud=None, peak=-3.0):
    """Sets the average loudness, then rounds off any peaks above the limit."""
    top = 10 ** (peak / 20)
    if loud is None:
        return x * (top / np.abs(x).max())
    x = x * (10 ** (loud / 20) / np.sqrt((x ** 2).mean()))
    return top * np.tanh(x / top)


def loop(x, rate, start, seconds, blend):
    """Takes a stretch and fades its tail into its beginning, so it repeats without a gap."""
    a, n, f = int(start * rate), int(seconds * rate), int(blend * rate)
    piece = x[a:a + n + f]
    assert len(piece) == n + f, f'recording too short: {len(x) / rate:.1f} s'
    t = np.linspace(0, np.pi / 2, f, dtype=np.float32)[:, None]
    out = piece[:n].copy()
    out[:f] = piece[:f] * np.sin(t) + piece[n:n + f] * np.cos(t)
    return out


def trim(x, rate, floor=-55, tail=0.02):
    """Removes silence before and after, and softens both ends."""
    loud = np.where(np.abs(x).max(axis=1) > np.abs(x).max() * 10 ** (floor / 20))[0]
    x = x[max(0, loud[0] - int(0.002 * rate)):loud[-1] + int(tail * rate)].copy()
    a, b = int(0.002 * rate), int(min(0.03, len(x) / rate / 4) * rate)
    x[:a] *= np.linspace(0, 1, a)[:, None]
    x[-b:] *= np.linspace(1, 0, b)[:, None]
    # .mp3 is written in blocks of 1152. A half-filled last block comes out as a loud pop.
    return np.concatenate([x, np.zeros((1152 * 2 - len(x) % 1152, x.shape[1]), np.float32)])


def save(name, x, rate, kbps):
    path, channels = OUT / name, x.shape[1]
    ogg = name.endswith('.ogg')
    aud.Sound.buffer(np.ascontiguousarray(x, dtype=np.float32), rate).write(
        str(path), rate, channels, aud.FORMAT_FLOAT32 if ogg else aud.FORMAT_S16,
        aud.CONTAINER_OGG if ogg else aud.CONTAINER_MP3, aud.CODEC_VORBIS if ogg else aud.CODEC_MP3, kbps * 1000)
    back = aud.Sound(str(path))
    r, c = back.specs
    y = np.array(back.data()).reshape(-1, c)
    end = np.abs(y[-int(0.01 * r):]).max()
    assert ogg or end < 0.02, f'{name} ends with a pop ({end:.2f})'
    jump, usual = np.abs(y[0] - y[-1]).max(), np.percentile(np.abs(np.diff(y, axis=0)), 99)
    print(f'SOUND {name:22} {path.stat().st_size / 1024:6.1f} KB {len(y) / r:6.2f} s {c} ch  average {db(np.sqrt((y ** 2).mean())):6.1f} dB  peak {db(np.abs(y).max()):6.1f} dB  join {jump:.4f} (usual step up to {usual:.4f})')


x, r = read('busy.mp3', low_cut=60)
save('traffic_loop.ogg', level(loop(x, r, 1.0, 26, 5), -24, -3), r, 80)
x, r = read('heavy.mp3')
save('rain_loop.ogg', level(loop(x, r, 0.2, 13.2, 1.8), -25, -3), r, 112)
x, r = read('construct.mp3', low_cut=50)
save('construction_loop.ogg', level(loop(x, r, 14.0, 26, 4), -24, -3), r, 80)
for source, name, peak in (('horn.mp3', 'jeepney_horn.mp3', -4), ('click.mp3', 'click.mp3', -12), ('chime.mp3', 'success.mp3', -6)):
    x, r = read(source)
    save(name, level(trim(x, r), peak=peak), r, 128)
print('DONE')
