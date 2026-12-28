"""Building works in the style of an architect's white model. At most 1,500 triangles each.

Real sizes in metres, foot at height 0, front facing +X. Our own generic designs, no brand's machine.
"""
import math
import random

from mathutils import Matrix, Vector

from buildings import PALE, STEEL, WALL, across, post, slab

FAR, CENTRE = False, True
YELLOW, DARK, GLASS, CONCRETE, RUST, WOOD = '#d3ae55', '#43494e', '#56636d', '#c9c9c5', '#a3796a', '#a08d78'


def w_excavator(k):
    for y in (-1.15, 1.15):                                                  # tracks
        loop = [(-1.75, 0.0), (1.75, 0.0), (2.1, 0.25), (2.15, 0.55), (1.9, 0.85), (-1.9, 0.85), (-2.15, 0.55), (-2.1, 0.25)]
        across(k, loop, 'y', y - 0.3, y + 0.3, DARK)
        for x in (-1.6, -0.8, 0, 0.8, 1.6):
            for s in (1, -1):
                k.limb((x, y + s * 0.3, 0.42), (x, y + s * 0.34, 0.42), 0.27, 0.24, STEEL, 8, 'end')
        for i in range(9):                                                   # ribs on the track
            slab(k, (-1.75 + i * 0.43, -1.65 + i * 0.43), (y - 0.32, y + 0.32), (0.85, 0.89), '#33383c', ('-z',))
    slab(k, (-1.0, 1.0), (-0.9, 0.9), (0.35, 0.8), DARK)
    k.limb((0, 0, 0.8), (0, 0, 1.05), 0.75, 0.75, DARK, 14, '')
    k.box((-2.35, 1.35), (-1.3, 1.3), (1.05, 1.35), YELLOW, 0.04)
    k.box((-2.5, -0.35), (-1.3, 1.3), (1.35, 2.25), YELLOW, 0.1)             # engine and counterweight
    k.box((-2.62, -2.1), (-1.25, 1.25), (1.05, 2.05), PALE, 0.08)
    for y in (-0.7, -0.35, 0):
        slab(k, (-1.8, -0.7), (y, y + 0.12), (2.25, 2.29), DARK, ('-z',))
    post(k, -1.2, 0.8, 2.25, 2.75, 0.07, DARK, 8)
    cab = [(-0.3, 1.35), (1.3, 1.35), (1.3, 1.9), (0.95, 2.95), (-0.3, 2.95)]  # cab on the left
    across(k, cab, 'y', 0.35, 1.3, YELLOW)
    for y, s in ((1.305, 1), (0.345, -1)):
        pane = [(-0.18, 1.75), (1.12, 1.75), (1.17, 1.9), (0.86, 2.82), (-0.18, 2.82)]
        k.quad([(u, y, z) for u, z in (pane[::-1] if s > 0 else pane)], GLASS)
    k.quad([(1.285, 0.45, 1.98), (1.285, 1.2, 1.98), (0.985, 1.2, 2.87), (0.985, 0.45, 2.87)], GLASS)
    k.quad([(-0.305, 1.2, 1.75), (-0.305, 0.45, 1.75), (-0.305, 0.45, 2.82), (-0.305, 1.2, 2.82)], GLASS)
    boom = [(0.75, 1.35), (1.25, 1.3), (3.5, 3.95), (5.5, 3.6), (5.6, 3.95), (3.35, 4.55), (2.9, 4.4)]
    across(k, boom, 'y', -0.5, -0.12, YELLOW)
    stick = [(5.15, 4.3), (5.6, 4.35), (6.75, 1.75), (6.45, 1.65), (5.3, 3.4)]
    across(k, stick, 'y', -0.47, -0.15, YELLOW)
    for a, b, r in (((1.3, 1.6), (2.75, 3.4), 0.08), ((3.4, 4.65), (5.2, 4.3), 0.07), ((5.75, 3.9), (6.75, 2.35), 0.06)):   # hydraulic arms
        k.limb((a[0], -0.31, a[1]), (b[0], -0.31, b[1]), r * 1.4, r * 1.4, DARK, 6, 'both')
        m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        k.limb((m[0], -0.31, m[1]), (b[0] + (b[0] - m[0]) * 0.1, -0.31, b[1] + (b[1] - m[1]) * 0.1), r * 0.7, r * 0.7, STEEL, 6, '')
    bucket = [(6.35, 1.75), (6.9, 1.8), (7.05, 1.2), (6.7, 0.55), (6.0, 0.4), (5.75, 0.85), (6.2, 0.8), (6.5, 1.1)]
    across(k, bucket, 'y', -0.85, 0.23, DARK)
    for i in range(5):
        y = -0.8 + i * 0.235
        k.box((5.55, 5.85), (y, y + 0.08), (0.66, 0.78), STEEL)


