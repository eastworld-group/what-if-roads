"""Checks our main roads against the newest OpenStreetMap: finds each road's real way number, and corrects direction, lanes, speed limits and turn bans. No road's shape or number changes, so saved ideas and share links keep working.
Usage: python scripts/apply_osm.py [--write] <tags.json> <shapes.json> [more shapes ...]
tags.json: way[highway~main classes](box);out tags; and relation[type=restriction](box);out body;   shapes: way[highway][~"^lanes"~"."](box);out tags geom;
Some roads carry the number of a highway route (a relation) instead of their own, because that came first in Overture's source list. They are matched by where they lie."""
import glob, json, math, os, re, sys
from collections import Counter, defaultdict
HERE = os.path.dirname(os.path.abspath(__file__)); PUBLIC = os.path.join(HERE, '..', 'public'); MAIN = re.compile('motorway|trunk|primary|secondary|tertiary')
write = '--write' in sys.argv; files = [a for a in sys.argv[1:] if a != '--write']
raw = json.load(open(files[0], encoding='utf-8')); tags = {e['id']: e['tags'] for e in raw['elements'] if e['type'] == 'way'}; bans = [e for e in raw['elements'] if e['type'] == 'relation']
key = lambda p: (round(p[0] * 1e5), round(p[1] * 1e5)); shape, at = {}, defaultdict(set)
for f in files[1:]:
    for w in json.load(open(f, encoding='utf-8'))['elements']:
        if w['type'] != 'way' or 'geometry' not in w or w['id'] in shape: continue
        shape[w['id']] = {key((p['lon'], p['lat'])): i for i, p in reversed(list(enumerate(w['geometry'])))}
        for p in w['geometry']: at[key((p['lon'], p['lat']))].add(w['id'])
num = lambda v, most: int(m[1]) if (m := re.match(r'\s*(\d+)', v or '')) and 0 < int(m[1]) <= most else None
def lanes(t):
    f, b, both = (num(t.get('lanes:' + k), 16) for k in ('forward', 'backward', 'both_ways')); return num(t.get('lanes'), 16) or (f + b + (both or 0) if f and b else None)
def place(p, w):
    x, y = key(p); return next((shape[w][(x + i, y + j)] for i in (0, -1, 1) for j in (0, -1, 1) if (x + i, y + j) in shape[w]), None)
def real(pts):
    """The way most of the road lies on, and whether it is drawn in the same direction."""
    long, sums, way = 0, Counter(), Counter(); near = []
    for p in pts: x, y = key(p); near.append({w for i in (-1, 0, 1) for j in (-1, 0, 1) for w in at.get((x + i, y + j), ())})
    for a, b, p, q in zip(pts, pts[1:], near, near[1:]):
        d = math.hypot((a[0] - b[0]) * 107800, (a[1] - b[1]) * 110600); long += d
        for w in p & q:
            i, j = place(a, w), place(b, w)
            if i is not None and j is not None and i != j: sums[w] += d; way[w] += d if j > i else -d
    if not sums: return None, 1
    w, d = sums.most_common(1)[0]; return (w, 1 if way[w] >= 0 else -1) if d >= long / 2 else (None, 1)
own, seen, report, examples = {}, {}, Counter(), defaultdict(list)
def fix(id, name, cls, one, lane, speed, pts):
    """New one-way, lanes and speed for one road."""
    if not MAIN.match(cls): return one, lane, speed
    w = id // 1000; same = 1; got, dir = real(pts)
    if w not in tags:
        report['wrong number'] += 1
        if not got or got not in tags: report['still unknown'] += 1; return one, lane, speed
        own[id] = got; w = got
    if got == w: same = dir
    else: return one, lane, speed # its place could not be checked
    t = tags[w]; ow = {'yes': 1, '1': 1, 'true': 1, '-1': -1, 'no': 0}.get(t.get('oneway'), 1 if t.get('junction') in ('roundabout', 'circular') or t['highway'].startswith('motorway') and not t['highway'].endswith('_link') else 0) * same
    n, s = lanes(t), num(t.get('maxspeed'), 120)
    for k, a, b in (('one-way', one, ow), ('lanes', lane, n or lane), ('speed', speed, s or speed)):
        if a != b: report[k] += 1; examples[k].append((name, a, b))
    return ow, n or lane, s or speed
