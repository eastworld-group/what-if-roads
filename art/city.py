"""City pieces, designed for What If Roads. At most 400 triangles each.

Sizes are in metres. The foot of the trunk or pole stands at 0, 0.
Streetlight: the arm reaches over the road along +X.
Traffic light: the lamps face +X, towards drivers coming from there. The pole stands on
their right-hand kerb and the arm reaches left over their lane (-Y here, +Z in the .glb).
Crane: the long arm points along +X.
"""
import math

from kit import Kit

STEEL, DARK, CONCRETE = '#8d99a2', '#30353c', '#c3c6c4'


def tree_round():
    k = Kit()
    k.limb((0, 0, 0), (0.1, 0.05, 2.7), 0.3, 0.19, '#8a6244', 7, '')
    k.limb((0.06, 0.03, 1.9), (0.95, 0.5, 3.2), 0.13, 0.08, '#8a6244', 5, '')
    k.ball((0.05, 0.1, 4.7), (2.05, 1.95, 1.75), '#5da34a', 2)
    k.ball((1.15, 0.65, 3.75), (1.3, 1.25, 1.05), '#4c8f40', 2, 0.6)
    k.ball((-1.05, -0.7, 3.8), (1.4, 1.35, 1.1), '#549947', 2, 1.3)
    return k.build('tree_round', centre=False)


def tree_palm():
    k = Kit()
    path = [(0, 0, 0), (0.1, 0.0, 1.8), (0.32, 0.05, 3.6), (0.66, 0.1, 5.3), (1.1, 0.14, 6.9)]
    wide = [0.27, 0.19, 0.17, 0.15, 0.14]
    for i in range(4):
        k.limb(path[i], path[i + 1], wide[i], wide[i + 1], '#a08463' if i % 2 else '#93785a', 6, '')
    x, y, z = path[-1]
    for i in range(3):
        a = i * 2.09 + 0.4
        k.ball((x + 0.24 * math.cos(a), y + 0.24 * math.sin(a), z - 0.16), 0.17, '#7a5a34', 1)
    for i in range(10):                                                    # leaves: a folded strip that droops
        a, long = i * math.tau / 10 + (0.12 if i % 2 else -0.06), 2.9 if i % 2 else 2.55
        up, green = (0.55 if i % 2 else 0.95), ('#4f9a45' if i % 2 else '#66ae4f')
        c, s = math.cos(a), math.sin(a)
        steps = [(0.0, 0.0, 0.1), (0.36, up, 0.42), (0.74, up * 0.75, 0.36), (1.0, up * 0.75 - 1.05, 0.03)]
        spine = [(x + c * t * long, y + s * t * long, z + h) for t, h, _ in steps]
        for side in (1, -1):
            edge = [(p[0] - side * s * w, p[1] + side * c * w, p[2] - w * 0.55) for p, (_, _, w) in zip(spine, steps)]
            for j in range(3):
                q = [spine[j], spine[j + 1], edge[j + 1], edge[j]]
                k.quad(q if side > 0 else q[::-1], green)
    return k.build('tree_palm', centre=False)


def streetlight():
    k = Kit()
    k.box((-0.24, 0.24), (-0.24, 0.24), (0, 0.5), CONCRETE, 0.04, drop=('-z',))
    k.limb((0, 0, 0.5), (0, 0, 7.6), 0.11, 0.075, STEEL, 8, '')
    bend = [(0, 0, 7.6), (0.22, 0, 8.15), (0.8, 0, 8.5), (1.9, 0, 8.62)]
    for a, b in zip(bend, bend[1:]):
        k.limb(a, b, 0.075, 0.065, STEEL, 6, 'end')
    k.box((1.75, 2.65), (-0.17, 0.17), (8.52, 8.72), '#6f7b84', 0.04, top=(0.05, 0.15, 0.04))
    k.box((1.9, 2.56), (-0.13, 0.13), (8.47, 8.53), '#ffeeb0', drop=('+z',))
    k.box((-0.13, 0.13), (-0.16, 0.16), (0.95, 1.4), '#6f7b84')
    return k.build('streetlight', centre=False)


