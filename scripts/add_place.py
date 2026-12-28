"""Adds city outlines that build_places.py could not find, from Overture Maps instead. Only outlines that come purely from OpenStreetMap (ODbL) are used."""
import json, os, struct
from build_places import PLACES, size, thin
from fetch_overture import fetch_table
WANT = {'San Juan': ('r2284210', [14.58, 121.01, 14.62, 121.05])} # name shown: OpenStreetMap relation, box to look in

def outer(w):
    """Outer rings of a WKB polygon or multipolygon."""
    out = []
    def poly(o):
        e = '<' if w[o] else '>'; n, = struct.unpack_from(e + 'I', w, o + 5); o += 9
        for i in range(n):
            k, = struct.unpack_from(e + 'I', w, o); v = struct.unpack_from(f'{e}{2 * k}d', w, o + 4); o += 4 + 16 * k
            if i == 0: out.append(list(zip(v[::2], v[1::2])))
        return o
    e = '<' if w[0] else '>'; kind, = struct.unpack_from(e + 'I', w, 1)
    if kind % 1000 == 3: poly(0)
    else:
        n, = struct.unpack_from(e + 'I', w, 5); o = 9
        for _ in range(n): o = poly(o)
    return out

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'places.json'); have = {p['name']: p for p in json.load(open(path, encoding='utf-8'))}
for name, (rel, box) in WANT.items():
    rows = [r for r in fetch_table('divisions', 'division_area', box, ['names', 'sources', 'geometry', 'is_land']).to_pylist() if r['is_land'] and all(s['dataset'] == 'OpenStreetMap' for s in r['sources']) and any(s['record_id'].split('@')[0] == rel for s in r['sources'])]
    if not rows: print('missing', name); continue
    shape = outer(rows[0]['geometry']); top = max(map(size, shape))
    have[name] = {'name': name, 'also': next(p[1] for p in PLACES if p[0] == name), 'rings': [[[round(x, 4), round(y, 4)] for x, y in thin(r, 0.0002)] for r in shape if size(r) > top / 200]}; print(name, round(top * 11900, 1), 'km2')
order = [p[0] for p in PLACES]; open(path, 'w', encoding='utf-8').write(json.dumps(sorted(have.values(), key=lambda p: order.index(p['name'])), ensure_ascii=False, separators=(',', ':')))
