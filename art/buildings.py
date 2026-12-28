"""Buildings and roof pieces in the style of an architect's white model.

Real sizes in metres, front facing +X, foot at height 0. All of them are our own generic designs:
no real building was copied, and every sign, clock and board is blank.
Windows are part of the wall instead of lying on top of it, so nothing flickers from far away.
"""
import math

WALL, WARM, PALE, GREY, DARK = '#f3f1ec', '#ebe7df', '#dfdfdd', '#b9bcbe', '#7d8286'
ROOF, TILE, GLASS, STEEL, GREEN = '#d8d5cf', '#b8afa5', '#56636d', '#9aa1a6', '#9fae93'
FAR = False                                                                 # one version of each is enough


# ---- helpers ----
def wall(k, a, b, z0, z1, rows=(), colour=WALL, glass=GLASS):
    """One upright wall from a to b, seen from its right-hand side. Rows are (bottom, top, windows, share of the width)."""
    at = lambda u, z: (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, z)
    cell = lambda u, v, lo, hi, c: k.quad([at(u, lo), at(v, lo), at(v, hi), at(u, hi)], c) if v - u > 1e-6 and hi - lo > 1e-6 else None
    z = z0
    for lo, hi, n, share in rows:
        cell(0, 1, z, lo, colour)
        left = 0
        for i in range(n):
            u, v = (i + 0.5 - share / 2) / n, (i + 0.5 + share / 2) / n
            cell(left, u, lo, hi, colour)
            cell(u, v, lo, hi, glass)
            left = v
        cell(left, 1, lo, hi, colour)
        z = hi
    cell(0, 1, z, z1, colour)


def floors(z0, high, count, n, share, sill=0.9, head=0.5):
    return [(z0 + high * i + sill, z0 + high * (i + 1) - head, n, share) for i in range(count)] if n else []


def mass(k, x, y, z0, z1, count=0, nx=0, ny=0, share=0.6, colour=WALL, roof=ROOF, rim=0.7, sill=0.9, head=0.5, first=0.0, glass=GLASS, front=None, thick=0.3, skip='', full=''):
    """A block with windows on all sides. `ny` windows on front and back, `nx` on the sides; `rim` is the low wall round the roof. Sides are named r, f, l, b; `skip` leaves some out, `full` gives some unbroken glass."""
    high = (z1 - z0 - first - rim) / max(1, count)
    p = [(x[0], y[0]), (x[1], y[0]), (x[1], y[1]), (x[0], y[1])]
    for i, side in enumerate('rflb'):                                        # right, front, left, back
        if side in skip:
            continue
        rows = floors(z0 + first, high, count, ny if side in 'fb' else nx, 1.0 if side in full else share, sill, head)
        wall(k, p[i], p[(i + 1) % 4], z0, z1, front if side == 'f' and front is not None else rows, colour, glass)
    if not rim:
        k.quad([(*q, z1) for q in p], roof)
        return
    t = min(thick, (x[1] - x[0]) / 4, (y[1] - y[0]) / 4)
    q = [(x[0] + t, y[0] + t), (x[1] - t, y[0] + t), (x[1] - t, y[1] - t), (x[0] + t, y[1] - t)]
    for i in range(4):
        j = (i + 1) % 4
        k.quad([(*p[i], z1), (*p[j], z1), (*q[j], z1), (*q[i], z1)], colour)
        k.quad([(*q[j], z1 - rim * 0.8), (*q[i], z1 - rim * 0.8), (*q[i], z1), (*q[j], z1)], colour)
    k.quad([(*v, z1 - rim * 0.8) for v in q], roof)


def slab(k, x, y, z, colour=PALE, drop=()):
    k.box(x, y, z, colour, drop=drop)


def post(k, x, y, z0, z1, r=0.2, colour=PALE, n=6):
    k.limb((x, y, z0), (x, y, z1), r, r, colour, n, '')


def across(k, line, axis, lo, hi, colour, ends=None, thick=0.0):
    """Stretches an outline along X or Y. The outline is (sideways, height); an open one with `thick` makes a curved or folded roof sheet."""
    p = (lambda u, z, t: (t, u, z)) if axis == 'x' else (lambda u, z, t: (u, t, z))
    pts = list(line) + ([(u, z - thick) for u, z in line[::-1]] if thick else [])
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))
    if (area > 0) != (axis == 'x'):
        pts = pts[::-1]
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        k.quad([p(*a, lo), p(*b, lo), p(*b, hi), p(*a, hi)], colour)
    k.quad([p(*q, hi) for q in pts], ends or colour)
    k.quad([p(*q, lo) for q in pts][::-1], ends or colour)


def gable(k, x, y, z, high, axis='x', over=0.5, colour=TILE, wall_colour=WALL, sheet=0.25):
    """A pitched roof with its ridge along `axis`, and the triangles of wall under it."""
    u = y if axis == 'x' else x
    t = x if axis == 'x' else y
    mid, half = (u[0] + u[1]) / 2, (u[1] - u[0]) / 2
    drop = high * over / half
    across(k, [(u[0], z), (u[1], z), (mid, z + high)], axis, t[0], t[1], wall_colour)
    across(k, [(u[0] - over, z - drop + 0.05), (mid, z + high + 0.05), (u[1] + over, z - drop + 0.05)], axis, t[0] - over, t[1] + over, colour, thick=-sheet)


def hip(k, x, y, z, high, over=0.6, colour=TILE):
    """A roof that slopes to all four sides."""
    x, y = (x[0] - over, x[1] + over), (y[0] - over, y[1] + over)
    a, b = x[1] - x[0], y[1] - y[0]
    s = min(a, b) / 2
    p = [(x[0], y[0], z), (x[1], y[0], z), (x[1], y[1], z), (x[0], y[1], z)]
    if abs(a - b) < 0.01:
        top = (x[0] + s, y[0] + s, z + high)
        for i in range(4):
            k.quad([p[i], p[(i + 1) % 4], top], colour)
    elif a > b:
        r, q = (x[0] + s, y[0] + s, z + high), (x[1] - s, y[0] + s, z + high)
        for f in ([p[0], p[1], q, r], [p[1], p[2], q], [p[2], p[3], r, q], [p[3], p[0], r]):
            k.quad(f, colour)
    else:
        r, q = (x[0] + s, y[0] + s, z + high), (x[0] + s, y[1] - s, z + high)
        for f in ([p[0], p[1], r], [p[1], p[2], q, r], [p[2], p[3], q], [p[3], p[0], r, q]):
            k.quad(f, colour)
    k.quad(p[::-1], colour)


def dome(k, x, y, z, r, high, colour=PALE, n=16, m=5):
    at = lambda i, j: (x + r * math.cos(math.pi / 2 * j / m) * math.cos(2 * math.pi * i / n), y + r * math.cos(math.pi / 2 * j / m) * math.sin(2 * math.pi * i / n), z + high * math.sin(math.pi / 2 * j / m))
    for j in range(m):
        for i in range(n):
            k.quad([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)] if j < m - 1 else [at(i, j), at(i + 1, j), (x, y, z + high)], colour)


def cross(k, x, y, z, s=1.0):
    slab(k, (x - 0.08 * s, x + 0.08 * s), (y - 0.1 * s, y + 0.1 * s), (z, z + 2 * s), STEEL)
    slab(k, (x - 0.08 * s, x + 0.08 * s), (y - 0.6 * s, y + 0.6 * s), (z + 1.2 * s, z + 1.4 * s), STEEL)


def lift_box(k, x, y, z, size=(5, 4, 3)):
    slab(k, (x - size[0] / 2, x + size[0] / 2), (y - size[1] / 2, y + size[1] / 2), (z, z + size[2]), PALE, ('-z',))


