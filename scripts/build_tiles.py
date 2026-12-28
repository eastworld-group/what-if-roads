"""Builds public/map/<name>.pmtiles, the background map: land, water, parks, buildings, every street, and names.
Everything comes from OpenStreetMap through Overture Maps (ODbL). Shapes from any other source are dropped. Needs `tippecanoe`."""
import json, os, shutil, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_map import MAJOR, coords, covers, osm
from fetch_overture import fetch_table
import struct

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'public', 'map')
MAPS = {'metro-manila': [14.345, 120.905, 14.785, 121.14], 'nuvali': [14.195, 121.005, 14.28, 121.115]}
RANK = {'motorway': 7, 'trunk': 6, 'primary': 5, 'secondary': 4, 'tertiary': 3, 'unclassified': 2, 'unknown': 2, 'residential': 2, 'living_street': 1, 'service': 1}
PATHS = {'footway', 'path', 'pedestrian', 'steps', 'cycleway'}
LAND = {'park': 'park', 'garden': 'park', 'grass': 'green', 'grassland': 'green', 'recreation_ground': 'park', 'pitch': 'pitch', 'playground': 'park', 'golf_course': 'green', 'fairway': 'green', 'cemetery': 'green', 'wood': 'wood', 'forest': 'wood',
        'scrub': 'wood', 'farmland': 'green', 'meadow': 'green', 'nature_reserve': 'park', 'wetland': 'wood', 'beach': 'sand', 'sand': 'sand', 'school': 'campus', 'college': 'campus', 'university': 'campus', 'hospital': 'hospital', 'clinic': 'hospital',
        'retail': 'shops', 'commercial': 'shops', 'industrial': 'industry', 'aerodrome': 'airport', 'airport': 'airport', 'runway': 'airport', 'military': 'industry', 'plaza': 'campus'}

def geometry(wkb):
    """WKB to GeoJSON, keeping holes and separate parts."""
    end = '<' if wkb[0] else '>'
    def one(o):
        kind = struct.unpack_from(end + 'I', wkb, o + 1)[0] % 1000; o += 5
        def line(o):
            n = struct.unpack_from(end + 'I', wkb, o)[0]; v = struct.unpack_from(f'{end}{2 * n}d', wkb, o + 4); return [[round(a, 6), round(b, 6)] for a, b in zip(v[::2], v[1::2])], o + 4 + 16 * n
        if kind == 1: return 'Point', list(struct.unpack_from(end + '2d', wkb, o)), o + 16
        if kind == 2: c, o = line(o); return 'LineString', c, o
        n = struct.unpack_from(end + 'I', wkb, o)[0]; o += 4; parts = []
        for _ in range(n):
            if kind == 3: c, o = line(o)
            else: _, c, o = one(o)
            parts.append(c)
        return {3: 'Polygon', 4: 'MultiPoint', 5: 'MultiLineString', 6: 'MultiPolygon'}[kind], parts, o
    t, c, _ = one(0); return {'type': t, 'coordinates': c}

def middle(g):
    ring = g['coordinates'][0] if g['type'] == 'Polygon' else max(g['coordinates'], key=lambda p: len(p[0]))[0]
    x = [p[0] for p in ring]; y = [p[1] for p in ring]; return [(min(x) + max(x)) / 2, (min(y) + max(y)) / 2], (max(x) - min(x)) * (max(y) - min(y)) * 1.2e10

