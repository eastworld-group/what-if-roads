"""A slim white bridge for walking and cycling, in pieces that fit any length. At most 600 triangles each.

Our own design. Metres, and the bridge runs along X. The deck is 4 m wide: a cycle lane on the left (+Y), a footpath on the right.
  s_walkbridge_span    10 m long, from x = -5 to 5. The top of the deck is 0.5 m above its underside. Copies join end to end.
  s_walkbridge_pillar  5 m high, stands at 0, 0. A span rests on its top. It can be stretched in height.
  s_walkbridge_ramp    a solid end, 10 m long, that climbs 0.83 m (1 in 12) from x = -5 to 5. Tilted spans carry on from there.
  s_walkbridge_ramp_down  the other end: it comes down towards +X. Turning the first ramp round would put the cycle lane on the wrong side.
  s_walkbridge_stairs  climbs 5.5 m, from the ground at x = -5.4 to the deck at x = 5.4, for spans on unstretched pillars.
"""
from mathutils import Vector

from buildings import PALE, STEEL, WALL, across, slab

FAR, CENTRE = False, False
DECK, LANE, LAMP, DARK = '#d5d4cf', '#a9b7a6', '#f2e3bd', '#5a6268'
HALF = 2.0


def fence(k, a, b, posts, high=1.15, first=0):
    """White rails from a to b, given as (x, height), along both sides, on posts that lean out a little."""
    for s in (1, -1):
        y, out = s * (HALF - 0.08), s * 0.1
        at = lambda t, h: (a[0] + (b[0] - a[0]) * t, y + out * h / high, a[1] + (b[1] - a[1]) * t + h)
        for h, r in ((high, 0.04), (0.8, 0.014), (0.48, 0.014), (0.16, 0.014)):
            k.limb(at(0, h), at(1, h), r, r, WALL if h == high else STEEL, 4 if h == high else 3, '')
        for i in range(first, posts):
            k.limb(at(i / posts, 0), at(i / posts, high), 0.03, 0.022, WALL, 4, '')


def lamp(k, x, z):
    """A slim post that leans over the deck, with a warm strip under its arm."""
    y = HALF - 0.05
    k.limb((x, y, z), (x, y + 0.12, z + 3.1), 0.05, 0.035, WALL, 6, '')
    k.limb((x, y + 0.12, z + 3.1), (x, y - 1.1, z + 3.35), 0.035, 0.025, WALL, 5, 'end')
    p, q = Vector((x, y - 0.25, z + 3.14)), Vector((x, y - 1.05, z + 3.3))
    k.quad([(p.x - 0.05, p.y, p.z), (p.x - 0.05, q.y, q.z), (p.x + 0.05, q.y, q.z), (p.x + 0.05, p.y, p.z)], LAMP)


def s_walkbridge_span(k):
    hull = [(-0.75, 0), (0.75, 0), (HALF, 0.34), (HALF, 0.5), (-HALF, 0.5), (-HALF, 0.34)]       # thin at the edges, deeper in the middle
    n = len(hull)
    for i in range(n):
        a, b = hull[i], hull[(i + 1) % n]
        if a[1] == b[1] == 0.5:
            continue
        k.quad([(-5, a[0], a[1]), (-5, b[0], b[1]), (5, b[0], b[1]), (5, a[0], a[1])][::-1], WALL if a[1] or b[1] else PALE)
    k.quad([(5, y, z) for y, z in hull], PALE)
    k.quad([(-5, y, z) for y, z in hull][::-1], PALE)
    for y0, y1, c in ((-HALF, -0.12, DECK), (-0.12, -0.04, WALL), (-0.04, HALF, LANE)):
        k.quad([(-5, y0, 0.5), (5, y0, 0.5), (5, y1, 0.5), (-5, y1, 0.5)], c)
    fence(k, (-5, 0.5), (5, 0.5), 5)
    lamp(k, 0, 0.5)


def s_walkbridge_pillar(k):
    slab(k, (-0.9, 0.9), (-1.1, 1.1), (0, 0.25), PALE, ('-z',))
    for s in (1, -1):                                                        # a narrow V
        k.limb((0, s * 0.12, 0.25), (0, s * 0.95, 4.75), 0.24, 0.17, WALL, 10, '')
    across(k, [(-1.35, 4.86), (-1.1, 4.7), (1.1, 4.7), (1.35, 4.86), (1.35, 5.0), (-1.35, 5.0)], 'x', -0.35, 0.35, WALL)