# ---- 1. types ----
def b_church(k):
    mass(k, (-20, 16), (-8, 8), 0, 9, 1, 8, 0, 0.32, sill=2.5, head=1.5, rim=0, skip='f')
    gable(k, (-20, 16), (-8, 8), 9, 5.5)
    for s in (1, -1):                                                        # lower side aisles
        y = sorted((s * 8, s * 11.5))
        mass(k, (-17, 12), y, 0, 4.6, 1, 7, 0, 0.3, sill=1.6, head=0.8, rim=0, skip='l' if s < 0 else 'r', colour=WARM)
    face = [(-9, 0), (9, 0), (9, 9.5), (6.6, 12.5), (4.2, 13.2), (0, 17), (-4.2, 13.2), (-6.6, 12.5), (-9, 9.5)]
    across(k, face, 'x', 16, 17.4, WALL)
    for y, w, h in ((0, 2.0, 5.2), (-5.6, 1.2, 3.8), (5.6, 1.2, 3.8)):         # doors with round tops
        arc = [(y + w * math.cos(t), h - w + w * math.sin(t)) for t in (math.pi * i / 6 for i in range(7))]
        k.quad([(17.48, u, z) for u, z in [(y - w, 0), (y + w, 0), *arc]], DARK)
    k.quad([(17.48, 1.7 * math.cos(t), 10 + 1.7 * math.sin(t)) for t in (2 * math.pi * i / 14 for i in range(14))], GLASS)
    cross(k, 16.7, 0, 17, 1.0)
    mass(k, (12.4, 17.6), (9.2, 14.4), 0, 22, 0, rim=0, colour=WALL)            # bell tower
    for z in (15.6, 20.8, 7.5):
        slab(k, (12.1, 17.9), (8.9, 14.7), (z, z + 0.4), PALE)
    for (x0, x1, y0, y1) in ((17.62, 17.62, 10.7, 12.9), (12.38, 12.38, 12.9, 10.7), (13.9, 16.1, 9.18, 9.18), (16.1, 13.9, 14.42, 14.42)):
        k.quad([(x0, y0, 16.6), (x1, y1, 16.6), (x1, y1, 20), (x0, y0, 20)], DARK)
    hip(k, (12.4, 17.6), (9.2, 14.4), 22, 4.5, 0.4)
    cross(k, 15, 11.8, 26.4, 0.7)
    slab(k, (17.4, 21), (-7, 7), (0, 0.5), PALE, ('-z',))


def b_chapel(k):
    mass(k, (-7, 7), (-4, 4), 0, 4.6, 1, 4, 0, 0.3, sill=1.4, head=0.8, rim=0, front=[(0, 3, 1, 0.24), (3.0, 3.0, 0, 0)][:1])
    gable(k, (-7, 7), (-4, 4), 4.6, 3.4, over=0.7)
    slab(k, (6.6, 7.4), (-1.1, 1.1), (7.6, 10.2), WALL)
    k.front(7.48, (-0.5, 0.5), (8.2, 9.5), DARK)
    cross(k, 7, 0, 10.2, 0.6)
    slab(k, (7, 10), (-2.4, 2.4), (3.3, 3.5), TILE)
    for y in (-2.1, 2.1):
        post(k, 9.7, y, 0, 3.3, 0.13)
    slab(k, (7, 10.4), (-2.8, 2.8), (0, 0.25), PALE, ('-z',))


def b_mosque(k):
    mass(k, (-12, 10), (-12, 12), 0, 8, 1, 7, 0, 0.4, sill=1.6, head=1.4)
    for i in range(7):                                                       # front arcade
        y = -10.5 + 3.5 * i
        post(k, 13.2, y - 1.75 if i else -12, 0, 4.4, 0.24)
        k.front(10.03, (y - 1.0, y + 1.0), (0, 3.6), DARK)
    post(k, 13.2, 12, 0, 4.4, 0.24)
    slab(k, (10, 13.6), (-12.3, 12.3), (4.4, 5.2), WALL)
    k.limb((-1, 0, 7.4), (-1, 0, 10.4), 7.2, 7.2, WALL, 20, '')
    dome(k, -1, 0, 10.4, 7.4, 7.0, '#c9d2ce', 20, 6)
    k.limb((-1, 0, 17.3), (-1, 0, 19.6), 0.18, 0.05, STEEL, 6)
    for y in (-13.6, 13.6):
        k.limb((8.6, y, 0), (8.6, y, 21), 1.35, 1.1, WALL, 12, '')
        k.limb((8.6, y, 17), (8.6, y, 17.7), 2.0, 2.0, PALE, 12)
        k.limb((8.6, y, 21), (8.6, y, 21.5), 1.6, 1.6, PALE, 12)
        dome(k, 8.6, y, 21.5, 1.25, 2.6, '#c9d2ce', 12, 3)
    for x in (-10, 8):
        for y in (-10, 10):
            dome(k, x, y, 7.4, 1.5, 1.8, '#c9d2ce', 8, 2)


def b_school(k):
    y, h, n = (-25, 25), 3.5, 9
    mass(k, (-5, 2.4), y, 0, 3 * h, 3, 1, 18, 0.55, rim=0, sill=1.0, head=0.7)
    for i in range(3):                                                       # open corridors along the front
        if i:
            slab(k, (2.4, 5), y, (i * h - 0.15, i * h + 0.15), PALE)
            slab(k, (4.85, 5), y, (i * h + 0.15, i * h + 1.1), WALL, ('-z',))
    for i in range(n + 1):
        slab(k, (4.6, 5), (-25 + i * 50 / n - 0.2, -25 + i * 50 / n + 0.2), (0, 3 * h), PALE, ('-z', '+z'))
    hip(k, (-5, 5), y, 3 * h, 2.6, 0.9)
    for s in (1, -1):                                                        # stair blocks at both ends
        mass(k, (-3, 3), sorted((s * 25, s * 28.5)), 0, 11.6, 3, 0, 1, 0.4, rim=0.4, colour=WARM, skip='l' if s < 0 else 'r')
    post(k, 12, 0, 0, 11, 0.07, STEEL, 6)
    slab(k, (11.2, 12.8), (-0.8, 0.8), (0, 0.5), PALE, ('-z',))


def b_university(k):
    mass(k, (-9, 7), (-30, 30), 0, 14, 3, 4, 15, 0.45, sill=1.1, head=0.8, skip='rl')
    mass(k, (-10, 9), (-9.5, 9.5), 0, 16.5, 3, 0, 0, colour=WALL, front=[(0, 4, 3, 0.4), (5.6, 9.4, 5, 0.4)], skip='')
    for s in (1, -1):
        mass(k, (-12, 10), sorted((s * 30, s * 40)), 0, 15, 3, 5, 3, 0.45, sill=1.1, head=0.8, colour=WARM)
    for i in range(6):
        k.limb((13, -8 + 3.2 * i, 1.2), (13, -8 + 3.2 * i, 12.2), 0.62, 0.5, WALL, 8, '')
    slab(k, (8.5, 14), (-9.5, 9.5), (12.2, 13.4), WALL)
    across(k, [(-10, 13.4), (10, 13.4), (0, 17.4)], 'x', 8, 14.2, WALL)
    for i in range(3):
        slab(k, (9, 17 - i * 1.0), (-11 + i * 0.4, 11 - i * 0.4), (i * 0.4, (i + 1) * 0.4), PALE, ('-z',))


def b_hospital(k):
    mass(k, (-22, 14), (-32, 32), 0, 9, 2, 6, 11, 0.6, colour=WARM)
    mass(k, (-16, 2), (-30, 30), 8.4, 31, 6, 1, 1, 0.92, sill=1.0, head=0.9)
    mass(k, (-20, 6), (-7, 7), 8.4, 34.5, 7, 5, 3, 0.55, colour=PALE)
    slab(k, (14, 24), (-9, 9), (4.4, 5.1), WALL)                              # drive-in entrance
    for x in (22.6,):
        for y in (-8, 0, 8):
            post(k, x, y, 0, 4.4, 0.3)
    k.limb((-7, 0, 34.0), (-7, 0, 35.2), 6.2, 6.2, GREY, 14, 'end')
    lift_box(k, -15, 18, 30.4, (5, 6, 3))
    lift_box(k, -8, -20, 30.4, (4, 8, 2))


def b_city_hall(k):
    mass(k, (-12, 10), (-32, 32), 0, 15, 3, 5, 18, 0.42, sill=1.2, head=0.9)
    mass(k, (-13, 13), (-11, 11), 0, 18, 3, 0, 0, front=[(0.8, 4.6, 3, 0.4)])
    for i in range(8):
        k.limb((15.4, -9.8 + 2.8 * i, 1.0), (15.4, -9.8 + 2.8 * i, 13), 0.55, 0.45, WALL, 8, '')
    slab(k, (12.5, 16.4), (-11, 11), (13, 15), WALL)
    for i in range(3):
        slab(k, (13, 21 - i * 1.4), (-12, 12), (i * 0.35, (i + 1) * 0.35), PALE, ('-z',))
    mass(k, (-4, 4), (-4, 4), 17.4, 34, 0, rim=0)
    for z in (22, 28.5, 33.6):
        slab(k, (-4.4, 4.4), (-4.4, 4.4), (z, z + 0.5), PALE)
    for turn in range(4):                                                    # blank clock faces
        c, s = round(math.cos(turn * math.pi / 2)), round(math.sin(turn * math.pi / 2))
        ring = [(4.06, 1.9 * math.cos(t), 25.5 + 1.9 * math.sin(t)) for t in (2 * math.pi * i / 14 for i in range(14))]
        k.quad([(x * c - y * s, x * s + y * c, z) for x, y, z in ring], GREY)
    hip(k, (-4, 4), (-4, 4), 34.1, 5, 0.2)
    k.limb((0, 0, 39), (0, 0, 43), 0.15, 0.05, STEEL, 6)