def build(name, box):
    tmp = tempfile.mkdtemp(); files = {}
    def put(layer, geom, props, lo, hi=16):
        f = files.get(layer) or files.setdefault(layer, open(os.path.join(tmp, layer + '.json'), 'w', encoding='utf-8'))
        f.write(json.dumps({'type': 'Feature', 'tippecanoe': {'minzoom': lo, 'maxzoom': hi}, 'properties': {k: v for k, v in props.items() if v not in (None, False, '')}, 'geometry': geom}, ensure_ascii=False, separators=(',', ':')) + '\n')
    def rows(theme, kind, cols):
        t = fetch_table(theme, kind, box, cols)
        if t is not None:
            for b in t.drop_columns(['bbox']).to_batches(max_chunksize=4000):
                for x in b.to_pylist():
                    if osm(x): yield x
    label = lambda x: (x.get('names') or {}).get('primary')
    def spot(g, x, kind):
        n = label(x)
        if n and 'Polygon' in g['type']: at, size = middle(g); put('spots', {'type': 'Point', 'coordinates': at}, {'name': n, 'kind': kind, 'size': round(size)}, 12 if size > 150000 else 14 if size > 15000 else 15)
    for theme, kind in (('base', 'land_use'), ('base', 'land')):
        for x in rows(theme, kind, ['subtype', 'class', 'names', 'sources', 'geometry']):
            k = LAND.get(x['class']) or LAND.get(x['subtype']); g = geometry(x['geometry'])
            if k and 'Polygon' in g['type']:
                put('land', g, {'kind': k}, 9 if k in ('park', 'green', 'wood', 'airport') else 12)
                if k in ('park', 'campus', 'hospital', 'airport', 'shops'): spot(g, x, k)
    for x in rows('base', 'water', ['subtype', 'class', 'names', 'sources', 'geometry']):
        g = geometry(x['geometry'])
        if 'Polygon' in g['type']: put('water', g, {'kind': x['subtype']}, 14 if x['class'] == 'swimming_pool' else 8)
        elif 'Line' in g['type']: put('streams', g, {'kind': x['subtype'], 'name': label(x)}, 9 if x['subtype'] == 'river' else 13)
    for x in rows('transportation', 'segment', ['subtype', 'class', 'subclass', 'names', 'sources', 'road_flags', 'level_rules', 'access_restrictions', 'geometry']):
        g = geometry(x['geometry'])
        if x['subtype'] == 'rail': put('rail', g, {}, 11); continue
        if x['subtype'] != 'road': continue
        c = x['class']; path = c in PATHS; rank = 0 if path else RANK.get(c)
        if rank is None: continue
        flags = {v for r in x['road_flags'] or [] if not r.get('between') for v in r['values']}; part = next((r for r in x['road_flags'] or [] if 'is_bridge' in r['values']), None)
        # Roads still being built are drawn as dashes, not as open roads.
        wip = sum(((r.get('between') or [0, 1])[1] - (r.get('between') or [0, 1])[0]) for r in x['road_flags'] or [] if 'is_under_construction' in r['values']) > 0.5
        link = 'is_link' in flags; lo = {7: 7, 6: 8, 5: 9, 4: 10, 3: 11, 2: 12, 1: 14, 0: 14}[rank] + (2 if link else 0)
        one = any(r['access_type'] == 'denied' and (r.get('when') or {}).get('heading') == 'backward' and not (r.get('when') or {}).get('vehicle') and covers(r, 0, 1) for r in x['access_restrictions'] or [])
        put('paths' if path else 'roads', g, {'rank': rank, 'wip': wip, 'link': link, 'name': label(x), 'oneway': one, 'bridge': bool(part and not part.get('between')), 'tunnel': 'is_tunnel' in flags, 'sort': rank + (10 if part else 0)}, min(lo, 15))
    for x in rows('buildings', 'building', ['sources', 'geometry']): put('buildings', geometry(x['geometry']), {}, 14)
    for x in rows('divisions', 'division', ['subtype', 'names', 'sources', 'geometry']):
        if label(x): put('places', geometry(x['geometry']), {'name': label(x), 'kind': x['subtype']}, {'region': 7, 'locality': 8, 'macrohood': 11, 'neighborhood': 13}.get(x['subtype'], 14))
    for x in rows('base', 'infrastructure', ['subtype', 'class', 'names', 'sources', 'geometry']):
        if x['class'] in ('railway_station', 'subway_station', 'light_rail_station', 'station', 'bus_station') and label(x):
            g = geometry(x['geometry'])
            put('spots', g if g['type'] == 'Point' else {'type': 'Point', 'coordinates': middle(g)[0]} if 'Polygon' in g['type'] else {'type': 'Point', 'coordinates': g['coordinates'][0]}, {'name': label(x), 'kind': 'station', 'size': 1e6}, 12)
    for f in files.values(): f.close()
    os.makedirs(OUT, exist_ok=True); out = os.path.join(OUT, name + '.pmtiles')
    tool = shutil.which('tippecanoe') or os.path.join(os.path.dirname(sys.executable), 'tippecanoe')
    s, w, n, e = box
    subprocess.run([tool, '-q', '-f', '-o', out, '-Z8', '-z15', f'--clip-bounding-box={w},{s},{e},{n}', '--no-tile-size-limit', '--no-feature-limit', '--drop-smallest-as-needed', '--simplification=4', '--no-tiny-polygon-reduction-at-maximum-zoom', '--order-by=sort', '-t', tmp]
                   + [a for l in files for a in ('-L', f'{l}:{os.path.join(tmp, l)}.json')], check=True)
    shutil.rmtree(tmp); print(name, f'{os.path.getsize(out) / 1e6:.1f} MB', flush=True)

if __name__ == '__main__':
    for k, b in MAPS.items():
        if len(sys.argv) < 2 or k in sys.argv[1:]: build(k, b)
