"""Builds public/data/<area>.json from open data. Usage: python scripts/build_map.py [area ...]
Roads, signals, buildings, water: OpenStreetMap, taken from Overture Maps (ODbL). Anything Overture adds from other sources is dropped.
People: Meta / CIESIN High Resolution Settlement Layer (CC BY 4.0). Businesses: Overture Places, counted per square only. Missing values stay null; nothing is guessed here."""
import json, math, os, struct, sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_overture import RELEASE, fetch

HERE = os.path.dirname(os.path.abspath(__file__))
MAJOR = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary'}
FULL = MAJOR | {'unclassified', 'residential', 'living_street', 'service', 'footway', 'cycleway', 'path', 'pedestrian', 'steps', 'unknown'}
PEOPLE = 'https://dataforgood-fb-data.s3.amazonaws.com/hrsl-cogs/hrsl_general/hrsl_general-latest.vrt'

def coords(wkb):
    end = '<' if wkb[0] else '>'; kind = struct.unpack_from(end + 'I', wkb, 1)[0] % 1000
    def ring(o):
        n = struct.unpack_from(end + 'I', wkb, o)[0]; v = struct.unpack_from(f'{end}{2 * n}d', wkb, o + 4)
        return list(zip(v[::2], v[1::2])), o + 4 + 16 * n
    if kind == 1: return [struct.unpack_from(end + '2d', wkb, 5)]
    if kind == 2: return ring(5)[0]
    if kind == 3: return ring(9)[0]
    return coords(wkb[9:]) if kind == 6 else []
osm = lambda x: bool(x['sources']) and all(s['dataset'] == 'OpenStreetMap' for s in x['sources'])
covers = lambda rule, a, b: not rule.get('between') or (rule['between'][0] <= a + 1e-7 and rule['between'][1] >= b - 1e-7)
metres = lambda a, b: math.hypot((a[0] - b[0]) * 107800, (a[1] - b[1]) * 110600)

def access(rules, a, b):
    """Direction (1, -1, 0) and who is kept out, from Overture's list of rules."""
    fwd = back = True; motor = foot = None
    for r in rules or []:
        if not covers(r, a, b): continue
        w = r.get('when') or {}; mode = w.get('mode'); head = w.get('heading'); deny = r['access_type'] == 'denied'
        if w.get('during') or w.get('vehicle'): continue
        cars = not mode or 'motor_vehicle' in mode or 'car' in mode or 'vehicle' in mode
        if head and cars and deny:
            if head == 'forward': fwd = False
            else: back = False
        elif not head and deny:
            if mode and 'foot' in mode: foot = 'no'
            if cars and motor is None: motor = 'no'
        elif not head and not deny:
            if w.get('using') or w.get('recognized'): motor = 'private' if motor == 'no' else motor
            elif mode and 'foot' in mode: foot = 'yes'
            elif cars: motor = None
    return (1 if fwd and not back else -1 if back and not fwd else 0), ('no' if not fwd and not back else motor), foot