def add_bans(roads, nodes_of, have):
    """Turn bans that OpenStreetMap has and we do not. Bans for some hours or only some vehicles are left out."""
    by = defaultdict(list); out = []
    for r in roads: by[own.get(r, r // 1000)].append(r)
    for e in bans:
        t = e['tags']; rule = t.get('restriction', '')
        if not re.match('no_(left|right|straight)|only_', rule) or 'motorcar' in t.get('except', ''): continue
        m = defaultdict(list)
        for x in e['members']: m[x['role']].append(x)
        if any(x['type'] != 'node' for x in m['via']) or len(m['from']) != 1 or len(m['to']) != 1: continue
        for a in by.get(m['from'][0]['ref'], ()):
            for b in by.get(m['to'][0]['ref'], ()):
                if a == b: continue
                for v in set((nodes_of[a][0], nodes_of[a][-1])) & set((nodes_of[b][0], nodes_of[b][-1])):
                    if (a, v, b) not in have: have.add((a, v, b)); out.append((a, v, b, 'no_turn' if rule.startswith('no_') else 'only_turn'))
    report['turn bans added'] += len(out); return out
for f in sorted(glob.glob(PUBLIC + '/data/*.json')):
    d = json.load(open(f, encoding='utf-8'))
    if not isinstance(d, dict) or 'roads' not in d: continue
    report.clear(); examples.clear()
    for r in d['roads']: r['oneway'], r['lanes'], r['speed'] = fix(r['id'], r['name'], r['class'], r['oneway'], r['lanes'], r['speed'], [d['nodes'][n] for n in r['nodes']])
    new = add_bans([r['id'] for r in d['roads']], {r['id']: r['nodes'] for r in d['roads']}, {(b['from'], b['via'], b['to']) for b in d['restrictions']})
    d['restrictions'] += [{'from': a, 'via': v, 'to': b, 'rule': k} for a, v, b, k in new]
    print(os.path.basename(f), dict(report), {k: v[:4] for k, v in examples.items()})
    if write: json.dump(d, open(f, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
# The street-by-street squares: points are shared by the whole city, and each road is one row.
report.clear(); examples.clear(); parts, spot, row = {}, {}, {}; kinds = json.load(open(PUBLIC + '/streets/index.json', encoding='utf-8')); names = kinds['names']
for f in glob.glob(PUBLIC + '/streets/*-*.json'):
    d = parts[f] = json.load(open(f, encoding='utf-8')); k = x = y = 0
    for i in range(0, len(d['n']), 3): k += d['n'][i]; x += d['n'][i + 1]; y += d['n'][i + 2]; spot[k] = (x / 1e6, y / 1e6)
done = {}
for f, d in parts.items():
    for r in d['r']:
        if r[0] not in done:
            k, ids = 0, []
            for s in r[9]: k += s; ids.append(k)
            if any(i not in spot for i in ids): done[r[0]] = None; continue
            row[r[0]] = ids; done[r[0]] = fix(r[0], names[r[1]] if r[1] >= 0 else None, kinds['kinds'][r[2]], r[3], r[10] if len(r) > 10 else None, r[4] or None, [spot[i] for i in ids])
        if done[r[0]]: one, n, s = done[r[0]]; r[3] = one; r[4] = s or 0; del r[10:]; r += [n] if n else []
have = {(a, v, b) for d in parts.values() for a, v, b, *_ in d['b']}; new = add_bans(list(row), row, have); home = {}
for f, d in parts.items():
    for r in d['r']: home.setdefault(r[0], f)
for a, v, b, k in new: parts[home[a]]['b'].append([a, v, b] + ([1] if k == 'only_turn' else []))
print('streets', dict(report))
if write:
    for f, d in parts.items(): json.dump(d, open(f, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(own), 'roads get their real number')
if write: json.dump({str(k): v for k, v in sorted(own.items())}, open(os.path.join(HERE, 'ways.json'), 'w'), separators=(',', ':'))