def b_market(k):
    x, y = (-20, 20), (-25, 25)
    slab(k, x, y, (0, 0.3), PALE, ('-z',))
    for i in range(6):
        for s in (-1, 1):
            slab(k, (s * 19.3 - 0.25, s * 19.3 + 0.25), (-24.3 + i * 9.72 - 0.25, -24.3 + i * 9.72 + 0.25), (0.3, 5), WALL, ('-z', '+z'))
    for i in range(1, 4):
        for s in (-1, 1):
            slab(k, (-20 + i * 10 - 0.25, -20 + i * 10 + 0.25), (s * 24.3 - 0.25, s * 24.3 + 0.25), (0.3, 5), WALL, ('-z', '+z'))
    for s in (1, -1):                                                        # lower roofs, then a raised middle for light and air
        a = [(s * 21.5, 4.6), (s * 7, 8.2)]
        across(k, a if s < 0 else a[::-1], 'y', -26.5, 26.5, TILE, thick=0.3)
        wall(k, *(((s * 7, -24), (s * 7, 24)) if s > 0 else ((s * 7, 24), (s * 7, -24))), 7.9, 10, [(8.4, 9.6, 10, 0.8)])
    gable(k, (-7, 7), (-24, 24), 10, 2.4, 'y', 1.2)
    for i in range(5):                                                       # stalls
        for x0 in (-15, -5, 5, 15):
            slab(k, (x0 - 2.4, x0 + 2.4), (-20 + i * 10 - 1.1, -20 + i * 10 + 1.1), (0.3, 1.3), (WARM, GREY)[(i + x0 // 5) % 2], ('-z',))


def b_mall(k):
    mass(k, (-45, 32), (-70, 70), 0, 20, 0, rim=1.2, thick=0.6)
    mass(k, (32, 40), (-58, -16), 0, 17, 0, rim=1.0, colour=WARM, front=[(0, 4.2, 6, 0.8)])
    mass(k, (32, 40), (16, 58), 0, 17, 0, rim=1.0, colour=WARM, front=[(0, 4.2, 6, 0.8)])
    n = 10                                                                   # curved glass entrance
    for i in range(n):
        p, q = [(32 + 13 * math.sin(math.pi * v / n), -16 + 32 * v / n) for v in (i, i + 1)]
        wall(k, p, q, 0, 21, [(0.4, 5.6, 1, 0.94), (6.4, 12.6, 1, 0.94), (13.4, 19.4, 1, 0.94)])
        k.quad([(*p, 21), (*q, 21), (31, 0, 22)], ROOF)
    slab(k, (40, 47), (-20, 20), (5.6, 6.3), WALL)
    mass(k, (-40, -6), (-60, 60), 18.8, 24, 1, 1, 1, 0.96, sill=0.9, head=1.4, colour=PALE)   # parking on the roof
    for y in (-50, -36, 36, 50):
        lift_box(k, 12, y, 19, (9, 7, 2.6))
    across(k, [(-6, 19), (6, 19), (0, 23.4)], 'x', -4, 30, GLASS, WALL)        # glass roof over the hall
    slab(k, (39.9, 40.3), (-52, -30), (8, 13.5), GREY)                         # blank boards
    slab(k, (39.9, 40.3), (30, 52), (8, 13.5), GREY)


def b_supermarket(k):
    mass(k, (-20, 14), (-25, 25), 0, 9, 1, 0, 0, front=[(0, 3.8, 11, 0.88)])
    slab(k, (14, 18.5), (-25, 25), (4.2, 4.7), PALE)
    for i in range(6):
        post(k, 17.8, -23 + 9.2 * i, 0, 4.2, 0.18)
    slab(k, (13.8, 14.8), (-9, 9), (5.4, 10.6), WARM)
    k.front(14.83, (-7.6, 7.6), (6.4, 9.6), GREY)
    for y in (-15, -4, 7, 18):
        lift_box(k, -8, y, 8.4, (4, 3, 1.6))
    mass(k, (-24, -20), (-14, 6), 0, 5, 1, 0, 3, 0.7, sill=0, head=1.2, rim=0.3, colour=PALE, skip='f', glass=GREY)


def b_petrol(k):
    slab(k, (-2, 14), (-13, 13), (5.2, 6.3), WALL)
    slab(k, (-2.1, 14.1), (-13.1, 13.1), (5.5, 5.75), GREY)
    for y in (-8, 0, 8):
        for x in (2, 10):
            slab(k, (x - 0.25, x + 0.25), (y - 0.25, y + 0.25), (0, 5.2), PALE, ('-z', '+z'))
        slab(k, (0.8, 11.2), (y - 0.7, y + 0.7), (0, 0.18), GREY, ('-z',))
        for x in (4.4, 7.6):
            slab(k, (x - 0.45, x + 0.45), (y - 0.3, y + 0.3), (0.18, 2.0), WALL, ('-z',))
            k.quad([(x - 0.3, y - 0.32, 1.2), (x + 0.3, y - 0.32, 1.2), (x + 0.3, y - 0.32, 1.7), (x - 0.3, y - 0.32, 1.7)], GLASS)
            k.quad([(x + 0.3, y + 0.32, 1.2), (x - 0.3, y + 0.32, 1.2), (x - 0.3, y + 0.32, 1.7), (x + 0.3, y + 0.32, 1.7)], GLASS)
    mass(k, (-14, -7), (-9, 9), 0, 4.4, 1, 0, 0, front=[(0.2, 3, 6, 0.9)], rim=0.5)
    slab(k, (-7, -5.4), (-9, 9), (3.2, 3.45), PALE)
    slab(k, (16.4, 16.9), (9, 11.4), (0, 7.5), WALL, ('-z',))                  # blank price board
    k.front(16.93, (9.3, 11.1), (3, 7), GREY)


def b_court(k):
    slab(k, (-16, 16), (-10, 10), (0, 0.15), '#cfcac0', ('-z',))
    for a, b in (((-14, 14), (-7.6, -7.5)), ((-14, 14), (7.5, 7.6)), ((-14.05, -13.95), (-7.6, 7.6)), ((13.95, 14.05), (-7.6, 7.6)), ((-0.05, 0.05), (-7.6, 7.6))):
        k.quad([(a[0], b[0], 0.2), (a[1], b[0], 0.2), (a[1], b[1], 0.2), (a[0], b[1], 0.2)], WALL)
    curve = [(11.5 * math.cos(t), 6.2 + 4.0 * math.sin(t)) for t in (math.pi - math.pi * i / 10 for i in range(11))]
    across(k, curve, 'x', -17, 17, TILE, thick=0.25)
    for i in range(6):
        x = -15.5 + 6.2 * i
        for s in (1, -1):
            slab(k, (x - 0.2, x + 0.2), sorted((s * 10.4, s * 10.9)), (0, 6.6), WALL, ('-z', '+z'))
        slab(k, (x - 0.1, x + 0.1), (-10.4, 10.4), (6.1, 6.4), STEEL)
        for y in (-5.2, 0, 5.2):
            k.limb((x, y, 6.4), (x, y, 6.0 + 4.0 * math.sqrt(1 - (y / 11.5) ** 2)), 0.07, 0.07, STEEL, 4, '')
    for s in (1, -1):
        k.limb((s * 14.8, 0, 0), (s * 14.8, 0, 3.4), 0.12, 0.12, STEEL, 6, '')
        slab(k, tuple(sorted((s * 13.5, s * 13.6))), (-0.9, 0.9), (2.9, 4.0), WALL)
        slab(k, tuple(sorted((s * 13.6, s * 14.9))), (-0.06, 0.06), (3.3, 3.45), STEEL)
        slab(k, tuple(sorted((s * 13.05, s * 13.5))), (-0.23, 0.23), (3.05, 3.1), '#b0643c')
    for i in range(3):
        slab(k, (-12, 12), (8.3 + i * 0.7, 9.0 + i * 0.7), (0.15, 0.55 + i * 0.4), PALE, ('-z',))


def b_arena(k):
    n, A, B = 32, 48, 40
    ring = lambda s, z: [(A * s * math.cos(2 * math.pi * i / n), B * s * math.sin(2 * math.pi * i / n), z) for i in range(n + 1)]
    low, mid, top, eave = ring(0.93, 0), ring(0.93, 5), ring(1.0, 17), ring(1.05, 18)
    for i in range(n):
        wall(k, low[i][:2], low[i + 1][:2], 0, 5, [(0.3, 3.8, 1, 0.8)])
        k.quad([mid[i], mid[i + 1], top[i + 1], top[i]], WALL if i % 2 else PALE)
        k.quad([top[i], top[i + 1], eave[i + 1], eave[i]], GREY)
    steps = [eave] + [ring(1.05 * math.cos(math.pi / 2 * j / 5), 18 + 11 * math.sin(math.pi / 2 * j / 5)) for j in range(1, 5)]
    for j, (a, b) in enumerate(zip(steps, steps[1:])):
        for i in range(n):
            k.quad([a[i], a[i + 1], b[i + 1], b[i]], ROOF if (i // 2) % 2 else WARM)
    for i in range(n):
        k.quad([steps[-1][i], steps[-1][i + 1], (0, 0, 29)], WALL)
    slab(k, (42, 56), (-11, 11), (5.2, 6), WALL)
    for y in (-10, -3.3, 3.3, 10):
        post(k, 55, y, 0, 5.2, 0.3)


def b_parking(k):
    for i in range(6):
        z = i * 3.1
        slab(k, (-16, 16), (-26, 26), (z, z + 0.3), PALE, ('-z',) if not i else ())
        if i:
            for a, b in (((15.8, 16), (-26, 26)), ((-16, -15.8), (-26, 26)), ((-15.8, 15.8), (-26, -25.8)), ((-15.8, 15.8), (25.8, 26))):
                slab(k, a, b, (z - 0.35, z + 1.05), WALL)
    for x in (-15, -5, 5, 15):
        for j in range(6):
            slab(k, (x - 0.3, x + 0.3), (-25 + 10 * j - 0.3, -25 + 10 * j + 0.3), (0, 15.5), GREY, ('-z', '+z'))
    slab(k, (-7, 7), (-7, 7), (0.3, 15.5), DARK, ('-z', '+z'))                 # solid core, so you cannot see straight through
    for y in (-30, 26):
        mass(k, (4, 12), (y, y + 4), 0, 19, 5, 0, 1, 0.5, rim=0.4, colour=WARM)
    for y in (-18, -9, 10, 19):
        slab(k, (-11, -6.6), (y - 0.95, y + 0.95), (15.8, 17.1), (GREY, WALL, DARK, PALE)[int(y) % 4], ('-z',))


def b_warehouse(k):
    mass(k, (-15, 15), (-30, 30), 0, 9, 0, rim=0, front=[(0, 5, 5, 0.42)], glass=GREY)
    gable(k, (-15, 15), (-30, 30), 9, 3.2, 'y', 0.6, ROOF)
    slab(k, (15, 18.5), (-29, 29), (5.5, 5.75), PALE)
    slab(k, (15, 17), (-29, 29), (0, 1.1), PALE, ('-z',))
    for i in range(6):
        slab(k, (-1.4, 1.4), (-25 + 10 * i - 1, -25 + 10 * i + 1), (11.9, 13.1), GREY, ('-z',))
    for s in (1, -1):
        for i in range(5):
            y0 = s * 30.04
            x = -12 + 6 * i
            q = [(x - 1.6, y0, 6), (x + 1.6, y0, 6), (x + 1.6, y0, 7.4), (x - 1.6, y0, 7.4)]
            k.quad(q if s < 0 else [q[1], q[0], q[3], q[2]], GLASS)
    mass(k, (15, 21), (30, 42), 0, 7, 2, 2, 4, 0.6, colour=WARM, skip='')


def b_factory(k):
    mass(k, (-22, 20), (-30, 30), 0, 8, 1, 7, 10, 0.6, sill=4.2, head=1.2, rim=0)
    for i in range(6):                                                       # sawtooth roof: upright glass, sloping sheet
        y = -30 + 10 * i
        across(k, [(y, 8), (y + 10, 8), (y, 12.2)], 'x', -22, 20, ROOF, WALL)
        k.quad([(-21, y - 0.05, 8.8), (19, y - 0.05, 8.8), (19, y - 0.05, 11.8), (-21, y - 0.05, 11.8)], GLASS)
    for y in (-14, 6):
        k.front(20.05, (y - 2.6, y + 2.6), (0, 4.0), GREY)
    k.limb((-26, 20, 0), (-26, 20, 30), 1.7, 1.15, WARM, 14, 'end')
    k.limb((-26, 20, 27), (-26, 20, 27.8), 1.32, 1.3, GREY, 14, '')
    for y in (-18, -8):
        k.limb((-26.5, y, 0), (-26.5, y, 11), 3.2, 3.2, PALE, 14, 'end')
    mass(k, (20, 29), (18, 30), 0, 8, 2, 3, 4, 0.7, colour=WARM, skip='b')


def b_bus_terminal(k):
    mass(k, (-22, -8), (-32, 32), 0, 9, 2, 3, 14, 0.75)
    slab(k, (-8, 22), (-34, 34), (6.6, 7.3), WALL)                            # wide roof over the bays
    slab(k, (-6, 20), (-32, 32), (7.3, 7.9), ROOF, ('-z',))
    for y in (-28, -14, 0, 14, 28):
        for x in (0, 16):
            k.limb((x, y, 0.2), (x, y, 5.0), 0.35, 0.35, PALE, 8, '')
            for dx, dy in ((2.4, 0), (-2.4, 0), (0, 2.4), (0, -2.4)):
                k.limb((x, y, 4.6), (x + dx, y + dy, 6.6), 0.16, 0.12, PALE, 4, '')
        slab(k, (-4, 19), (y - 1.1, y + 1.1), (0, 0.22), GREY, ('-z',))
        slab(k, (4, 11), (y - 0.35, y + 0.35), (0.22, 0.75), TILE, ('-z',))
    mass(k, (-20, -10), (-7, 7), 8.4, 14, 1, 3, 4, 0.8, colour=WARM)


def b_station(k):
    """The track runs along X; stairs come down to both pavements."""
    L = 46
    for x in (-39, -23, -7, 9, 25, 39):
        k.limb((x, 0, 0), (x, 0, 6.6), 1.1, 1.1, PALE, 10, '')
        across(k, [(-3, 6.4), (3, 6.4), (9.6, 8), (-9.6, 8)], 'x', x - 1, x + 1, PALE)
    slab(k, (-L, L), (-10, 10), (8, 8.8), PALE)
    for s in (1, -1):
        slab(k, (-L, L), sorted((s * 3.6, s * 10)), (8.8, 9.9), WALL, ('-z',))   # platforms
        slab(k, (-L, L), sorted((s * 3.6, s * 3.9)), (9.9, 9.94), '#c9a94f', ('-z',))
        slab(k, (-L, L), sorted((s * 9.8, s * 10)), (9.9, 11.1), WALL, ('-z',))
        for y in (1.05, 2.5):
            slab(k, (-L - 6, L + 6), sorted((s * y - 0.06, s * y + 0.06)), (9.0, 9.16), DARK, ('-z',))
        for i in range(8):
            post(k, -L + 5 + i * (2 * L - 10) / 7, s * 8, 9.9, 14.2, 0.16, STEEL)
        for e in (1, -1):                                                    # stairs with a flat landing
            x = [e * v for v in (10, 14, 24, 27)]
            line = [(x[0], 9.9), (x[1], 9.9), (x[2], 0.0), (x[2] - e * 1.5, 0.0), (x[1] - e * 0.5, 8.6), (x[0], 8.6)]
            across(k, line, 'y', *sorted((s * 10, s * 13)), WALL)
        slab(k, (-14, 14), sorted((s * 10, s * 13)), (8.6, 9.9), WALL)
    slab(k, (-L - 6, L + 6), (-3.4, 3.4), (8.8, 9.0), GREY, ('-z',))
    curve = [(11 * math.cos(t), 13.2 + 3.6 * math.sin(t)) for t in (math.pi - math.pi * i / 8 for i in range(9))]
    across(k, curve, 'x', -L + 2, L - 2, ROOF, thick=0.3)


def b_station_short(k):
    """The same kind of station, 60 m long and 26 m wide. Railings instead of walls, thin platforms and slim pillars keep the road under it in sight."""
    L = 27
    for x in (-22, -7.5, 7.5, 22):
        k.limb((x, 0, 0), (x, 0, 6.9), 0.95, 0.95, PALE, 10, '')
        across(k, [(-2.4, 6.7), (2.4, 6.7), (9.6, 8.1), (-9.6, 8.1)], 'x', x - 0.8, x + 0.8, PALE)
    slab(k, (-L - 3, L + 3), (-3.5, 3.5), (8.1, 8.7), PALE)                   # track deck
    for y in (-2.5, -1.05, 1.05, 2.5):
        slab(k, (-L - 3, L + 3), (y - 0.06, y + 0.06), (8.7, 8.86), DARK, ('-z',))
    for s in (1, -1):
        slab(k, (-L, L), sorted((s * 3.7, s * 10)), (9.3, 9.75), WALL)
        slab(k, (-L, L), sorted((s * 3.7, s * 4.0)), (9.75, 9.79), '#c9a94f', ('-z',))
        for x in (-22, -7.5, 7.5, 22):
            slab(k, (x - 0.5, x + 0.5), sorted((s * 4.4, s * 9.4)), (8.1, 9.3), PALE, ('-z', '+z'))
        for z in (10.3, 10.85):                                              # railing, open at the stairs
            for a, b in ((-L, -9), (9, L)):
                k.limb((a, s * 9.9, z), (b, s * 9.9, z), 0.04, 0.04, STEEL, 3, '')
        for i in range(5):
            for e in (1, -1):
                post(k, e * (9 + i * 4.5), s * 9.9, 9.75, 10.85, 0.035, STEEL, 3)
        for i in range(6):
            post(k, -L + 4 + i * (2 * L - 8) / 5, s * 7.6, 9.75, 14.4, 0.13, STEEL)
        for e in (1, -1):
            x = [e * v for v in (8, 11, 22.5, 24.5)]
            line = [(x[0], 9.75), (x[1], 9.75), (x[2], 0), (x[2] - e * 0.75, 0), (x[1] - e * 0.3, 9.1), (x[0], 9.1)]
            across(k, line, 'y', *sorted((s * 10.4, s * 12.8)), WALL)
            for y in (10.45, 12.75):
                k.limb((x[1], s * y, 10.75), (x[2], s * y, 1.0), 0.04, 0.04, STEEL, 4, '')
                for t in (0, 0.5, 1):
                    u, z = x[1] + (x[2] - x[1]) * t, 9.75 * (1 - t)
                    post(k, u, s * y, z, z + 1.0, 0.03, STEEL, 3)
        slab(k, (-8, 8), sorted((s * 10, s * 13)), (9.3, 9.75), WALL)
        k.limb((-8, s * 12.9, 10.85), (8, s * 12.9, 10.85), 0.04, 0.04, STEEL, 4, '')
        for i in range(5):
            post(k, -8 + i * 4, s * 12.9, 9.75, 10.85, 0.035, STEEL, 3)
    curve = [(10.4 * math.cos(t), 13.6 + 2.6 * math.sin(t)) for t in (math.pi - math.pi * i / 8 for i in range(9))]
    across(k, curve[:4], 'x', -L + 1, L - 1, ROOF, thick=0.2)                 # two roof wings with a gap over the tracks
    across(k, curve[5:], 'x', -L + 1, L - 1, ROOF, thick=0.2)
    for i in range(6):
        x = -L + 4 + i * (2 * L - 8) / 5
        across(k, curve[2:7], 'x', x - 0.1, x + 0.1, STEEL, thick=0.18)


def b_fire_station(k):
    mass(k, (-9, 9), (-11, 11), 0, 8.4, 0, rim=0.7, front=[(0, 4.3, 3, 0.78), (5.4, 7.0, 6, 0.6)], glass='#a34a41')
    for i in range(6):                                                       # windows upstairs
        y = -11 + 22 / 6 * (i + 0.5)
        k.front(9.05, (y - 1.1, y + 1.1), (5.4, 7.0), GLASS)
    for y in (-7.33, 0, 7.33):
        k.front(9.05, (y - 2.5, y + 2.5), (2.5, 3.3), GLASS)
    slab(k, (9, 10.4), (-11, 11), (4.6, 4.9), PALE)
    mass(k, (-9, -4), (11, 16), 0, 17, 4, 1, 1, 0.35, rim=0.5, colour=WARM, first=2)
    mass(k, (-9, 6), (-17, -11), 0, 5, 1, 4, 2, 0.6, colour=WARM)
    slab(k, (9, 16), (-10.5, 10.5), (0, 0.12), PALE, ('-z',))
    post(k, 13, 13.5, 0, 9, 0.06, STEEL)


def b_water_tower(k):
    feet, n = [(3.6 * math.cos(t), 3.6 * math.sin(t)) for t in (math.pi / 4 + math.pi / 3 * i for i in range(6))], 6
    for i, (x, y) in enumerate(feet):
        q = feet[(i + 1) % n]
        k.limb((x * 1.25, y * 1.25, 0), (x, y, 20), 0.26, 0.22, PALE, 6, '')
        for z, s in ((6.6, 1.167), (13.3, 1.083)):
            k.limb((x * s, y * s, z), (q[0] * s, q[1] * s, z), 0.12, 0.12, STEEL, 4, '')
        for z, w, s, t in ((0.3, 6.6, 1.245, 1.167), (6.6, 13.3, 1.167, 1.083), (13.3, 19.6, 1.083, 1.0)):
            k.limb((x * s, y * s, z), (q[0] * t, q[1] * t, w), 0.06, 0.06, STEEL, 3, '')
    k.limb((0, 0, 0), (0, 0, 19), 0.35, 0.35, STEEL, 8, '')
    k.limb((0, 0, 18.2), (0, 0, 20), 1.6, 5.2, PALE, 20, 'start')
    k.limb((0, 0, 20), (0, 0, 27), 5.2, 5.2, WALL, 20, '')
    k.limb((0, 0, 20), (0, 0, 20.25), 6.1, 6.1, GREY, 20)
    k.limb((0, 0, 27), (0, 0, 29.4), 5.4, 0.5, ROOF, 20)
    for i in range(10):
        t = 2 * math.pi * i / 10
        k.limb((6 * math.cos(t), 6 * math.sin(t), 20.2), (6 * math.cos(t), 6 * math.sin(t), 21.3), 0.04, 0.04, STEEL, 3, '')
    k.limb((5.35, 0, 0), (5.35, 0, 20), 0.12, 0.12, STEEL, 4, '')


def b_phone_mast(k):
    H, wide = 42, lambda z: 2.3 - 1.75 * z / 42
    corners = ((1, 1), (-1, 1), (-1, -1), (1, -1))
    for i, (a, b) in enumerate(corners):
        k.limb((a * wide(0), b * wide(0), 0), (a * wide(H), b * wide(H), H), 0.13, 0.09, STEEL, 5, '')
        c, d = corners[(i + 1) % 4]
        for j in range(9):
            z, w = H * (1 - (1 - j / 9) ** 1.0), H * (j + 1) / 9
            p, q = wide(z), wide(w)
            k.limb((a * p, b * p, z), (c * q, d * q, w), 0.05, 0.05, STEEL, 3, '')
            k.limb((c * p, d * p, z), (a * q, b * q, w), 0.05, 0.05, STEEL, 3, '')
            k.limb((a * q, b * q, w), (c * q, d * q, w), 0.05, 0.05, STEEL, 3, '')
    for z in (34, 39.5):
        k.limb((0, 0, z), (0, 0, z + 0.15), 2.0, 2.0, GREY, 10)
        for i in range(3):
            t = 2 * math.pi * i / 3 + 0.3
            for off in (-0.28, 0.28):
                x, y = 2.0 * math.cos(t + off), 2.0 * math.sin(t + off)
                k.limb((x, y, z - 0.4), (x, y, z + 2.0), 0.16, 0.16, WALL, 6)
    for z, t in ((29, 0.4), (26, 2.7)):
        r = wide(z) + 0.2
        k.limb((r * math.cos(t), r * math.sin(t), z), ((r + 0.5) * math.cos(t), (r + 0.5) * math.sin(t), z), 0.25, 0.7, WALL, 12)
    k.limb((0, 0, H), (0, 0, H + 3), 0.05, 0.02, STEEL, 4)
    mass(k, (-6.4, -3.4), (-1.6, 1.6), 0, 2.8, 0, rim=0.2, colour=WARM, front=[(0, 2.1, 1, 0.3)], glass=GREY)


def b_billboard(k):
    k.limb((0, 0, 0), (0, 0, 12.4), 0.75, 0.6, GREY, 14, '')
    k.limb((0, 0, 0), (0, 0, 0.6), 1.5, 1.5, PALE, 14, 'end')
    for s in (1, -1):
        slab(k, sorted((s * 1.0, s * 1.3)), (-9, 9), (12, 21), WALL)
        for y in (-8, -4, 0, 4, 8):
            slab(k, sorted((s * 0.72, s * 1.0)), (y - 0.12, y + 0.12), (12, 21), STEEL, ('+x' if s > 0 else '-x',))
        slab(k, sorted((s * 1.0, s * 2.3)), (-9, 9), (11.5, 11.6), STEEL)
        for y in (-7, -3.5, 0, 3.5, 7):
            k.limb((s * 1.2, y, 11.6), (s * 2.9, y, 11.9), 0.05, 0.05, STEEL, 4, '')
            slab(k, sorted((s * 2.7, s * 3.0)), (y - 0.35, y + 0.35), (11.8, 12.0), DARK)
    for z in (12.4, 16.5, 20.4):
        slab(k, (-0.72, 0.72), (-8.6, 8.6), (z - 0.18, z + 0.18), STEEL)
    for y in (-8, -4, 4, 8):
        k.limb((0, y, 12.4), (0, y, 20.4), 0.12, 0.12, STEEL, 4, '')


def b_substation(k):
    slab(k, (-14, 14), (-18, 18), (0, 0.1), '#d3d1cb', ('-z',))
    for y in (-14, -4, 6):                                                   # wire frames
        for x in (-9, 3):
            for s in (-1, 1):
                k.limb((x + s * 0.8, y, 0.1), (x, y, 9.4), 0.13, 0.11, STEEL, 5, '')
        slab(k, (-9.4, 3.4), (y - 0.2, y + 0.2), (9.1, 9.5), STEEL)
        for x in (-7, -3, 1):
            k.limb((x, y, 8.0), (x, y, 9.1), 0.12, 0.12, WARM, 6, 'start')
    for x in (-7, -3, 1):
        for a, b in ((-14, -4), (-4, 6)):
            k.limb((x, a, 8.0), (x, (a + b) / 2, 7.5), 0.03, 0.03, DARK, 3, '')
            k.limb((x, (a + b) / 2, 7.5), (x, b, 8.0), 0.03, 0.03, DARK, 3, '')
    for y in (-9, 1):                                                        # transformers
        slab(k, (6.4, 10.4), (y - 1.6, y + 1.6), (0.4, 3.6), GREY, ('-z',))
        slab(k, (6, 10.8), (y - 2, y + 2), (0.1, 0.4), PALE, ('-z',))
        for s in (1, -1):
            for i in range(4):
                slab(k, (6.8 + i * 0.95, 7.05 + i * 0.95), sorted((y + s * 1.6, y + s * 2.3)), (0.8, 3.2), STEEL)
        for x in (7.2, 8.4, 9.6):
            k.limb((x, y, 3.6), (x, y, 5.2), 0.2, 0.1, WARM, 8)
        k.limb((6.6, y - 1.2, 4.2), (6.6, y + 1.2, 4.2), 0.45, 0.45, GREY, 10)
    mass(k, (-10, 2), (10.5, 16.5), 0.1, 4.4, 1, 4, 2, 0.35, sill=1.6, rim=0.4)
    for i in range(9):
        for x in (-14, 14):
            slab(k, (x - 0.05, x + 0.05), (-18 + i * 4.5 - 0.05, -18 + i * 4.5 + 0.05), (0.1, 2.5), STEEL, ('-z',))
    for x0, y0 in (((-14, 14), (-18.04, -17.96)), ((-14, 14), (17.96, 18.04)), ((-14.04, -13.96), (-18, 18)), ((13.96, 14.04), (-18, 18))):
        for z in (0.1, 2.3):
            slab(k, x0, y0, (z, z + (0.5 if z < 1 else 0.1)), PALE)


# ---- 2. homes and shops ----
def b_townhouses(k):
    for i in range(6):
        y0, step, c = -15 + 5 * i, 0.5 * (i % 2), (WALL, WARM, PALE)[i % 3]
        mass(k, (-6 - step, 4 - step), (y0, y0 + 5), 0, 7.4, 0, rim=0.5, colour=c, front=[(0, 2.4, 1, 0.5), (3.9, 5.9, 2, 0.6)], thick=0.2)
        slab(k, (4 - step, 5.2 - step), (y0 + 0.5, y0 + 4.5), (3.2, 3.4), PALE)
        slab(k, (5.1 - step, 5.2 - step), (y0 + 0.5, y0 + 4.5), (3.4, 4.2), c, ('-z',))
        slab(k, (4, 9), (y0 - 0.06, y0 + 0.06), (0, 1.6), WALL, ('-z',))
        slab(k, (8.9, 9.05), (y0 + 0.2, y0 + 3.4), (0.1, 1.5), STEEL)
        slab(k, (8.85, 9.1), (y0 + 3.4, y0 + 5), (0, 1.7), WALL, ('-z',))
        lift_box(k, -4 - step, y0 + 2.5, 7.0, (2.4, 2, 1.8))
    slab(k, (4, 9), (14.94, 15.06), (0, 1.6), WALL, ('-z',))


def b_house(k):
    slab(k, (-9, 9), (-7.5, 7.5), (0, 0.08), '#dcdbd4', ('-z',))
    mass(k, (-6.5, 2.5), (-5, 3.5), 0, 6.4, 2, 3, 3, 0.45, rim=0)
    hip(k, (-6.5, 2.5), (-5, 3.5), 6.4, 2.4, 0.8)
    mass(k, (-5, 1), (3.5, 6.3), 0, 3.4, 1, 2, 1, 0.5, rim=0.3, colour=WARM, skip='r')
    slab(k, (2.5, 6.5), (-5, 0), (3.0, 3.25), PALE)                             # roof over the car
    for y in (-4.8, -0.2):
        slab(k, (6.15, 6.4), (y - 0.12, y + 0.12), (0, 3.0), WALL, ('-z', '+z'))
    slab(k, (2.5, 3.7), (0.4, 3.2), (3.1, 3.3), PALE)
    slab(k, (3.6, 3.7), (0.4, 3.2), (3.3, 4.2), WALL, ('-z',))
    k.front(2.54, (0.9, 1.9), (0.1, 2.3), TILE)
    for x, y in (((-9, 9), (-7.5, -7.35)), ((-9, 9), (7.35, 7.5)), ((-9, -8.85), (-7.35, 7.35)), ((8.85, 9), (-1, 1.2)), ((8.85, 9), (2.4, 7.35)), ((8.85, 9), (-7.35, -5))):
        slab(k, x, y, (0, 1.9), WALL, ('-z',))
    for y0, y1 in ((-5, -1), (1.2, 2.4)):                                      # the gates
        n = 8 if y1 - y0 > 2 else 3
        for i in range(n):
            y = y0 + (y1 - y0) * (i + 0.5) / n
            slab(k, (8.9, 8.95), (y - 0.12, y + 0.12), (0.12, 1.8), STEEL)
    for x, y in ((5.5, 5.5), (-7.6, -6.2)):
        k.limb((x, y, 0), (x, y, 1.8), 0.1, 0.08, TILE, 5, '')
        k.ball((x, y, 2.8), (1.15, 1.05, 1.2), GREEN, 1)


def b_walkup(k):
    mass(k, (-6, 5), (-12, 12), 0, 10.4, 3, 3, 8, 0.45)
    for i in range(3):
        for y in (-9, -3.4, 3.4, 9):
            z = 0.1 + i * 3.23
            if i:
                slab(k, (5, 6.3), (y - 1.7, y + 1.7), (z - 0.12, z + 0.05), PALE)
                slab(k, (6.2, 6.3), (y - 1.7, y + 1.7), (z + 0.05, z + 1.0), WARM, ('-z',))
            k.front(5.05, (y - 0.5, y + 0.5), (z, z + 2.2), TILE)
    mass(k, (5, 7.6), (-1.5, 1.5), 0, 12.2, 0, rim=0.4, colour=WARM, front=[(0, 2.3, 1, 0.5), (3.6, 9.6, 1, 0.4)])
    for y in (-8, 7):
        k.limb((-3, y, 9.9), (-3, y, 11.9), 0.85, 0.85, GREY, 10, 'end')
    for y in (-10.5, -5.5, 5.5, 10.5):
        slab(k, (5, 5.5), (y - 0.4, y + 0.4), (5.0, 5.5), GREY)


def b_shophouse(k):
    mass(k, (-7, 7), (-3.2, 3.2), 0, 13.4, 3, 0, 3, 0.62, first=3.6, rim=0.8, front=[(0.1, 2.9, 2, 0.88)] + floors(3.6, 3, 3, 3, 0.62))
    across(k, [(7, 3.5), (8.9, 2.9), (8.9, 2.82), (7, 3.3)], 'y', -3.2, 3.2, '#a99f8f')
    k.front(7.05, (-2.9, 2.9), (3.55, 4.3), GREY)                               # blank shop board
    for i in range(1, 4):
        z = 3.6 + (i - 1) * 3 + 0.55
        slab(k, (7, 7.7), (-2.9, 2.9), (z, z + 0.12), PALE)
        slab(k, (7.62, 7.7), (-2.9, 2.9), (z + 0.12, z + 0.6), WALL, ('-z',))
    slab(k, (6.4, 7.3), (-3.3, 3.3), (13.2, 13.6), PALE)
    lift_box(k, -4, 0, 12.8, (4, 3.4, 2.6))
    k.limb((1.5, 1.4, 12.8), (1.5, 1.4, 14.8), 0.8, 0.8, GREY, 10, 'end')
    for y in (-1.6, 1.6):
        for z in (5.0, 8.0):
            slab(k, (-7.5, -7), (y - 0.45, y + 0.45), (z, z + 0.6), GREY)


def b_sari_sari(k):
    mass(k, (-2, 1.6), (-2.2, 2.2), 0, 2.7, 0, rim=0, front=[(1.0, 2.2, 1, 0.78)], glass=DARK)
    across(k, [(-2.6, 3.25), (3.0, 2.75), (3.0, 2.68), (-2.6, 3.15)], 'y', -2.6, 2.6, STEEL)
    slab(k, (1.6, 2.1), (-1.9, 1.9), (0.9, 1.0), TILE)
    for i in range(9):                                                       # bars over the counter
        y = -1.6 + 0.4 * i
        k.limb((1.68, y, 1.0), (1.68, y, 2.2), 0.018, 0.018, STEEL, 4, '')
    for y in (-2.4, 2.4):
        post(k, 2.8, y, 0, 2.7, 0.05, STEEL, 5)
    slab(k, (2.2, 2.6), (-1.6, 0.6), (0.4, 0.48), TILE)                          # bench
    for y in (-1.4, 0.4):
        slab(k, (2.25, 2.55), (y - 0.05, y + 0.05), (0, 0.4), TILE, ('-z',))
    for i, y in enumerate((-1.2, -0.4, 0.4, 1.2)):                              # goods inside the opening
        slab(k, (1.3, 1.58), (y - 0.28, y + 0.28), (1.0, 1.35 + 0.1 * (i % 2)), (WARM, '#a9b4ad', '#c0a79a', PALE)[i])
    k.front(1.65, (-2.0, 2.0), (2.28, 2.6), GREY)
    slab(k, (1.7, 2.3), (1.3, 2.0), (0, 0.75), '#a9b4ad', ('-z',))


def balconies(k, x, ys, z0, high, count, half=1.5, deep=1.3, step=1, colour=WALL):
    for i in range(0, count, step):
        z = z0 + high * i
        for y in ys:
            slab(k, sorted((x, x + deep)), (y - half, y + half), (z - 0.12, z + 0.95), colour, ('-x' if deep > 0 else '+x',))


def b_condo_mid(k):
    mass(k, (-10, 10), (-15, 15), 0, 6, 1, 4, 7, 0.8, first=0.6, colour=WARM, sill=0.4)
    mass(k, (-8, 8), (-13, 13), 5.4, 42, 11, 1, 5, 0.5, sill=0.7)
    balconies(k, 8, (-7.8, 7.8), 9.3, 3.27, 10)
    balconies(k, -8, (-7.8, 7.8), 9.3, 3.27, 10, deep=-1.3, step=2)
    slab(k, (7.9, 8.5), (-1.2, 1.2), (6, 42.8), PALE, ('-x', '-z'))              # upright fin
    lift_box(k, -1, 0, 41.3, (6, 8, 4))
    k.limb((-1, 8, 41.3), (-1, 8, 43.8), 1.3, 1.3, GREY, 10, 'end')
    slab(k, (10, 13), (-3.5, 3.5), (3.6, 4.0), WALL)


def b_condo_high(k):
    mass(k, (-17, 17), (-22, 22), 0, 17, 4, 1, 1, 0.94, first=1.0, colour=WARM, sill=1.3, head=0.4, full='rflb')
    H, n = 3.15, 31
    for y, hidden, outer in (((-12, -0.8), 'l', 'r'), ((0.8, 12), 'r', 'l')):
        mass(k, (-10, 10), y, 16.2, 16.2 + H * n + 1.2, n, 1, 1, 0.66, sill=1.0, rim=1.0, skip=hidden, full=outer + 'b')
    slab(k, (-8.5, 8.5), (-0.9, 0.9), (16.2, 16.2 + H * n + 4), PALE, ('-z',))
    balconies(k, 10, (-6.4, 6.4), 19.4, H * 7, 4, 2.2, 1.2)
    lift_box(k, 0, -6, 113, (8, 6, 4.5))
    lift_box(k, 0, 6, 113, (8, 6, 4.5))
    slab(k, (9, 15), (-14, 14), (16.4, 16.7), GREEN)                             # garden on the low block
    k.quad([(-15, -8, 16.6), (-11.5, -8, 16.6), (-11.5, 8, 16.6), (-15, 8, 16.6)], '#a9c3cc')
    slab(k, (17, 21), (-6, 6), (4.6, 5.1), WALL)


def b_office_glass(k):
    a, c = 17, 5                                                             # a tower with cut corners
    plan = [(-a + c, -a), (a - c, -a), (a, -a + c), (a, a - c), (a - c, a), (-a + c, a), (-a, a - c), (-a, -a + c)]
    rows = [(0.4, 6.4, 1, 0.97)] + [(8 + 4 * i + 0.75, 8 + 4 * i + 4, 1, 1.0) for i in range(29)]
    for i in range(8):
        wall(k, plan[i], plan[(i + 1) % 8], 0, 126.5, rows, PALE, '#8b9ba5')
    k.quad([(*p, 125.4) for p in plan], ROOF)
    for i in range(8):
        p, q = plan[i], plan[(i + 1) % 8]
        k.quad([(q[0], q[1], 125.4), (p[0], p[1], 125.4), (p[0], p[1], 126.5), (q[0], q[1], 126.5)], PALE)
    for s in (1, -1):                                                        # slim upright fins
        for v in (-8, 0, 8):
            slab(k, sorted((s * a, s * (a + 0.5))), (v - 0.12, v + 0.12), (7, 128), WALL, ('-x' if s > 0 else '+x', '-z'))
            slab(k, (v - 0.12, v + 0.12), sorted((s * a, s * (a + 0.5))), (7, 128), WALL, ('-y' if s > 0 else '+y', '-z'))
    lift_box(k, 0, 0, 125.4, (14, 14, 6))
    slab(k, (17, 23), (-8, 8), (6, 6.5), WALL)


def b_office_stepped(k):
    parts = (((-20, 20), (-24, 24), 0, 22, 5), ((-16, 16), (-19, 19), 21, 62, 10), ((-12, 12), (-14, 14), 61, 90, 7), ((-8, 8), (-9, 9), 89, 103, 3))
    for i, (x, y, z0, z1, n) in enumerate(parts):
        mass(k, x, y, z0, z1, n, 1, 1, 0.95, colour=(WARM, WALL)[i % 2], sill=1.3, head=0.5, rim=1.0, glass='#7d8b95')
        for s in (1, -1):                                                    # piers give the front its rhythm
            for v in range(-2, 3):
                p = v * (y[1] - 2) / 2.4
                slab(k, sorted((s * x[1], s * (x[1] + 0.6))), (p - 0.5, p + 0.5), (z0, z1), WALL, ('-x' if s > 0 else '+x', '-z'))
    lift_box(k, 0, 0, 102, (8, 8, 6))
    k.limb((0, 0, 108), (0, 0, 122), 0.5, 0.12, STEEL, 8)
    slab(k, (20, 25), (-7, 7), (5, 5.5), WALL)


# ---- 3. roof pieces ----
def r_water_tank(k):
    for x in (-0.8, 0.8):
        for y in (-0.8, 0.8):
            slab(k, (x - 0.07, x + 0.07), (y - 0.07, y + 0.07), (0, 1.4), STEEL, ('-z', '+z'))
    slab(k, (-1.1, 1.1), (-1.1, 1.1), (1.4, 1.5), GREY)
    k.limb((0, 0, 1.5), (0, 0, 3.3), 0.95, 0.95, PALE, 14, '')
    k.limb((0, 0, 3.3), (0, 0, 3.65), 0.98, 0.3, PALE, 14, 'end')
    k.limb((0, 0, 2.3), (0, 0, 2.4), 0.99, 0.99, GREY, 14, '')
    k.limb((0.99, 0, 0), (0.99, 0, 3.2), 0.04, 0.04, STEEL, 4, '')


def r_aircon(k):
    for i in range(3):
        y = -1.9 + 1.9 * i
        slab(k, (-0.8, 0.8), (y - 0.8, y + 0.8), (0.15, 1.5), PALE)
        k.limb((0, y, 1.5), (0, y, 1.62), 0.6, 0.6, GREY, 12, '')
        k.quad([(0.6 * math.cos(2 * math.pi * j / 12), y + 0.6 * math.sin(2 * math.pi * j / 12), 1.56) for j in range(12)], DARK)
        k.front(0.82, (y - 0.65, y + 0.65), (0.35, 1.3), GREY)
    for x in (-0.6, 0.6):
        slab(k, (x - 0.08, x + 0.08), (-2.8, 2.8), (0, 0.15), STEEL, ('-z',))


def r_lift_room(k):
    mass(k, (-2.5, 2.5), (-3, 3), 0, 3.4, 0, rim=0.4, front=[(0, 2.1, 3, 0.4)], glass=GREY)
    slab(k, (2.5, 3.5), (-1, 1), (2.3, 2.45), PALE)
    for s in (1, -1):
        q = [(-1, s * 3.03, 1.6), (1, s * 3.03, 1.6), (1, s * 3.03, 2.4), (-1, s * 3.03, 2.4)]
        k.quad(q if s < 0 else [q[1], q[0], q[3], q[2]], DARK)
    slab(k, (-1.6, 0.2), (-1.2, 1.2), (3.08, 4.0), GREY, ('-z',))


def r_solar(k):
    for i in range(3):
        x = -2.2 + 2.2 * i
        p = [(x + 0.8, -3, 0.35), (x + 0.8, 3, 0.35), (x - 0.8, 3, 1.05), (x - 0.8, -3, 1.05)]
        k.quad(p, WALL)
        k.quad([(a, b, z - 0.02) for a, b, z in p[::-1]], STEEL)
        for j in range(6):
            a, b = -2.95 + j * 0.985, -2.95 + j * 0.985 + 0.93
            k.quad([(x + 0.75, a, 0.41), (x + 0.75, b, 0.41), (x - 0.75, b, 1.07), (x - 0.75, a, 1.07)], '#3d4a5a')
        for y in (-2.6, 2.6):
            k.limb((x - 0.75, y, 0), (x - 0.75, y, 1.03), 0.04, 0.04, STEEL, 4, '')
            k.limb((x + 0.75, y, 0), (x + 0.75, y, 0.37), 0.04, 0.04, STEEL, 4, '')


def r_helipad(k):
    n = 20
    k.limb((0, 0, 0.9), (0, 0, 1.3), 8, 8, GREY, n)
    ring = lambda r: [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), 1.36) for i in range(n)]
    a, b = ring(6.6), ring(6.1)
    for i in range(n):
        j = (i + 1) % n
        k.quad([a[i], a[j], b[j], b[i]], WALL)
    for y0, y1, x0, x1 in ((-2, -1.3, -2.6, 2.6), (1.3, 2, -2.6, 2.6), (-1.3, 1.3, -0.35, 0.35)):
        k.quad([(x0, y0, 1.36), (x1, y0, 1.36), (x1, y1, 1.36), (x0, y1, 1.36)], WALL)
    for i in range(6):
        t = 2 * math.pi * i / 6
        k.limb((6 * math.cos(t), 6 * math.sin(t), 0), (6 * math.cos(t), 6 * math.sin(t), 0.9), 0.2, 0.2, PALE, 4, '')


def r_garden(k):
    slab(k, (-4, 4), (-5, 5), (0, 0.12), '#cfc8bb', ('-z',))
    for x, y in (((-3.8, -2.4), (-4.8, 4.8)), ((2.4, 3.8), (-4.8, 0.4)), ((2.4, 3.8), (2.2, 4.8))):
        slab(k, x, y, (0.12, 0.6), PALE, ('-z',))
        slab(k, (x[0] + 0.15, x[1] - 0.15), (y[0] + 0.15, y[1] - 0.15), (0.6, 0.85), GREEN, ('-z',))
    for x, y, s in ((-3.1, -3, 0.9), (-3.1, 2.4, 1.05), (3.1, -2.6, 0.95)):
        k.limb((x, y, 0.8), (x, y, 1.9), 0.06, 0.05, TILE, 4, '')
        k.ball((x, y, 2.3), (s, s * 0.9, s * 0.85), '#8fa084', 1)
    slab(k, (-0.9, 0.9), (-0.25, 0.25), (0.45, 0.55), TILE)
    for x in (-0.7, 0.7):
        slab(k, (x - 0.06, x + 0.06), (-0.2, 0.2), (0.12, 0.45), STEEL, ('-z', '+z'))


def r_dish(k):
    k.limb((0, 0, 0), (0, 0, 0.12), 0.5, 0.5, GREY, 8, 'end')
    k.limb((-0.15, 0, 0.1), (-0.15, 0, 1.25), 0.06, 0.06, STEEL, 6, '')
    way, up = (math.cos(0.7), 0, math.sin(0.7)), (-math.sin(0.7), 0, math.cos(0.7))
    at = lambda r, d, i, n=14: tuple(c + way[j] * d + up[j] * r * math.cos(2 * math.pi * i / n) + (r * math.sin(2 * math.pi * i / n) if j == 1 else 0) for j, c in enumerate((-0.1, 0, 1.35)))
    for r0, d0, r1, d1 in ((0, 0, 0.55, 0.08), (0.55, 0.08, 1.0, 0.27)):
        for i in range(14):
            q = [at(r0, d0, i), at(r1, d1, i), at(r1, d1, i + 1), at(r0, d0, i + 1)]
            q = q if r0 else q[:3]
            k.quad(q[::-1], WALL)
            k.quad([tuple(c - way[j] * 0.03 for j, c in enumerate(v)) for v in q], PALE)
    k.limb(at(0.98, 0.26, 7), at(0, 0.85, 0), 0.02, 0.02, STEEL, 3, '')
    k.limb(at(0, 0.78, 0), at(0, 0.95, 0), 0.06, 0.05, DARK, 6)


def r_laundry(k):
    for y in (-2.4, 2.4):
        k.limb((0, y, 0), (0, y, 2.0), 0.05, 0.05, STEEL, 5, 'end')
        slab(k, (-0.8, 0.8), (y - 0.04, y + 0.04), (1.86, 1.94), STEEL)
    for i, x in enumerate((-0.7, 0, 0.7)):
        k.limb((x, -2.4, 1.92), (x, 2.4, 1.92), 0.012, 0.012, DARK, 3, '')
        y = -2.1 + 0.25 * i
        for j, (w, h) in enumerate(((0.7, 0.8), (0.5, 0.65), (1.1, 1.2), (0.5, 0.6), (0.65, 0.95))):
            c = (WALL, '#a7b3bd', WARM, '#b9a59b', '#aeb6a6')[(i * 2 + j) % 5]
            if y + w < 2.3:
                p = [(x, y, 1.92 - h), (x, y + w, 1.92 - h), (x, y + w, 1.92), (x, y, 1.92)]
                k.quad([(a + 0.012, b, z) for a, b, z in p], c)
                k.quad([(a - 0.012, b, z) for a, b, z in p][::-1], c)
            y += w + 0.12


TYPES = [b_church, b_chapel, b_mosque, b_school, b_university, b_hospital, b_city_hall, b_market, b_mall, b_supermarket, b_petrol, b_court,
         b_arena, b_parking, b_warehouse, b_factory, b_bus_terminal, b_station, b_station_short, b_fire_station, b_water_tower, b_phone_mast, b_billboard, b_substation]
HOMES = [b_townhouses, b_house, b_walkup, b_shophouse, b_sari_sari, b_condo_mid, b_condo_high, b_office_glass, b_office_stepped]
ROOFTOP = [r_water_tank, r_aircon, r_lift_room, r_solar, r_helipad, r_garden, r_dish, r_laundry]
ALL = TYPES + HOMES + ROOFTOP
