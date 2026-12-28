import { CHANGE_S, classInfo, kerbLoss, LEFT_TURN, RIGHT_TURN, SIGNAL_CYCLE, UTURN_CAPACITY, UTURN_DELAY, JUNCTION_M } from './assumptions';
import type { Link, Network } from './network';
import type { Pt } from './types';
import { angleDiff, bearing } from './geo';

/** Network plus what drivers meet at the end of each road: signals, give-way, turns, U-turns. */
export interface Flow {
  xy: Pt[]; links: Link[]; free: Float64Array; capacity: Float64Array; storage: Float64Array; delay: Float64Array;
  next: number[][]; turn: number[][]; outOf: Map<number, number[]>; into: Map<number, number[]>;
  /** Green seconds for each group of roads at a light, longest first, and the whole round. */
  greens: Map<number, { names: string[]; seconds: number }[]>;
}
const JAM = 7;

export function buildFlow(net: Network): Flow {
  const { links, pieces } = net, L = links.length;
  const outOf = new Map<number, number[]>(), into = new Map<number, number[]>();
  const put = (m: Map<number, number[]>, k: number, v: number) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
  links.forEach((l, i) => { put(outOf, l.from, i); put(into, l.to, i); });
  const head = new Float64Array(L), tail = new Float64Array(L); // direction leaving, direction arriving
  links.forEach((l, i) => {
    const p = pieces[l.piece].line, n = p.length;
    const [a, b, y, z] = l.back ? [p[n - 1], p[n - 2], p[1], p[0]] : [p[0], p[1], p[n - 2], p[n - 1]];
    head[i] = bearing(a, b); tail[i] = bearing(y, z);
  });
  const free = new Float64Array(L), capacity = new Float64Array(L), storage = new Float64Array(L), delay = new Float64Array(L);
  links.forEach((l, i) => {
    free[i] = l.len / (l.speed / 3.6);
    storage[i] = Math.max(1, (l.len * l.lanes) / JAM);
    capacity[i] = l.uturn ? (pieces[l.piece].far ? 7200 : UTURN_CAPACITY) : // beyond the edge there are many places to turn, and no queue of ours
      Math.max(0.35 * l.lanes, l.lanes - kerbLoss(pieces[l.piece].jeeps ?? 0)) * classInfo(pieces[l.piece].cls).perLane;
    if (l.uturn) delay[i] = UTURN_DELAY; if (pieces[l.piece].far) storage[i] = 1e6;
  });
  const greens: Flow['greens'] = new Map();
  const signalAtEnd = (i: number) => net.signal.has(links[i].to);
  // A big junction is many short links. Whoever already passed its light does not stop again for the other lights, or give way, until they are out on the other side.
  const past = new Uint8Array(L);
  for (const node of net.signal) {
    const best = new Map([[node, 0]]), todo = [node];
    while (todo.length) { const n = todo.pop()!, d = best.get(n)!; for (const i of outOf.get(n) ?? []) { const l = links[i], e = d + l.len; if (e > JUNCTION_M || l.uturn) continue; past[i] = 1; if (e < (best.get(l.to) ?? Infinity)) { best.set(l.to, e); todo.push(l.to); } } }
  }
  for (const [node, ins] of into) {
    const outs = outOf.get(node) ?? [];
    const others = new Set([...ins.map((i) => links[i].from), ...outs.map((i) => links[i].to)]);
    const top = Math.max(...ins.map((i) => links[i].rank));
    for (const i of ins) {
      const l = links[i];
      if (l.uturn || past[i]) continue;
      const midSignal = pieces[l.piece].signals.length > 0;
      if (signalAtEnd(i) || midSignal) {
        // Approaches facing each other share green time; busier roads get more of it.
        const groups: { dir: number; w: number }[] = [];
        for (const j of ins) {
          if (past[j]) continue; // it had its green at the first light
          const w = links[j].lanes * (1 + links[j].rank) * (pieces[links[j].piece].green ? 2 : 1);
          const g = groups.find((q) => Math.abs(Math.sin(angleDiff(q.dir, tail[j]))) < 0.6);
          if (g) g.w = Math.max(g.w, w); else groups.push({ dir: tail[j], w });
        }
        const mine = groups.find((q) => Math.abs(Math.sin(angleDiff(q.dir, tail[i]))) < 0.6)!;
        const several = signalAtEnd(i) && groups.length > 1, timer = signalAtEnd(i) ? net.timers.get(node) : pieces[l.piece].timer, named = (g: { dir: number }) => ins.some((j) => pieces[links[j].piece].name === timer?.road && Math.abs(Math.sin(angleDiff(g.dir, tail[j]))) < 0.6), first = timer?.road ? groups.find(named) : groups.reduce((a, b) => (b.w > a.w ? b : a)), sides = several ? groups.length - 1 : 1;
        // With its own seconds, a light's round is all its greens and the changes between them. A long round carries more cars, but everyone waits longer for their turn.
        const round = timer ? timer.main + timer.side * sides + CHANGE_S * (sides + 1) : SIGNAL_CYCLE, share = timer ? (mine === first ? timer.main : timer.side) / round : several ? 0.9 * Math.max(0.22, mine.w / groups.reduce((s, q) => s + q.w, 0)) : 0.6;
        if (signalAtEnd(i)) { const list = greens.get(node) ?? greens.set(node, groups.map(() => ({ names: [], seconds: 0 }))).get(node)!, g = list[groups.findIndex((q) => q.dir === mine.dir)], name = pieces[l.piece].name; g.seconds = Math.round(share * round); if (name && !g.names.includes(name)) g.names.push(name); }
        capacity[i] *= share; delay[i] += 0.5 * round * (1 - share) ** 2;
      } else if (others.size > 2) {
        const equals = ins.filter((j) => links[j].rank === top && Math.abs(Math.sin(angleDiff(tail[i], tail[j]))) > 0.6).length;
        // A ramp or slip road that joins traffic going the same way merges; it does not stop and wait like a side street.
        const merges = pieces[l.piece].dir !== 0 && ins.every((j) => j === i || pieces[links[j].piece].dir !== 0) && ins.some((j) => j !== i && links[j].rank >= l.rank && Math.abs(angleDiff(tail[i], tail[j])) < 0.8) && !ins.some((j) => Math.abs(angleDiff(tail[i], tail[j])) >= 0.8);
        if (merges) { if (l.rank < top) { capacity[i] = Math.min(capacity[i], 1400 * l.lanes); delay[i] += 2; } }
        else if (l.rank < top) { capacity[i] = Math.min(capacity[i], 600 * l.lanes); delay[i] += 6; }
        else if (equals) { capacity[i] = Math.min(capacity[i], 900 * l.lanes); delay[i] += 4; }
      }
    }
  }
  // Very short links (inside junctions) must still hold the cars that their own flow needs, or they choke the road falsely.
  for (let i = 0; i < L; i++) storage[i] = Math.max(storage[i], (capacity[i] / 3600) * (free[i] + delay[i] + 10));
  const bans = new Map<number, Network['restrictions']>();
  for (const r of net.restrictions) (bans.get(r.via) ?? bans.set(r.via, []).get(r.via)!).push(r);
  const next: number[][] = [], turn: number[][] = [];
  links.forEach((l, i) => {
    const n: number[] = [], t: number[] = [], outs = outOf.get(l.to) ?? [], here = pieces[l.piece];
    const rules = (bans.get(l.to) ?? []).filter((r) => r.from === here.way);
    const only = rules.filter((r) => r.rule.startsWith('only_'));
    for (const j of outs) {
      const back = links[j].piece === l.piece, way = pieces[links[j].piece].way;
      if (back && outs.length > 1 && !net.uturnNodes.has(l.to)) continue;
      if (!back && rules.some((r) => r.rule.startsWith('no_') && r.to === way)) continue;
      if (!back && only.length && !only.some((r) => r.to === way)) continue;
      const a = angleDiff(tail[i], head[j]);
      n.push(j); t.push(back ? UTURN_DELAY : l.uturn || links[j].uturn ? 0 : a > 0.8 ? LEFT_TURN : a < -0.8 ? RIGHT_TURN : 0);
    }
    next.push(n); turn.push(t);
  });
  return { xy: net.xy, links, free, capacity, storage, delay, next, turn, outOf, into, greens };
}

