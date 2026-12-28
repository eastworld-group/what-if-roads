"""Real bus stops, jeepney stops and train stations from OpenStreetMap, as a small list for the 3D view.
Usage: python scripts/build_stops.py <overpass.json>
The file is an Overpass answer for Metro Manila and Santa Rosa:
[out:json];(node["highway"="bus_stop"](14.13,120.88,14.83,121.18);node["railway"="station"](14.13,120.88,14.83,121.18););out;"""
import json, os, sys

rows, seen = [], set()
d = json.load(open(sys.argv[1], encoding='utf-8'))
for e in d['elements']:
    t = e['tags']; station = t.get('railway') == 'station'
    if not station and t.get('highway') != 'bus_stop': continue
    # 0 a stop with no shelter mapped, 1 a shelter for buses, 2 a shelter for jeepneys, 3 a train station
    kind = 3 if station else 0 if t.get('shelter') != 'yes' else 2 if 'yes' in (t.get('share_taxi'), t.get('jeepney')) else 1
    row = (round(e['lon'] * 1e5), round(e['lat'] * 1e5), kind)
    if row[:2] in seen: continue
    seen.add(row[:2]); rows.append(row)
rows.sort()
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'data', 'stops.json')
json.dump({'source': 'OpenStreetMap contributors (ODbL)', 'time': d['osm3s']['timestamp_osm_base'], 'stops': rows}, open(out, 'w'), separators=(',', ':'))
print(len(rows), [sum(r[2] == k for r in rows) for k in range(4)])
