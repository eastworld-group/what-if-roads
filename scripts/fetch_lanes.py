"""Asks OpenStreetMap for tagged lane counts (the one thing Overture leaves out) and saves scripts/lanes.json as {way id: lanes}."""
import json, os, re, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
lanes = {}
for area in json.load(open(os.path.join(HERE, 'areas.json'))):
    q = f"[out:json][timeout:120];way[highway][lanes]({','.join(map(str, area['bbox']))});out tags;"
    for i in range(6):
        try:
            req = urllib.request.Request(SERVERS[i % 2], urllib.parse.urlencode({'data': q}).encode(), {'User-Agent': 'what-if-roads-map-builder/1.0'})
            d = json.load(urllib.request.urlopen(req, timeout=150))
            if 'error' in d.get('remark', ''): raise RuntimeError(d['remark'])
            break
        except Exception as e:
            print(f"{area['id']}: try {i + 1} failed: {e}", flush=True); time.sleep(10 * (i + 1))
    else: raise SystemExit(f"{area['id']}: OpenStreetMap did not answer")
    for w in d['elements']:
        m = re.match(r'\s*(\d+)', w['tags']['lanes'])
        if m and 0 < int(m[1]) <= 16: lanes[w['id']] = int(m[1])
    print(area['id'], len(d['elements']), 'roads with lane counts', flush=True)
json.dump(dict(sorted(lanes.items())), open(os.path.join(HERE, 'lanes.json'), 'w'), separators=(',', ':'))
