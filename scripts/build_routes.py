"""Jeepney and bus routes from OpenStreetMap, listed by the road sections they use.
Usage: python scripts/build_routes.py <overpass.json>
The file is an Overpass answer (ask in small pieces and join them): relation["type"="route"]["route"~"^(bus|share_taxi)$"](14.13,120.88,14.83,121.18);out body;
Our road numbers are the OpenStreetMap way number followed by three digits, so a route's own list of ways is enough to find its roads."""
import glob, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.path.join(HERE, '..', 'public')
d = json.load(open(sys.argv[1], encoding='utf-8')); ours = set()
for f in glob.glob(DATA + '/data/*.json'):
    m = json.load(open(f, encoding='utf-8'))
    if isinstance(m, dict) and 'roads' in m: ours |= {r['id'] // 1000 for r in m['roads']}
for f in glob.glob(DATA + '/streets/**/*.json', recursive=True):
    m = json.load(open(f, encoding='utf-8'))
    if isinstance(m, dict) and 'r' in m: ours |= {r[0] // 1000 for r in m['r']}
own = {int(k): v for k, v in json.load(open(os.path.join(HERE, 'ways.json'))).items()} # roads whose number is not their own, see apply_osm.py
ours |= set(own.values()); routes, ways = [], {}
for e in sorted(d['elements'], key=lambda x: x['id']):
    t = e['tags']; jeep = t['route'] == 'share_taxi' or t.get('bus') == 'share_taxi' or 'PUJ' in t.get('network', '')
    on = {m['ref'] for m in e['members'] if m['type'] == 'way' and not m.get('role', '').startswith('platform')} & ours
    if len(on) < 3: continue
    name = t.get('name') or f"{t.get('from', '')}–{t.get('to', '')}"
    for w in on: ways.setdefault(w, []).append(len(routes))
    routes.append([name[:70], 0 if jeep else 1])
used = {f'o{k}': ways[v] for k, v in own.items() if v in ways}
json.dump({'source': 'OpenStreetMap contributors (ODbL)', 'time': d['osm3s']['timestamp_osm_base'], 'routes': routes, 'ways': {str(k): v for k, v in sorted(ways.items())} | used}, open(DATA + '/data/routes.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(ours), 'ways of ours;', len(routes), 'routes,', sum(r[1] == 0 for r in routes), 'jeepney;', len(ways), 'ways used;', os.path.getsize(DATA + '/data/routes.json'))