def traffic_light():
    k = Kit()

    def lamps(y, z, x=0.0):
        k.box((x - 0.02, x + 0.02), (y - 0.3, y + 0.3), (z - 0.72, z + 0.72), '#f2c230')
        k.box((x + 0.02, x + 0.22), (y - 0.19, y + 0.19), (z - 0.61, z + 0.61), DARK, drop=('-x',))
        for dz, colour in ((0.38, '#e5392f'), (0, '#f7b32b'), (-0.38, '#2fb457')):
            k.quad([(x + 0.225, y + 0.145 * math.cos(i * math.tau / 10), z + dz + 0.145 * math.sin(i * math.tau / 10)) for i in range(10)], colour)
            k.box((x + 0.22, x + 0.4), (y - 0.16, y + 0.16), (z + dz + 0.14, z + dz + 0.17), DARK, drop=('-x',))

    k.box((-0.3, 0.3), (-0.3, 0.3), (0, 0.35), CONCRETE, 0.04, drop=('-z',))
    k.limb((0, 0, 0.35), (0, 0, 6.3), 0.13, 0.1, STEEL, 8, 'end')
    k.limb((0, 0, 5.75), (0, -4.9, 6.05), 0.085, 0.055, STEEL, 6, 'end')
    k.limb((0, 0, 6.2), (0, -1.9, 5.9), 0.035, 0.035, STEEL, 4, '')
    lamps(-4.4, 5.75, 0.08)
    lamps(-2.3, 5.65, 0.1)
    lamps(0, 3.3, 0.14)
    k.box((-0.32, -0.12), (-0.2, 0.2), (0.9, 1.6), '#6f7b84')
    return k.build('traffic_light', centre=False)


def crane():
    k = Kit()
    yellow, high, half = '#f2b705', 28.0, 0.75

    def bar(p, q, r=0.09, n=3):
        k.limb(p, q, r, r, yellow, n, '')

    k.box((-2.4, 2.4), (-2.4, 2.4), (0, 0.9), CONCRETE, drop=('-z',))
    corners = [(half, half), (-half, half), (-half, -half), (half, -half)]
    for x, y in corners:
        k.limb((x, y, 0.9), (x, y, high), 0.16, 0.16, yellow, 4, '', math.pi / 4)
    levels = 6
    for i in range(levels):                                                # zigzag bracing on the four sides
        a, b = 0.9 + (high - 0.9) * i / levels, 0.9 + (high - 0.9) * (i + 1) / levels
        for j in range(4):
            p, q = corners[j], corners[(j + 1) % 4]
            p, q = (p, q) if (i + j) % 2 else (q, p)
            bar((*p, a), (*q, b))
    k.box((-1.1, 1.1), (-1.1, 1.1), (high, high + 0.6), DARK)
    k.box((0.75, 2.15), (-1.95, -0.65), (high + 0.1, high + 1.7), '#e9eef0')
    k.quad([(2.16, -1.85, high + 0.75), (2.16, -0.75, high + 0.75), (2.16, -0.75, high + 1.55), (2.16, -1.85, high + 1.55)], '#3f5966')
    base, ridge, reach = high + 1.0, high + 2.3, 27.0
    for y in (-0.65, 0.65):
        bar((-9, y, base), (reach, y, base), 0.12)
    bar((0, 0, ridge), (reach - 1, 0, ridge - 0.5), 0.11)
    n = 8
    for i in range(n):                                                     # long arm bracing
        a, b = reach * i / n, reach * (i + 1) / n
        for y in (-0.65, 0.65):
            low, top = (a if i % 2 else b, y, base), (b if i % 2 else a, 0, ridge - 0.5 * (b if i % 2 else a) / reach)
            bar(low, (min(top[0], reach - 1), top[1], top[2]), 0.07)
    peak = high + 6.4
    for p in ((-0.7, 0.6, base), (-0.7, -0.6, base), (0.7, 0, ridge)):
        bar(p, (0, 0, peak), 0.13)
    bar((0, 0, peak), (reach * 0.66, 0, ridge - 0.33), 0.06)
    bar((0, 0, peak), (-8.4, 0, base + 0.2), 0.06)
    k.box((-9.2, -6.8), (-0.95, 0.95), (base - 1.5, base + 0.3), '#9aa0a2')
    k.limb((17, 0, base), (17, 0, 13.5), 0.05, 0.05, DARK, 3, '')
    k.box((16.4, 17.6), (-0.5, 0.5), (base - 0.25, base), DARK)
    k.box((16.75, 17.25), (-0.25, 0.25), (12.7, 13.5), '#e5392f')
    return k.build('crane', centre=False)


ALL = [tree_round, tree_palm, streetlight, traffic_light, crane]
