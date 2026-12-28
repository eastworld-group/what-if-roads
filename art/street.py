"""Street details in the style of an architect's white model. At most 600 triangles each.

Real sizes in metres, foot at height 0. The front faces +X, towards the road, so the long side runs along Y.
The footbridge crosses a road that runs along X. The traffic light and the road sign stand on 0, 0.
All are our own generic designs, and every sign is blank.
"""
import math

from buildings import GREEN, PALE, STEEL, WALL, across, post, slab

DARK, GLASS, WOOD, CONCRETE = '#4a5157', '#8fa0aa', '#a08d78', '#cfcfcb'
FAR, CENTRE = False, False


def rail(k, a, b, z0, z1, high=1.1, n=6, colour=STEEL, bars=2, first=0):
    """A railing from a to b, which may climb from z0 to z1. `first=1` leaves out the post at a."""
    at = lambda t, h: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z0 + (z1 - z0) * t + h)
    for h in (high, high * 0.55)[:bars]:
        k.limb(at(0, h), at(1, h), 0.035, 0.035, colour, 3, '')
    for i in range(first, n + 1):
        k.limb(at(i / n, 0), at(i / n, high), 0.028, 0.028, colour, 3, '')


def s_bus_stop(k):
    slab(k, (-1.1, 1.1), (-3.6, 3.6), (0, 0.15), CONCRETE, ('-z',))
    for y in (-2.7, 0, 2.7):
        k.box((-0.86, -0.74), (y - 0.05, y + 0.05), (0.15, 2.5), DARK, drop=('-z', '+z'))
        across(k, [(-0.86, 2.4), (-0.74, 2.4), (0.8, 2.62), (0.8, 2.68), (-0.86, 2.5)], 'y', y - 0.05, y + 0.05, DARK)
    across(k, [(-1.0, 2.5), (1.0, 2.72), (1.0, 2.8), (-1.0, 2.58)], 'y', -3.2, 3.2, WALL)
    for y in (-1.35, 1.35):                                                  # glass back
        slab(k, (-0.82, -0.78), (y - 1.22, y + 1.22), (0.45, 2.25), GLASS)
    slab(k, (-0.66, -0.2), (-2.3, 1.1), (0.55, 0.62), WOOD)
    for y in (-2.0, -0.6, 0.8):
        slab(k, (-0.6, -0.26), (y - 0.03, y + 0.03), (0.15, 0.55), DARK, ('-z', '+z'))
    slab(k, (-0.5, 0.5), (2.9, 2.98), (0.4, 2.2), PALE)                      # blank board at the end
    post(k, 0.85, 3.35, 0.15, 3.0, 0.04, DARK)                               # stop sign, blank
    slab(k, (0.6, 1.1), (3.32, 3.38), (2.45, 3.0), '#5b7488')


def s_footbridge(k):
    half, deck = 13.0, 5.6
    slab(k, (-1.3, 1.3), (-half, half), (deck - 0.55, deck), PALE)
    for y in (-half + 0.8, 0, half - 0.8):                                    # pillars at both pavements and the middle of the road
        k.box((-0.35, 0.35), (y - 0.35, y + 0.35), (0, deck - 0.55), CONCRETE, drop=('-z', '+z'))
    for x in (-1.22, 1.22):
        if x < 0:
            rail(k, (x, -half), (x, half), deck, deck, n=7)
        else:                                                                # open where the stairs come up
            rail(k, (x, -half + 2.2), (x, half - 2.2), deck, deck, n=5)
        for y in (-half + 0.3, half - 0.3):
            post(k, x, y, deck, deck + 2.6, 0.05, STEEL, 3)
    for y in (-half, half):
        rail(k, (-1.22, y), (1.22, y), deck, deck, n=1)
    across(k, [(-1.6, deck + 2.55), (0, deck + 2.95), (1.6, deck + 2.55)], 'y', -half - 0.3, half + 0.3, WALL, thick=0.08)
    for s in (1, -1):                                                        # stairs run along the pavement, with one landing
        y0, y1 = sorted((s * (half - 2.1), s * (half - 0.1)))
        x = (1.3, 5.3, 6.7, 10.9)
        line, steps = [], 5
        for a, b, hi, lo in ((x[0], x[1], deck, deck / 2), (x[2], x[3], deck / 2, 0)):
            for i in range(steps):
                u, h = a + (b - a) * i / steps, hi - (hi - lo) * (i + 1) / steps
                line += [(u, hi - (hi - lo) * i / steps), (u, h)]
            line.append((b, lo))
        under = [(x[2] + 2.9, 0), (x[2], deck / 2 - 0.86), (x[2] - 0.6, deck / 2 - 0.3), (x[0] + 3.2, deck / 2 - 0.3), (x[0], deck - 0.86)]
        stairs(k, line[1:-1], under, y0, y1)
        slab(k, (x[1] + 0.05, x[2] - 0.65), (y0 + 0.4, y1 - 0.4), (0, deck / 2 - 0.3), CONCRETE, ('-z', '+z'))
        for y in (y0 + 0.05, y1 - 0.05):
            rail(k, (x[0], y), (x[1], y), deck, deck / 2, 1.0, 1, bars=1)
            rail(k, (x[2], y), (x[3], y), deck / 2, 0, 1.0, 1, bars=1)
            k.limb((x[1], y, deck / 2 + 1), (x[2], y, deck / 2 + 1), 0.035, 0.035, STEEL, 3, '')


