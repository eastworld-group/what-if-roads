"""Builds public/sat/<z>/<x>/<y>.webp: a real satellite picture of Metro Manila and Nuvali, 10 metres to a pixel.
Source: Copernicus Sentinel-2 true-colour scenes (free, full and open; credit "Contains modified Copernicus Sentinel data"), read from the public sentinel-cogs bucket.
Several clear days are blended by taking the middle value of each pixel, which removes clouds, haze and boats. For looking at only: no road or building is traced from it.
Needs rasterio, numpy, pillow."""
import json, math, os, re, shutil, urllib.request, warnings
from concurrent.futures import ThreadPoolExecutor
import numpy as np, rasterio
from PIL import Image, ImageFilter
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT

HOST = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/'; BOX = (14.10, 120.86, 14.83, 121.20); YEARS = (2024, 2025, 2026); DAYS = 5; TOP, LOW = 14, 9
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'sat'); EARTH = 20037508.342789244
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY='3', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif')

def folders(p): return re.findall(r'<CommonPrefixes><Prefix>([^<]+)', urllib.request.urlopen(f'{HOST}?list-type=2&delimiter=/&prefix={p}', timeout=30).read().decode())
def facts(p):
    n = p.rstrip('/').split('/')[-1]
    try: q = json.load(urllib.request.urlopen(f'{HOST}{p}{n}.json', timeout=30))['properties']; return q.get('eo:cloud_cover', 100), q.get('s2:nodata_pixel_percentage', 100), p, q['datetime'][:10]
    except Exception: return 100, 100, p, ''

def best(square):
    with ThreadPoolExecutor(16) as ex:
        months = [m for y in YEARS for m in folders(f'sentinel-s2-l2a-cogs/51/P/{square}/{y}/')]; scenes = [s for l in ex.map(folders, months) for s in l]; good = sorted(f for f in ex.map(facts, scenes) if f[1] < 1)
    print(square, [(round(c, 1), d) for c, _, _, d in good[:DAYS]], flush=True); return [p for _, _, p, _ in good[:DAYS]], [d for *_, d in good[:DAYS]]

def tile_of(lat, lon, z): n = 2 ** z; return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)

x0, y0 = tile_of(BOX[2], BOX[1], TOP); x1, y1 = tile_of(BOX[0], BOX[3], TOP); x0 -= x0 % 2; y0 -= y0 % 2; W, H = (x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256; size = 2 * EARTH / 2 ** TOP; res = size / 256; frame = from_origin(-EARTH + x0 * size, EARTH - y0 * size, res, res)

def read(p):
    with rasterio.open(f'/vsicurl/{HOST}{p}TCI.tif') as d, WarpedVRT(d, crs='EPSG:3857', transform=frame, width=W, height=H, resampling=Resampling.cubic, nodata=0) as v: return v.read()

def picture(square):
    scenes, days = best(square)
    with ThreadPoolExecutor(4) as ex: layers = list(ex.map(read, scenes))
    out = np.zeros((3, H, W), 'uint8') # 0 means no picture here
    for r in range(0, H, 256): # in strips, to stay small in memory
        part = np.stack([l[:, r:r + 256] for l in layers]).astype('float32'); part[np.broadcast_to(part.max(axis=1, keepdims=True) == 0, part.shape)] = np.nan
        with warnings.catch_warnings(): warnings.simplefilter('ignore'); out[:, r:r + 256] = np.nan_to_num(np.nanmedian(part, axis=0)).astype('uint8')
    return out, days

KEEP = os.environ.get('KEEP') # a folder for the two blended pictures, so the last steps can be repeated without downloading again
def kept(square):
    f = KEEP and os.path.join(KEEP, f'sat-{square}.npz')
    if f and os.path.exists(f): d = np.load(f); return d['p'], list(d['d'])
    p, d = picture(square)
    if f: np.savez(f, p=p, d=np.array(d))
    return p, d
north, a = kept('TS'); south, b = kept('TR'); full = np.where(north.max(axis=0, keepdims=True) == 0, south, north); del north, south; print('empty share', float((full.max(axis=0) == 0).mean()), flush=True)
full = full.astype('float32'); some = full[:, ::4, ::4]; lo, hi = np.percentile(some, 0.5), np.percentile(some, 99.4); full = np.clip((full - lo) / (hi - lo), 0, 1) ** 0.86 # brighter, same colours
grey = full.mean(axis=0, keepdims=True); full = np.clip(grey + (full - grey) * 1.12, 0, 1)
im = Image.fromarray((full.transpose(1, 2, 0) * 255).astype('uint8')).filter(ImageFilter.UnsharpMask(1.6, 70, 2)); shutil.rmtree(OUT, ignore_errors=True); count = 0
for z in range(TOP, LOW - 1, -1):
    k = 2 ** (TOP - z); fx, fy = x0 // k, y0 // k; pad = Image.new('RGB', (((x1 // k) - fx + 1) * 256, ((y1 // k) - fy + 1) * 256), (88, 104, 100)); small = im if k == 1 else im.resize((W // k, H // k), Image.LANCZOS); pad.paste(small, (round((x0 / k - fx) * 256), round((y0 / k - fy) * 256)))
    for i in range(pad.width // 256):
        for j in range(pad.height // 256): os.makedirs(f'{OUT}/{z}/{fx + i}', exist_ok=True); pad.crop((i * 256, j * 256, i * 256 + 256, j * 256 + 256)).save(f'{OUT}/{z}/{fx + i}/{fy + j}.webp', quality=82, method=6); count += 1
json.dump({'credit': 'Contains modified Copernicus Sentinel data 2024-2026', 'days': sorted({str(d) for d in a + b}), 'bounds': [BOX[1], BOX[0], BOX[3], BOX[2]]}, open(f'{OUT}/info.json', 'w')); im.resize((W // 4, H // 4)).save(os.environ.get('PREVIEW', 'sat-preview.jpg')); print(count, 'tiles', W, H)