def w_scaffolding(k):
    """Two bays and four levels, with boards, braces and a ladder. The long side runs along Y."""
    wide, long, high = 0.6, 2.4, 2.0
    for x in (-wide, wide):
        for i in range(4):
            y = -long * 1.5 + i * long
            slab(k, (x - 0.1, x + 0.1), (y - 0.1, y + 0.1), (0, 0.04), DARK, ('-z',))
            k.limb((x, y, 0.04), (x, y, high * 4 + 1.0), 0.035, 0.035, STEEL, 4, 'end')
    for n in range(1, 5):
        z = high * n
        for i in range(3):                                                   # boards
            y = -long * 1.5 + i * long
            for x in (-0.55, -0.18, 0.19):
                slab(k, (x, x + 0.34), (y + 0.02, y + long - 0.02), (z, z + 0.05), WOOD)
        for x in (-wide, wide):
            for h in (z - 0.03, z + 0.5, z + 1.0):
                k.limb((x, -long * 1.5, h), (x, long * 1.5, h), 0.028, 0.028, STEEL, 3, '')
        for i in range(4):
            y = -long * 1.5 + i * long
            k.limb((-wide, y, z - 0.03), (wide, y, z - 0.03), 0.028, 0.028, STEEL, 3, '')
    for n in range(4):                                                       # braces zigzag up the outside
        y0, y1 = (-long * 1.5, -long / 2) if n % 2 else (-long / 2, -long * 1.5)
        k.limb((wide + 0.05, y0, high * n + 0.1), (wide + 0.05, y1, high * (n + 1)), 0.025, 0.025, STEEL, 3, '')
        k.limb((wide + 0.05, -y0, high * n + 0.1), (wide + 0.05, -y1, high * (n + 1)), 0.025, 0.025, STEEL, 3, '')
    for y in (-0.2, 0.2):
        k.limb((-wide - 0.12, y, 0), (-wide - 0.12, y, high * 4 + 0.9), 0.025, 0.025, STEEL, 3, '')
    for i in range(24):
        k.limb((-wide - 0.12, -0.2, 0.35 + i * 0.35), (-wide - 0.12, 0.2, 0.35 + i * 0.35), 0.015, 0.015, STEEL, 3, '')


def w_bridge_pier(k):
    """A pillar for a road bridge, finished up to the shoulders, with wooden forms and bare steel on top. The road above runs along X."""
    slab(k, (-2.6, 2.6), (-3.2, 3.2), (0, 0.7), CONCRETE, ('-z',))
    n = 16
    ring = [(1.05 * math.cos(math.tau * i / n), 1.35 * math.sin(math.tau * i / n)) for i in range(n)]
    for i in range(n):
        a, b = ring[i], ring[(i + 1) % n]
        k.quad([(*a, 0.7), (*b, 0.7), (*b, 7.0), (*a, 7.0)], CONCRETE)
    across(k, [(-1.3, 6.6), (1.3, 6.6), (5.0, 8.4), (5.0, 9.4), (-5.0, 9.4), (-5.0, 8.4)], 'x', -1.1, 1.1, PALE)
    for s in (1, -1):                                                        # forms still on the sides
        slab(k, sorted((s * 1.1, s * 1.18)), (-4.6, 4.6), (8.5, 9.9), WOOD)
        for i in range(8):
            slab(k, sorted((s * 1.18, s * 1.28)), (-4.4 + i * 1.23, -4.3 + i * 1.23), (8.4, 10.0), DARK)
    for i in range(12):                                                      # bare steel bars
        for x in (-0.8, 0, 0.8):
            k.limb((x, -4.5 + i * 0.818, 9.4), (x, -4.5 + i * 0.818, 10.7 + 0.12 * ((i * 7 + int(x * 5)) % 3)), 0.03, 0.03, RUST, 3, '')
    for z in (9.95, 10.35):
        for x in (-0.84, 0.84):
            k.limb((x, -4.6, z), (x, 4.6, z), 0.025, 0.025, RUST, 3, '')
    for y in (-3.9, 3.9):                                                    # temporary props under the shoulders
        for x in (-0.8, 0.8):
            k.limb((x, y, 0), (x, y, 7.95), 0.09, 0.09, YELLOW, 6, '')
            slab(k, (x - 0.25, x + 0.25), (y - 0.25, y + 0.25), (0, 0.06), DARK, ('-z',))
        for z in (0.4, 2.9, 5.4):
            k.limb((-0.8, y, z), (0.8, y, z + 2.4), 0.04, 0.04, YELLOW, 4, '')
            k.limb((0.8, y, z), (-0.8, y, z + 2.4), 0.04, 0.04, YELLOW, 4, '')


