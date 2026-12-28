"""Real train lines from OpenStreetMap, with where they are raised or underground, for the 3D view.
Usage: python scripts/build_rails.py <overpass.json>
The file is an Overpass answer:
[out:json];way["railway"~"^(light_rail|subway|rail)$"][!"service"](14.20,120.93,14.80,121.15);out tags geom;"""
import json, os, sys

d = json.load(open(sys.argv[1], encoding='utf-8')); parts = []
for e in d['elements']:
    t = e['tags']; layer = int(t.get('layer', '0')) if t.get('layer', '0').lstrip('-').isdigit() else 0
    level = -1 if t.get('tunnel') or layer < 0 else max(1, layer) if t.get('bridge') else 0
    parts.append((t.get('name', ''), level, [(round(p['lon'] * 1e5), round(p['lat'] * 1e5)) for p in e['geometry']]))
# Sections of one track that follow each other become one line, so a train can run along all of it.
lines = []
while parts:
    name, level, pts = parts.pop(); line = [(p, level) for p in pts]; grew = True
    while grew:
        grew = False
        for i, (n, l, q) in enumerate(parts):
            if n != name: continue
            if q[0] == line[-1][0]: line += [(p, l) for p in q[1:]]
            elif q[-1] == line[0][0]: line = [(p, l) for p in q[:-1]] + line
            else: continue
            parts.pop(i); grew = True; break
    lines.append((name, line))
lines.sort(key=lambda x: (x[0], -len(x[1])))
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'data', 'rails.json')
json.dump({'source': 'OpenStreetMap contributors (ODbL)', 'time': d['osm3s']['timestamp_osm_base'], 'lines': [{'name': n, 'at': [[*p, l] for p, l in line]} for n, line in lines]}, open(out, 'w'), separators=(',', ':'), ensure_ascii=False)
for n, line in lines: print(n, len(line), sorted({l for _, l in line}))
print(os.path.getsize(out))