/** Every place reachable by car from `s` (or, going backwards, every place that can reach it). */
export function reach(f: Flow, s: Iterable<number>, backwards = false, mask = 1): Set<number> {
  const seen = new Set(s), st = [...seen], idx = backwards ? f.into : f.outOf, to = backwards ? 'from' : 'to';
  while (st.length) for (const i of idx.get(st.pop()!) ?? []) { const l = f.links[i]; if (l.mask & mask && !seen.has(l[to])) { seen.add(l[to]); st.push(l[to]); } }
  return seen;
}
/** The biggest part of the map where a car can get from anywhere to anywhere. */
export function core(f: Flow, mask = 1): Set<number> {
    let best = new Set<number>(); const tried = new Set<number>();
    for (const s of f.outOf.keys()) {
      if (tried.has(s)) continue;
      const a = reach(f, [s], false, mask), b = reach(f, [s], true, mask), both = new Set([...a].filter((n) => b.has(n)));
      both.forEach((n) => tried.add(n)); tried.add(s);
      if (both.size > best.size) best = both;
      if (best.size > f.outOf.size / 2) break;
    }
    return best;
}
/** Places a car could reach and leave before, but not after. */
export function cutOff(before: Flow, after: Flow, mask = 1): number[] {
  const b = core(after, mask);
  return [...core(before, mask)].filter((n) => !b.has(n));
}