def roads(segments, want):
    nodes, index, out, touch = [], {}, [], defaultdict(list)
    def node(key, p):
        if key not in index: index[key] = len(nodes); nodes.append([round(p[0], 6), round(p[1], 6)])
        return index[key]
    per_way = Counter()
    for s in sorted(segments, key=lambda s: s['id']):
        if s['subtype'] != 'road' or s['class'] not in want or not osm(s) or s.get('subclass') in ('driveway', 'parking_aisle'): continue
        line = coords(s['geometry']); run = [0.0]
        for a, b in zip(line, line[1:]): run.append(run[-1] + metres(a, b))
        if run[-1] < 0.3: continue
        at = [r / run[-1] for r in run]; joins = {round(c['at'], 7): c['connector_id'] for c in s['connectors']}
        cuts = {0.0, 1.0}
        for k in ('road_flags', 'level_rules', 'sources', 'speed_limits', 'access_restrictions'):
            for r in s.get(k) or []: cuts.update(round(x, 7) for x in r.get('between') or [])
        # A rule often changes a few centimetres from a junction. Move it onto the junction.
        near = lambda t: min(joins, key=lambda x: abs(x - t), default=t)
        cuts = sorted({near(t) if joins and abs(near(t) - t) * run[-1] < 0.5 else t for t in cuts})
        def point(t):
            i = next(i for i in range(1, len(at)) if at[i] >= t - 1e-9); f = (t - at[i - 1]) / max(1e-12, at[i] - at[i - 1])
            return tuple(line[i - 1][j] + f * (line[i][j] - line[i - 1][j]) for j in (0, 1))
        def ident(t):
            c = joins.get(t)
            return node(c, point(t)) if c else node((s['id'], round(t * run[-1] * 4)), point(t))
        for a, b in zip(cuts, cuts[1:]):
            stops = sorted({a, b} | {x for x in joins if a < x < b} | {round(x, 7) for x in at if a < x < b})
            ids = []
            for t in stops:
                n = ident(t)
                if not ids or ids[-1] != n: ids.append(n)
            if len(ids) < 2: continue
            on = lambda k: [r for r in s.get(k) or [] if covers(r, a, b)]
            flags = {f for r in on('road_flags') for f in r['values']}
            src = (on('sources') or s['sources'])[0]; way = int(src['record_id'][1:].split('@')[0])
            one, motor, foot = access(s.get('access_restrictions'), a, b)
            speed = next((r['max_speed']['value'] * (1.609 if r['max_speed']['unit'] == 'mph' else 1) for r in on('speed_limits') if r.get('max_speed') and not (r.get('when') or {}).get('vehicle')), None)
            cls = {'unknown': 'unclassified'}.get(s['class'], s['class'])
            if 'is_link' in flags and s['class'] in MAJOR: cls += '_link'
            k = per_way[way]; per_way[way] += 1
            if flags & {'is_under_construction', 'is_abandoned'}: continue  # nobody can drive there yet
            r = {'id': way * 1000 + k, 'way': way, 'name': (s['names'] or {}).get('primary'), 'class': cls, 'oneway': one, 'lanes': None,
                 'speed': round(speed) if speed else None, 'bridge': 'is_bridge' in flags, 'tunnel': 'is_tunnel' in flags,
                 'layer': (on('level_rules') or [{'value': 0}])[0]['value'], 'access': motor, 'foot': foot, 'bicycle': None, 'nodes': ids}
            out.append(r)
            for n in (ids[0], ids[-1]): touch[(s['id'], n)].append(r['id'])
            for t, c in joins.items():
                if a < t < b: touch[(s['id'], index[c])].append(r['id'])
    bans = []
    for s in segments:
        for p in s.get('prohibited_transitions') or []:
            q = p['sequence']; w = p.get('when') or {}
            if len(q) != 1 or w.get('during') or w.get('mode') or w.get('using') or q[0]['connector_id'] not in index: continue
            n = index[q[0]['connector_id']]
            for f in touch.get((s['id'], n), []):
                for t in touch.get((q[0]['segment_id'], n), []):
                    if f != t: bans.append({'from': f, 'via': n, 'to': t, 'rule': 'no_turn'})
    return nodes, out, bans

def merge(nodes, rs, bans, signals):
    """Joins pieces of the same road that only meet each other, so the network has fewer steps. Shapes do not change."""
    use = Counter(n for r in rs for n in r['nodes']); fixed = {b['via'] for b in bans} | set(signals)
    same = lambda r: tuple(r[k] for k in ('name', 'class', 'lanes', 'speed', 'bridge', 'tunnel', 'layer', 'access', 'foot'))
    ends = defaultdict(set); live = {r['id']: r for r in rs}
    for r in rs: ends[r['nodes'][0]].add(r['id']); ends[r['nodes'][-1]].add(r['id'])
    for n in list(ends):
        if use[n] != 2 or n in fixed or len(ends[n]) != 2: continue
        a, b = (live[i] for i in sorted(ends[n]))
        if same(a) != same(b): continue
        if a['nodes'][-1] != n: a['nodes'].reverse(); a['oneway'] *= -1
        if b['nodes'][0] != n: b['nodes'].reverse(); b['oneway'] *= -1
        if a['oneway'] != b['oneway'] or a['nodes'][0] == b['nodes'][-1]: continue
        a['nodes'] += b['nodes'][1:]; del live[b['id']]
        e = a['nodes'][-1]; ends[e].discard(b['id']); ends[e].add(a['id'])
    return list(live.values())

