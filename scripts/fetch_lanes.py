"""Reads the OpenStreetMap extract for the Philippines (Geofabrik) for the things Overture leaves out:
scripts/lanes.json   {way id: total lanes}
scripts/routes.json  mapped bus and jeepney routes as lists of way ids
Usage: python scripts/fetch_lanes.py [file.osm.pbf]   Downloads the extract when no file is given."""
import json, os, re, sys, tempfile, urllib.request
import osmium

HERE = os.path.dirname(os.path.abspath(__file__)); URL = 'https://download.geofabrik.de/asia/philippines-latest.osm.pbf'
ROUTES = {'bus', 'share_taxi', 'minibus', 'jeepney', 'trolleybus'}

def main(path):
    lanes, routes = {}, []
    count = lambda v: int(m[1]) if (m := re.match(r'\s*(\d+)', v or '')) and 0 < int(m[1]) <= 16 else None
    for o in osmium.FileProcessor(path, osmium.osm.WAY | osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter('lanes', 'lanes:forward', 'route')):
        t = o.tags
        if o.is_way() and 'highway' in t:
            f, b = count(t.get('lanes:forward')), count(t.get('lanes:backward')); n = count(t.get('lanes')) or (f + b if f and b else None)
            if n: lanes[o.id] = n
        elif o.is_relation() and t.get('type') == 'route' and t.get('route') in ROUTES:
            ways = [m.ref for m in o.members if m.type == 'w' and not m.role.startswith(('platform', 'stop'))]
            if ways: routes.append({'id': o.id, 'kind': t.get('route'), 'ref': t.get('ref'), 'name': t.get('name'), 'ways': ways})
    json.dump(dict(sorted(lanes.items())), open(os.path.join(HERE, 'lanes.json'), 'w'), separators=(',', ':'))
    json.dump(routes, open(os.path.join(HERE, 'routes.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(len(lanes), 'roads with lane counts,', len(routes), 'bus and jeepney routes')

if __name__ == '__main__':
    if len(sys.argv) > 1: main(sys.argv[1])
    else:
        with tempfile.TemporaryDirectory() as d: p = os.path.join(d, 'ph.osm.pbf'); urllib.request.urlretrieve(URL, p); main(p)
