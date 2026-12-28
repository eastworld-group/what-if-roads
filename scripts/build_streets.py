"""Builds public/streets/: every street of Metro Manila in small map squares, so the page can put together a full map around any spot.
Same sources and rules as build_map.py. Points are numbered once for the whole city, so squares join exactly.
index.json: names, kinds of road, big water shapes. <column>-<row>.json: one square. find.json: every named street, for the search box."""
import json, math, os, sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from build_map import FULL, HERE, RELEASE, coords, fetch, osm, people, roads, thin, zones

BOX = [14.345, 120.905, 14.785, 121.14]; CELL = 0.02; OUT = os.path.join(HERE, '..', 'public', 'streets'); LEAVE = {'no': 1, 'private': 2, 'yes': 3}
col = lambda x: int((x - BOX[1]) / CELL + 1e-9); row = lambda y: int((y - BOX[0]) / CELL + 1e-9)

def squares(pts):
    """Every square a line or shape touches, judged by its outer box."""
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return [(i, j) for i in range(max(0, col(min(xs))), min(col(BOX[3]), col(max(xs))) + 1) for j in range(max(0, row(min(ys))), min(row(BOX[2]), row(max(ys))) + 1)]

def inside(rings, x, y):
    odd = False
    for r in rings:
        for (a, b), (c, d) in zip(r, r[1:] + r[:1]):
            if (b > y) != (d > y) and x < (c - a) * (y - b) / (d - b) + a: odd = not odd
    return odd

def main():
    sys.setrecursionlimit(20000); os.makedirs(OUT, exist_ok=True)
    with ThreadPoolExecutor(5) as ex:
        seg = ex.submit(fetch, 'transportation', 'segment', BOX, ['id', 'geometry', 'subtype', 'class', 'subclass', 'names', 'sources', 'connectors', 'road_flags', 'level_rules', 'speed_limits', 'access_restrictions', 'prohibited_transitions'])
        inf = ex.submit(fetch, 'base', 'infrastructure', BOX, ['id', 'geometry', 'class']); wat = ex.submit(fetch, 'base', 'water', BOX, ['id', 'geometry', 'subtype', 'sources'])
        ppl = ex.submit(people, BOX, 0.0025); biz = ex.submit(fetch, 'places', 'place', BOX, ['id'])
    nodes, rs, bans = roads(seg.result(), FULL); print(len(rs), 'roads', len(nodes), 'points', flush=True)
    where = {}
    for i in {n for r in rs for n in r['nodes']}: where.setdefault((round(nodes[i][0], 5), round(nodes[i][1], 5)), i)
    signals = set()
    for t in inf.result():
        if t['class'] != 'traffic_signals': continue
        x, y = coords(t['geometry'])[0]; hit = next((where[k] for dx in (0, 1e-5, -1e-5) for dy in (0, 1e-5, -1e-5) if (k := (round(x + dx, 5), round(y + dy, 5))) in where), None)
        if hit is not None: signals.add(hit)
    thin(nodes, rs, signals, 0.8)
    names, kinds, cells, order = {}, {}, defaultdict(lambda: {'r': [], 's': [], 'b': [], 'z': [], 'w': [], 'v': []}), {}
    number = lambda table, v: table.setdefault(v, len(table)); by_way = {}
    for r in rs:
        pts = [nodes[n] for n in r['nodes']]; ids = [number(order, n) for n in r['nodes']]; steps = [ids[0]] + [b - a for a, b in zip(ids, ids[1:])]
        row_ = [r['id'], number(names, r['name']) if r['name'] else -1, number(kinds, r['class']), r['oneway'], r['speed'] or 0, (1 if r['bridge'] else 0) + (2 if r['tunnel'] else 0), r['layer'] or 0, LEAVE.get(r['access'], 0), LEAVE.get(r['foot'], 0), steps]
        by_way[r['id']] = squares(pts)
        for c in by_way[r['id']]: cells[c]['r'].append(row_)
    for n in signals:
        if n in order:
            for c in squares([nodes[n]]): cells[c]['s'].append(order[n])
    for b in bans:
        if b['from'] in by_way and b['to'] in by_way and b['via'] in order:
            for c in squares([nodes[b['via']]]): cells[c]['b'].append([b['from'], order[b['via']], b['to']])
    for z in zones(BOX, 0.0025, ppl.result(), biz.result()):
        for c in squares([z[:2]]): cells[c]['z'].append(z)
    big = []; small = lambda q: [[round(a, 5), round(b, 5)] for a, b in q]
    for k, x in enumerate(wat.result()):
        if not osm(x) or x['subtype'] == 'ocean': continue
        q = small(coords(x['geometry']));
        if len(q) < 2: continue
        closed = len(q) > 3 and q[0] == q[-1]; on = squares(q)
        if closed and len(on) > 6: big.append(q); continue
        if closed or x['subtype'] in ('river', 'canal'):
            for c in on: cells[c]['w' if closed else 'v'].append([k, q])
    place = {v: nodes[k] for k, v in order.items()}
    for old in os.listdir(OUT): os.remove(os.path.join(OUT, old))
    total = 0
    for (i, j), d in cells.items():
        used = set(d['s'])
        for r in d['r']:
            n = 0
            for s in r[9]: n += s; used.add(n)
        ids = sorted(used); flat, last, x, y = [], 0, 0, 0
        for n in ids: a, b = round(place[n][0] * 1e6), round(place[n][1] * 1e6); flat += [n - last, a - x, b - y]; last, x, y = n, a, b
        text = json.dumps({'n': flat, **d}, separators=(',', ':')); total += len(text); open(os.path.join(OUT, f'{i}-{j}.json'), 'w').write(text)
    write = lambda name, v: open(os.path.join(OUT, name), 'w', encoding='utf-8').write(json.dumps(v, ensure_ascii=False, separators=(',', ':')))
    write('index.json', {'box': BOX, 'cell': CELL, 'release': RELEASE, 'license': 'ODbL 1.0, © OpenStreetMap contributors', 'names': list(names), 'kinds': list(kinds), 'have': sorted(f'{i}-{j}' for i, j in cells), 'water': big})
    # Every named street once for each city it runs through, at the middle of its longest part.
    towns = json.load(open(os.path.join(HERE, '..', 'src', 'places.json'), encoding='utf-8')); towns = [t for t in towns if t['name'] not in ('BGC', 'Santa Rosa')]; found = defaultdict(list); memo = {}
    def town(x, y):
        k = (round(x, 3), round(y, 3))
        if k not in memo: memo[k] = next((n for n, t in enumerate(towns) if inside(t['rings'], x, y)), -1)
        return memo[k]
    for r in rs:
        if not r['name'] or r['class'] in ('footway', 'steps', 'path', 'cycleway'): continue
        p = [nodes[n] for n in r['nodes']]; m = p[len(p) // 2]; found[(r['name'], town(*m))].append((sum(math.hypot((a[0] - b[0]) * 107800, (a[1] - b[1]) * 110600) for a, b in zip(p, p[1:])), m))
    write('find.json', {'towns': [t['name'] for t in towns], 'streets': [[n, t, round(max(l)[1][0], 4), round(max(l)[1][1], 4), round(sum(x[0] for x in l))] for (n, t), l in sorted(found.items()) if t >= 0]})
    sizes = {f: os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)}; print(len(cells), 'squares', round(total / 1e6, 1), 'MB, largest', max(sizes.items(), key=lambda s: s[1]), 'index', sizes['index.json'], 'find', sizes['find.json'], 'names', len(names), 'searchable', len(found), flush=True)
main()