def thin(nodes, rs, keep, tol):
    """Drops shape points that move the line by less than `tol` metres. Junctions are never touched."""
    use = Counter(n for r in rs for n in r['nodes'])
    def rdp(ids):
        if len(ids) < 3: return ids
        a, b = nodes[ids[0]], nodes[ids[-1]]; ax, ay = a[0] * 107800, a[1] * 110600; dx, dy = b[0] * 107800 - ax, b[1] * 110600 - ay; n2 = dx * dx + dy * dy
        def off(i):
            x, y = nodes[i][0] * 107800 - ax, nodes[i][1] * 110600 - ay; t = max(0, min(1, (x * dx + y * dy) / n2)) if n2 else 0
            return math.hypot(x - t * dx, y - t * dy)
        k = max(range(1, len(ids) - 1), key=lambda j: off(ids[j]))
        return [ids[0], ids[-1]] if off(ids[k]) < tol else rdp(ids[:k + 1])[:-1] + rdp(ids[k:])
    for r in rs:
        stops = [i for i, n in enumerate(r['nodes']) if i in (0, len(r['nodes']) - 1) or use[n] > 1 or n in keep]
        new = [r['nodes'][0]]
        for a, b in zip(stops, stops[1:]): new += rdp(r['nodes'][a:b + 1])[1:]
        r['nodes'] = new

def flat(ring):
    """Outline as whole steps of 0.00001 degrees from the previous corner, which keeps the file small."""
    out, x, y = [], 0, 0
    for a, b in ring[:-1]: p, q = round(a * 1e5), round(b * 1e5); out += [p - x, q - y]; x, y = p, q
    return out

def people(box, cell):
    import rasterio
    from rasterio.windows import from_bounds
    s, w, n, e = box
    with rasterio.open('/vsicurl/' + PEOPLE) as d:
        win = from_bounds(w, s, e, n, d.transform).round_offsets().round_lengths(); v = d.read(1, window=win, masked=True).filled(0); tr = d.window_transform(win)
    grid = defaultdict(float)
    for y, x in zip(*v.nonzero()):
        q = float(v[y, x])
        if q == q and q > 0: lon, lat = tr * (x + 0.5, y + 0.5); grid[(int((lon - w) / cell), int((lat - s) / cell))] += q
    return grid

def zones(box, cell, grid, shops):
    """[lon, lat, people, businesses] for each square of the map."""
    s, w = box[:2]; count = Counter((int((x['bbox']['xmin'] - w) / cell), int((x['bbox']['ymin'] - s) / cell)) for x in shops if x['bbox']['xmin'] >= w and x['bbox']['ymin'] >= s)
    return [[round(w + (i + 0.5) * cell, 5), round(s + (j + 0.5) * cell, 5), round(grid.get((i, j), 0)), count.get((i, j), 0)] for i, j in sorted(set(grid) | set(count))]