def ramp(k, down):
    rise = 10 / 12
    e = -5 if down else 5                                                    # the high end
    top = lambda x: rise if x == e else 0
    for s in (1, -1):
        y = s * HALF
        p = [(-5, y, 0), (5, y, 0), (e, y, rise)]
        k.quad(p if s < 0 else p[::-1], WALL)
    end = [(e, -HALF, 0), (e, HALF, 0), (e, HALF, rise), (e, -HALF, rise)]
    k.quad(end[::-1] if down else end, PALE)
    for y0, y1, c in ((-HALF, -0.12, DECK), (-0.12, -0.04, WALL), (-0.04, HALF, LANE)):
        k.quad([(-5, y0, top(-5)), (5, y0, top(5)), (5, y1, top(5)), (-5, y1, top(-5))], c)
    fence(k, (-5, top(-5)), (5, top(5)), 5)
    for y in (-1, 0, 1):                                                     # posts keep cars out
        x = -0.98 * e
        k.limb((x, y, 0.0), (x, y, 0.85), 0.06, 0.05, DARK, 8, 'end')


def s_walkbridge_ramp(k):
    ramp(k, False)


def s_walkbridge_ramp_down(k):
    ramp(k, True)


def s_walkbridge_stairs(k):
    n, high = 16, 5.5                                                        # two flights of 16 steps with a landing
    step, tread = high / (2 * n), 0.3
    line = []
    x, z = -5.4, 0.0
    for flight in range(2):
        for _ in range(n):
            line += [(x, z), (x, z + step)]
            x, z = x + tread, z + step
        if not flight:
            line.append((x, z))
            x += 1.2
    line.append((x, z))
    low, mid, gap = line[0], (-5.4 + n * tread, high / 2), 0.55
    under = [(x, z - gap), (mid[0] + 1.2, mid[1] - gap), (mid[0], mid[1] - gap), (-5.4 + gap * tread / step, 0)]
    for a, b in zip(line, line[1:]):
        k.quad([(a[0], -HALF, a[1]), (b[0], -HALF, b[1]), (b[0], HALF, b[1]), (a[0], HALF, a[1])], DECK if a[1] == b[1] else PALE)
    loop = [line[-1], *under, line[0]]
    for a, b in zip(loop, loop[1:]):
        k.quad([(a[0], -HALF, a[1]), (b[0], -HALF, b[1]), (b[0], HALF, b[1]), (a[0], HALF, a[1])], PALE)
    for s in (1, -1):                                                        # flat sides, one for each flight and the landing
        y = s * HALF
        lower = [p for p in line if p[0] <= mid[0] + 1e-6 and p[1] <= mid[1] + 1e-6]
        upper = [p for p in line if p[0] >= mid[0] + 1.2 - 1e-6 and p[1] >= mid[1] - 1e-6]
        for ring in ([*lower, under[2], under[3]], [mid, (mid[0] + 1.2, mid[1]), under[1], under[2]], [*upper, under[0], under[1]]):
            q = [(u, y, v) for u, v in ring]
            k.quad(q if s > 0 else q[::-1], WALL)
    for a, b in (((-5.4, step), (mid[0], mid[1])), ((mid[0] + 1.2, mid[1]), (x, z))):
        for s in (1, -1):
            y = s * (HALF - 0.08)
            k.limb((a[0], y, a[1] + 1), (b[0], y, b[1] + 1), 0.04, 0.04, WALL, 4, '')
            for t in (0, 0.5, 1):
                p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
                k.limb((p[0], y, p[1] - 0.05), (p[0], y, p[1] + 1), 0.03, 0.025, WALL, 4, '')
    for s in (1, -1):
        y = s * (HALF - 0.08)
        k.limb((mid[0], y, mid[1] + 1), (mid[0] + 1.2, y, mid[1] + 1), 0.04, 0.04, WALL, 4, '')


ALL = [s_walkbridge_span, s_walkbridge_pillar, s_walkbridge_ramp, s_walkbridge_ramp_down, s_walkbridge_stairs]
