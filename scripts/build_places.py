"""Saves the outlines of cities, so "everything in Makati" means the real city. Source: OpenStreetMap boundaries (ODbL), read from the Overpass API."""
import json, math, os, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
# Name shown, other names people type, OpenStreetMap name.
PLACES = [('Makati', ['makati city'], 'Makati'), ('Manila', ['city of manila', 'maynila'], 'Manila'), ('Quezon City', ['qc', 'q.c.'], 'Quezon City'), ('Taguig', ['taguig city'], 'Taguig'),
          ('Pasig', ['pasig city'], 'Pasig'), ('Pasay', ['pasay city'], 'Pasay'), ('Mandaluyong', ['mandaluyong city'], 'Mandaluyong'), ('San Juan', ['san juan city'], 'San Juan'), ('Parañaque', ['paranaque city'], 'Parañaque'),
          ('Las Piñas', ['las pinas city'], 'Las Piñas'), ('Muntinlupa', ['alabang', 'muntinlupa city'], 'Muntinlupa'), ('Marikina', ['marikina city'], 'Marikina'), ('Caloocan', ['caloocan city'], 'Caloocan'), ('Malabon', [], 'Malabon'),
          ('Navotas', [], 'Navotas'), ('Valenzuela', [], 'Valenzuela'), ('Pateros', [], 'Pateros'), ('Santa Rosa', ['sta. rosa', 'sta rosa'], 'Santa Rosa'), ('BGC', ['bonifacio global city', 'the fort', 'fort bonifacio'], 'Fort Bonifacio')]
names = '|'.join(sorted({p[2] for p in PLACES}))
query = f'[out:json][timeout:60];relation["boundary"="administrative"]["name"~"^({names})( City)?$"]["admin_level"~"^(6|10)$"](14.15,120.88,14.80,121.17);out geom;'

def ask():
    for host in ('overpass-api.de', 'overpass.kumi.systems'):
        try:
            r = urllib.request.Request(f'https://{host}/api/interpreter', urllib.parse.urlencode({'data': query}).encode(), {'User-Agent': 'map-build-script/1.0'})
            return json.load(urllib.request.urlopen(r, timeout=70))['elements']
        except Exception as e: print(host, e)
    raise SystemExit('No boundary server answered.')

def rings(rel):
    """Joins the boundary pieces of a relation into closed outer rings."""
    ways = [[(p['lon'], p['lat']) for p in m['geometry']] for m in rel['members'] if m['type'] == 'way' and m['role'] in ('outer', '') and m.get('geometry')]; out = []
    while ways:
        ring = ways.pop()
        while ring[0] != ring[-1]:
            k = next((i for i, w in enumerate(ways) if ring[-1] in (w[0], w[-1])), None)
            if k is None: break
            w = ways.pop(k); ring += w[1:] if w[0] == ring[-1] else w[::-1][1:]
        if ring[0] == ring[-1] and len(ring) > 3: out.append(ring)
    return out

def thin(p, tol):
    if len(p) < 3: return p
    (x0, y0), (x1, y1) = p[0], p[-1]; d = math.hypot(x1 - x0, y1 - y0); far, at = 0, 0
    for i, (x, y) in enumerate(p[1:-1], 1):
        e = abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / d if d else math.hypot(x - x0, y - y0)
        if e > far: far, at = e, i
    return thin(p[:at + 1], tol)[:-1] + thin(p[at:], tol) if far > tol else [p[0], p[-1]]

def size(r): return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:]))) / 2

if __name__ == '__main__':
    found, out = ask(), []
    for show, also, name in PLACES:
        hits = [(sum(map(size, g)), e, g) for e in found if e['tags']['name'].removesuffix(' City') == name.removesuffix(' City') for g in [rings(e)] if g and (e['tags'].get('admin_level') == '6' or show == 'BGC')]
        if show == 'San Juan': hits = [h for h in hits if 121.01 < h[2][0][0][0] < 121.07 and 14.58 < h[2][0][0][1] < 14.63]
        if not hits: print('missing', show); continue
        area, rel, shape = max(hits, key=lambda h: h[0]); top = max(map(size, shape))
        keep = [[[round(x, 4), round(y, 4)] for x, y in thin(r[:-1] + [r[0]], 0.0002)] for r in shape if size(r) > top / 200]
        out.append({'name': show, 'also': also, 'rings': keep}); print(show, rel['id'], 'level', rel['tags'].get('admin_level'), round(area * 11900, 1), 'km2', sum(map(len, keep)), 'points')
    path = os.path.join(HERE, '..', 'src', 'places.json'); open(path, 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False, separators=(',', ':'))); print(os.path.getsize(path), 'bytes')