def build(area):
    box = area['bbox']; full = area['detail'] == 'full'; cell = 0.0025 if full else 0.006; print(area['id'], flush=True)
    with ThreadPoolExecutor(6) as ex:
        seg = ex.submit(fetch, 'transportation', 'segment', box); inf = ex.submit(fetch, 'base', 'infrastructure', box, ['id', 'geometry', 'class'])
        wat = ex.submit(fetch, 'base', 'water', box, ['id', 'geometry', 'subtype', 'sources']); ppl = ex.submit(people, box, cell)
        biz = ex.submit(fetch, 'places', 'place', box, ['id'])
        bld = ex.submit(fetch, 'buildings', 'building', box, ['id', 'geometry', 'sources']) if full else None
    nodes, rs, bans = roads(seg.result(), FULL if full else MAJOR)
    where = {}
    for i in {n for r in rs for n in r['nodes']}: where.setdefault((round(nodes[i][0], 5), round(nodes[i][1], 5)), i)
    lights = [coords(x['geometry'])[0] for x in inf.result() if x['class'] == 'traffic_signals']; signals = set()
    for x, y in lights:
        for dx in (0, 1e-5, -1e-5):
            hit = next((where[k] for dy in (0, 1e-5, -1e-5) if (k := (round(x + dx, 5), round(y + dy, 5))) in where), None)
            if hit is not None: signals.add(hit); break
    extra = os.path.join(HERE, 'lanes.json')
    if os.path.exists(extra):
        lanes = json.load(open(extra))
        for r in rs: r['lanes'] = lanes.get(str(r['way']))
    if not full: rs = merge(nodes, rs, bans, signals)
    thin(nodes, rs, signals, 0.6 if full else 3)
    kept = {r['id'] for r in rs}; order = {}; new = []
    for r in rs:
        r.pop('way'); r['ref'] = None
        for i, n in enumerate(r['nodes']):
            if n not in order: order[n] = len(new); new.append(nodes[n])
            r['nodes'][i] = order[n]
    line = lambda x: [[round(a, 5), round(b, 5)] for a, b in coords(x['geometry'])] if struct.unpack_from('<I' if x['geometry'][0] else '>I', x['geometry'], 1)[0] % 1000 == 2 else []
    shape = lambda x: [[round(a, 5), round(b, 5)] for a, b in coords(x['geometry'])]
    data = {'version': 1, 'id': area['id'], 'name': area['name'], 'bbox': box, 'detail': area['detail'], 'source': f'OpenStreetMap via Overture Maps {RELEASE}',
            'attribution': '© OpenStreetMap contributors, Overture Maps Foundation', 'license': 'ODbL 1.0', 'osmTimestamp': RELEASE, 'nodes': new, 'signals': sorted(order[n] for n in signals if n in order),
            'roads': rs, 'restrictions': [{**b, 'via': order[b['via']]} for b in bans if b['from'] in kept and b['to'] in kept and b['via'] in order],
            'rivers': [q for x in wat.result() if osm(x) and x['subtype'] in ('river', 'canal') and len(q := line(x)) > 1],
            'buildings': [flat(q) for x in (bld.result() if bld else []) if osm(x) and len(q := shape(x)) > 3],
            'water': [q for x in wat.result() if osm(x) and x['subtype'] != 'ocean' and len(q := shape(x)) > 3 and q[0] == q[-1]], 'zones': zones(box, cell, ppl.result(), biz.result())}
    path = os.path.join(HERE, '..', 'public', 'data', area['id'] + '.json'); text = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    open(path, 'w', encoding='utf-8').write(text)
    print(f"{area['id']}: {len(rs)} roads, {len(new)} points, {len(data['signals'])}/{len(lights)} signals, {len(data['restrictions'])} turn bans, {len(data['buildings'])} buildings, {len(data['zones'])} zones, {sum(z[2] for z in data['zones']):,} people, {sum(z[3] for z in data['zones']):,} businesses, {len(text) / 1e6:.1f} MB", flush=True)

def index(areas):
    """Metres of each named road on each map, so the page can jump to the map that holds a road."""
    out = {}
    for a in areas:
        path = os.path.join(HERE, '..', 'public', 'data', a['id'] + '.json')
        if not os.path.exists(path): continue
        d = json.load(open(path, encoding='utf-8')); size = Counter(); k = math.cos(math.radians(14.55)) * 111320
        for r in d['roads']:
            if r['name'] and r['class'] not in ('footway', 'path', 'steps', 'cycleway', 'pedestrian') and r['access'] not in ('no', 'private'):
                p = [d['nodes'][n] for n in r['nodes']]; size[r['name']] += sum(math.hypot((q[0] - o[0]) * k, (q[1] - o[1]) * 110574) for o, q in zip(p, p[1:]))
        out[a['id']] = {n: round(m) for n, m in sorted(size.items()) if m >= 40}
    json.dump(out, open(os.path.join(HERE, '..', 'public', 'data', 'names.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

if __name__ == '__main__':
    sys.setrecursionlimit(10000); areas = json.load(open(os.path.join(HERE, 'areas.json'))); pick = sys.argv[1:]
    for a in areas:
        if (not pick or a['id'] in pick) and pick != ['index']: build(a)
    index(areas)