def stairs(k, top, under, y0, y1):
    """Steps with flat sides. `top` is the line of the steps going down, `under` the smooth underside coming back up."""
    n = len(top) - 1
    for i in range(n):
        a, b = top[i], top[i + 1]
        k.quad([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], PALE if a[1] != b[1] else CONCRETE)
    for a, b in zip(under, under[1:]):
        k.quad([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], PALE)
    ring = [*top, *under]
    k.quad([(u, y0, z) for u, z in ring][::-1], PALE)
    k.quad([(u, y1, z) for u, z in ring], PALE)


def s_traffic_light(k):
    def lamps(y, z, x=0.0):
        k.box((x, x + 0.16), (y - 0.17, y + 0.17), (z - 0.52, z + 0.52), DARK, 0.02)
        for dz, colour in ((0.33, '#b5524a'), (0, '#c79a4b'), (-0.33, '#5f9a76')):
            k.quad([(x + 0.165, y + 0.12 * math.cos(i * math.tau / 10), z + dz + 0.12 * math.sin(i * math.tau / 10)) for i in range(10)], colour)
            k.box((x + 0.16, x + 0.3), (y - 0.13, y + 0.13), (z + dz + 0.12, z + dz + 0.135), DARK, drop=('-x',))
    k.box((-0.25, 0.25), (-0.25, 0.25), (0, 0.18), CONCRETE, 0.03, drop=('-z',))
    k.limb((0, 0, 0.18), (0, 0, 5.7), 0.11, 0.08, STEEL, 8, '')
    path = [(0, 0, 5.7), (0, -0.25, 6.05), (0, -0.8, 6.2), (0, -5.2, 6.3)]
    for a, b in zip(path, path[1:]):
        k.limb(a, b, 0.075, 0.06, STEEL, 6, 'end' if b is path[-1] else '')
    lamps(-4.9, 5.95, 0.07)
    lamps(-2.6, 5.9, 0.07)
    lamps(0, 3.0, 0.1)
    k.box((-0.26, -0.1), (-0.16, 0.16), (1.0, 1.6), PALE)


def s_road_sign(k):
    for y in (-0.7, 0.7):
        k.box((-0.16, 0.16), (y - 0.16, y + 0.16), (0, 0.08), CONCRETE, drop=('-z',))
        k.limb((0, y, 0.0), (0, y, 3.5), 0.045, 0.045, STEEL, 6, 'end')
    k.box((0.05, 0.1), (-1.2, 1.2), (2.2, 3.45), WALL)
    k.quad([(0.104, -1.13, 2.27), (0.104, 1.13, 2.27), (0.104, 1.13, 3.38), (0.104, -1.13, 3.38)], '#5b7488')


def s_railing(k):
    """Two metres long, so copies can stand in a row."""
    rail(k, (0, -1), (0, 1), 0, 0, 1.05, 1, STEEL)
    k.limb((0, -1, 0.12), (0, 1, 0.12), 0.03, 0.03, STEEL, 4, '')
    for i in range(1, 12):
        k.limb((0, -1 + i / 6, 0.12), (0, -1 + i / 6, 1.05), 0.012, 0.012, STEEL, 3, '')


def s_planter(k):
    k.box((-0.55, 0.55), (-1.4, 1.4), (0, 0.55), WALL, 0.03, drop=('-z', '+z'))
    k.quad([(-0.5, -1.35, 0.5), (0.5, -1.35, 0.5), (0.5, 1.35, 0.5), (-0.5, 1.35, 0.5)], '#8d8274')
    for x, y, r, h, c in ((0.0, -0.95, 0.44, 0.42, GREEN), (0.08, -0.25, 0.42, 0.55, '#8fa184'), (-0.06, 0.45, 0.46, 0.46, GREEN), (0.04, 1.02, 0.38, 0.38, '#a9b59c')):
        k.ball((x, y, 0.62), (r, r, h), c, 2, y)


def s_bench(k):
    for x in (-0.22, -0.02, 0.18):
        k.box((x, x + 0.16), (-0.9, 0.9), (0.42, 0.46), WOOD)
    for z in (0.6, 0.78):
        k.box((-0.33, -0.29), (-0.9, 0.9), (z, z + 0.13), WOOD)
    for y in (-0.7, 0.7):
        across(k, [(-0.34, 0), (-0.26, 0), (-0.22, 0.36), (0.22, 0.36), (0.26, 0), (0.33, 0), (0.33, 0.42), (-0.24, 0.42), (-0.33, 0.92), (-0.38, 0.92)], 'y', y - 0.03, y + 0.03, DARK)


