"""Builds public/data/heights.json: the height of every building whose height or floor count is mapped in OpenStreetMap (through Overture Maps, ODbL).
Each entry is [longitude, latitude, metres], the first two times 100,000. Buildings without a mapped height are left out, so the site can tell real heights from guessed ones."""
import json, os, struct
from fetch_overture import fetch_table
BOXES = [[14.345, 120.905, 14.785, 121.14], [14.195, 121.005, 14.28, 121.115]]; FLOOR = 3.3
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'data', 'heights.json')

def mapped(sources, what):
    """True when OpenStreetMap itself gives this value, not a computer estimate added later."""
    own = [s for s in sources if (s.get('property') or '').strip('/').split('/')[-1] == what]
    return all(s['dataset'] == 'OpenStreetMap' for s in own) and any(s['dataset'] == 'OpenStreetMap' for s in sources)

out = {}
for box in BOXES:
    t = fetch_table('buildings', 'building', box, ['sources', 'height', 'num_floors'])
    for r in t.select(['sources', 'height', 'num_floors', 'bbox']).to_pylist():
        h = r['height'] if r['height'] and mapped(r['sources'], 'height') else r['num_floors'] * FLOOR if r['num_floors'] and mapped(r['sources'], 'num_floors') else None
        if h and 2 < h < 400: b = r['bbox']; out[(round((b['xmin'] + b['xmax']) * 5e4), round((b['ymin'] + b['ymax']) * 5e4))] = round(h)
rows = [[x, y, h] for (x, y), h in sorted(out.items())]
with open(OUT, 'w') as f: json.dump(rows, f, separators=(',', ':'))
print(len(rows), 'buildings with a mapped height, tallest', max(r[2] for r in rows))