def w_rubble(k):
    """What is left after a demolition: broken slabs, blocks and bent steel on a low heap."""
    rnd = random.Random(7)
    n = 14
    rings = [[(r * (1 + 0.16 * math.sin(3 * a + r) + 0.08 * math.cos(5 * a)) * math.cos(a) * 1.25, r * (1 + 0.16 * math.sin(3 * a + r)) * math.sin(a), h + (0.12 * math.sin(4 * a + r * 2) if h else 0)) for a in (math.tau * i / n for i in range(n))] for r, h in ((4.2, 0.0), (3.1, 0.6), (1.8, 1.15))]
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            k.quad([a[i], a[j], b[j]], '#b5aea6')
            k.quad([a[i], b[j], b[i]], '#ada69e')
    for i in range(n):
        k.quad([rings[2][i], rings[2][(i + 1) % n], (0, 0, 1.45)], '#b5aea6')
    top = lambda x, y: max(0.0, 1.45 * (1 - math.hypot(x / 1.25, y) / 4.3))
    for i in range(46):
        a, r = rnd.uniform(0, math.tau), 4.1 * math.sqrt(rnd.random())
        x, y = r * 1.2 * math.cos(a), r * math.sin(a)
        big = i < 9
        s = (rnd.uniform(0.7, 1.4), rnd.uniform(0.5, 1.0), 0.1) if big else (rnd.uniform(0.15, 0.42), rnd.uniform(0.12, 0.3), rnd.uniform(0.1, 0.24))
        lean = 0.6 if big else 0.9
        turn = Matrix.Translation(Vector((x, y, top(x, y) + (0.2 if big else 0.12)))) @ Matrix.Rotation(rnd.uniform(0, math.tau), 4, 'Z') @ Matrix.Rotation(rnd.uniform(-lean, lean), 4, 'X') @ Matrix.Rotation(rnd.uniform(-lean, lean), 4, 'Y')
        low = min((turn @ Vector((u * s[0], v * s[1], w * s[2]))).z for u in (-1, 1) for v in (-1, 1) for w in (-1, 1))
        if low < 0:
            turn = Matrix.Translation((0, 0, -low)) @ turn
        k.box((-s[0], s[0]), (-s[1], s[1]), (-s[2], s[2]), rnd.choice([WALL, PALE, CONCRETE, '#bdb7ae', RUST if not big else PALE]), turn=turn)
    for i in range(9):                                                       # bent steel sticking out
        a, r = rnd.uniform(0, math.tau), rnd.uniform(0.4, 2.8)
        x, y = r * math.cos(a), r * math.sin(a)
        p = Vector((x, y, top(x, y)))
        q = p + Vector((rnd.uniform(-0.5, 0.5), rnd.uniform(-0.5, 0.5), rnd.uniform(0.5, 0.9)))
        k.limb(p, q, 0.025, 0.025, RUST, 3, '')
        k.limb(q, q + Vector((rnd.uniform(-0.5, 0.5), rnd.uniform(-0.5, 0.5), rnd.uniform(-0.1, 0.4))), 0.025, 0.025, RUST, 3, 'end')


ALL = [w_excavator, w_scaffolding, w_bridge_pier, w_rubble]
