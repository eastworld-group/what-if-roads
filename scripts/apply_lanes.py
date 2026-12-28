"""Puts real lane counts from OpenStreetMap into the finished road files, without changing any road, so saved ideas and share links keep working.
Usage: python scripts/apply_lanes.py <overpass.json> [more.json ...]
Each file is an Overpass answer: way[highway][~"^lanes"~"."](south,west,north,east); out tags geom;
A road is matched by its own points: two neighbouring points of ours must lie on the same OpenStreetMap way, in the same place."""
import glob, json, math, os, re, sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__)); PUBLIC = os.path.join(HERE, '..', 'public')
count = lambda v: int(m[1]) if (m := re.match(r'\s*(\d+)', v or '')) and 0 < int(m[1]) <= 16 else None

def total(t):
    """Lanes in both directions together."""
    f, b, both = (count(t.get('lanes:' + k)) for k in ('forward', 'backward', 'both_ways'))
    return count(t.get('lanes')) or (f + b + (both or 0) if f and b else None)

def reader(files):
    lanes, at = {}, defaultdict(set)
    for f in files:
        for w in json.load(open(f, encoding='utf-8'))['elements']:
            n = total(w['tags'])
            if not n or w['id'] in lanes: continue
            lanes[w['id']] = n
            for p in w['geometry']: at[(round(p['lon'] * 1e5), round(p['lat'] * 1e5))].add(w['id'])
    def ways(p):
        x, y = round(p[0] * 1e5), round(p[1] * 1e5); return {w for i in (-1, 0, 1) for j in (-1, 0, 1) for w in at.get((x + i, y + j), ())}
    def find(points):
        """The lane count of most of the road's length, or None when less than half of it is mapped."""
        long, sums = 0, Counter(); near = [ways(p) for p in points]
        for a, b, p, q in zip(points, points[1:], near, near[1:]):
            d = math.hypot((a[0] - b[0]) * 107800, (a[1] - b[1]) * 110600); long += d; same = p & q
            if same: sums[lanes[min(same)]] += d
        return sums.most_common(1)[0][0] if long and sum(sums.values()) >= long / 2 else None
    print(len(lanes), 'mapped ways with lane counts'); return find

def main(files):
    find = reader(files); save = lambda path, d: open(path, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
    for a in json.load(open(os.path.join(HERE, 'areas.json'))):
        path = os.path.join(PUBLIC, 'data', a['id'] + '.json'); d = json.load(open(path, encoding='utf-8')); got = Counter(); all_ = Counter()
        for r in d['roads']:
            r['lanes'] = find([d['nodes'][n] for n in r['nodes']]); all_[r['class']] += 1; got[r['class']] += r['lanes'] is not None
        save(path, d); print(a['id'], ' '.join(f'{k} {got[k]}/{all_[k]}' for k in ('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential')))
    hit = every = 0; parts, at = {}, {}
    for f in glob.glob(os.path.join(PUBLIC, 'streets', '*-*.json')):
        d = parts[f] = json.load(open(f, encoding='utf-8')); k = x = y = 0; n = d['n']
        for i in range(0, len(n), 3): k += n[i]; x += n[i + 1]; y += n[i + 2]; at[k] = (x / 1e6, y / 1e6)
    for f, d in parts.items():
        for r in d['r']:
            k, pts = 0, []
            for s in r[9]: k += s; pts.append(at.get(k))
            v = find([p for p in pts if p]); del r[10:]; every += 1
            if v: r.append(v); hit += 1
        save(f, d)
    print('streets', hit, 'of', every)

if __name__ == '__main__': main(sys.argv[1:])