def s_bollard(k):
    k.limb((0, 0, 0), (0, 0, 0.82), 0.085, 0.08, DARK, 12, '')
    k.limb((0, 0, 0.68), (0, 0, 0.75), 0.092, 0.092, WALL, 12, 'both')
    k.limb((0, 0, 0.82), (0, 0, 0.9), 0.08, 0.045, DARK, 12, 'end')


def s_concrete_barrier(k):
    """Three metres long, wide at the foot, so copies can stand in a row."""
    across(k, [(-0.3, 0), (0.3, 0), (0.3, 0.08), (0.14, 0.34), (0.08, 0.82), (-0.08, 0.82), (-0.14, 0.34), (-0.3, 0.08)], 'y', -1.49, 1.49, CONCRETE)
    for s in (1, -1):                                                        # lifting slots and quiet reflectors
        for y in (-0.8, 0.8):
            k.quad([(s * 0.302, y - s * 0.2, 0.0), (s * 0.302, y + s * 0.2, 0.0), (s * 0.302, y + s * 0.2, 0.07), (s * 0.302, y - s * 0.2, 0.07)], DARK)


def s_orange_barrier(k):
    """A water-filled plastic barrier, 1.5 m long."""
    orange = '#cf7f4e'
    across(k, [(-0.24, 0), (0.24, 0), (0.24, 0.16), (0.13, 0.36), (0.09, 0.9), (-0.09, 0.9), (-0.13, 0.36), (-0.24, 0.16)], 'y', -0.72, 0.72, orange)
    for s in (1, -1):
        a, b = 0.127, 0.103
        k.quad([(s * a, -s * 0.6, 0.48), (s * a, s * 0.6, 0.48), (s * b, s * 0.6, 0.74), (s * b, -s * 0.6, 0.74)], WALL)
        for y in (-0.36, 0.36):
            k.quad([(s * 0.242, y - s * 0.16, 0.0), (s * 0.242, y + s * 0.16, 0.0), (s * 0.242, y + s * 0.16, 0.09), (s * 0.242, y - s * 0.16, 0.09)], DARK)
    slab(k, (-0.05, 0.05), (0.72, 0.8), (0.2, 0.8), orange)
    k.limb((0, 0.45, 0.9), (0, 0.45, 0.94), 0.05, 0.05, DARK, 8, 'end')


def s_cone(k):
    orange = '#cf7f4e'
    k.box((-0.2, 0.2), (-0.2, 0.2), (0, 0.035), DARK, 0.01, drop=('-z',))
    at = lambda z: 0.145 - (0.145 - 0.03) * (z - 0.035) / 0.715
    for a, b, c in ((0.035, 0.3, orange), (0.3, 0.44, WALL), (0.44, 0.54, orange), (0.54, 0.63, WALL), (0.63, 0.75, orange)):
        k.limb((0, 0, a), (0, 0, b), at(a), at(b), c, 12, 'end' if b == 0.75 else '')


def s_jeepney_stop(k):
    """A small shelter: four posts, a pitched sheet roof, a bench and a blank sign."""
    slab(k, (-0.8, 0.8), (-2.0, 2.0), (0, 0.12), CONCRETE, ('-z',))
    for x in (-0.62, 0.62):
        for y in (-1.7, 1.7):
            post(k, x, y, 0.12, 2.35 if x > 0 else 2.3, 0.045, STEEL, 6)
    for x in (-0.62, 0.62):
        slab(k, (x - 0.04, x + 0.04), (-1.9, 1.9), (2.3, 2.38), STEEL)
    across(k, [(-1.0, 2.3), (0, 2.75), (1.0, 2.3)], 'y', -2.15, 2.15, '#8d5b52', thick=0.05)
    for y in (-1.7, 1.7):
        across(k, [(-0.62, 2.38), (0.62, 2.38), (0, 2.68)], 'y', y - 0.03, y + 0.03, STEEL)
    for z in (0.62, 0.9, 1.18):
        slab(k, (-0.65, -0.61), (-1.7, 1.7), (z, z + 0.14), WOOD)
    slab(k, (-0.56, -0.14), (-1.5, 1.5), (0.52, 0.57), WOOD)
    for y in (-1.2, 0, 1.2):
        slab(k, (-0.5, -0.2), (y - 0.03, y + 0.03), (0.12, 0.52), DARK, ('-z', '+z'))
    post(k, 0.7, 2.3, 0, 2.7, 0.035, DARK, 6)
    slab(k, (0.45, 0.95), (2.27, 2.33), (2.1, 2.7), '#5b7488')


ALL = [s_concrete_barrier, s_orange_barrier, s_cone, s_jeepney_stop, s_bus_stop, s_footbridge, s_traffic_light, s_road_sign, s_railing, s_planter, s_bench, s_bollard]
