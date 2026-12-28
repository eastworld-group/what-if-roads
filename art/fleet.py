"""The full set of vehicles in the architectural style: true proportions, quiet colours.

All shapes are our own and generic. No real brand's body, grille, badge or sign was copied.
Traffic keeps right, so bus doors and the tricycle's sidecar are on the right (-Y here).
Every function takes the kit and draws the full model or, when `k.far` is set, the light one.
"""
import math

from shell import AMBER, BLACK, BLUE, GLASS, GREY, LAMP, RED, RIM, SILVER, TAIL, TRIM, TYRE, WHITE, X, Y, Z, arch, car, coach

STEEL, CLOTH, SKIN, HAIR = '#9aa1a6', '#39424e', '#8f6246', '#2b2725'


# ---- 1. private ----
def hatchback(k):
    car(k, 3.65, 1.66, 1.5, 2.43, 0.72, 0.285, 0.8, 0.97, 0.84, 1.5, 0.5, 0.12, RED, deck=0.99, pillars=(2.02,), doors=(1.98, 2.75))


def sedan_compact(k):
    car(k, 4.32, 1.7, 1.47, 2.55, 0.82, 0.3, 0.76, 0.95, 1.08, 1.82, 1.12, 0.5, SILVER, deck=1.0, pillars=(2.28,), doors=(2.22, 3.1))


def sedan_midsize(k):
    car(k, 4.86, 1.83, 1.45, 2.82, 0.92, 0.33, 0.75, 0.95, 1.28, 2.12, 1.28, 0.52, BLACK, deck=1.0, pillars=(2.58,), doors=(2.52, 3.46))


def suv_compact(k):
    car(k, 4.25, 1.78, 1.65, 2.6, 0.84, 0.345, 0.97, 1.09, 0.98, 1.68, 0.48, 0.12, WHITE, deck=1.12, clear=0.21, clad=True, pillars=(2.25,), doors=(2.2, 3.05))
    rails(k, 0.25, -1.45, 0.56, 1.61)


def suv_large(k):
    car(k, 4.9, 1.91, 1.84, 2.82, 0.92, 0.39, 1.09, 1.19, 1.24, 1.88, 0.36, 0.1, BLUE, deck=1.21, clear=0.24, clad=True, pillars=(2.55, 3.85), doors=(2.5, 3.42), upright=True)
    rails(k, 0.35, -1.95, 0.7, 1.79)


def rails(k, a, b, y, z):
    for s in (1, -1):
        k.bar((a, s * y, z + 0.05), (b, s * y, z + 0.05), 0.018, TRIM, 4, 'both')
        for x in (a, b):
            k.bar((x, s * y, z - 0.03), (x, s * y, z + 0.05), 0.018, TRIM, 4)


def pickup(k):
    car(k, 5.3, 1.86, 1.8, 3.1, 0.92, 0.385, 1.08, 1.16, 1.24, 1.86, 2.0, 1.72, GREY, deck=1.16, clear=0.25, clad=True, pillars=(2.52,), doors=(2.48, 3.3), upright=True, floor=True)
    for s in (1, -1):                                                       # the load bed's sides
        k.block((-2.6, -0.98), span(s, 0.79, 0.86), (1.1, 1.27), GREY, 0.02, drop=('-z',))
    k.block((-2.61, -2.52), (-0.84, 0.84), (1.1, 1.27), GREY, 0.02, drop=('-z',))
    k.block((-1.0, -0.9), (-0.84, 0.84), (1.1, 1.24), GREY, 0.015, drop=('-z',))


def van(k):
    car(k, 4.95, 1.86, 1.92, 3.0, 0.94, 0.335, 1.0, 1.12, 0.82, 1.62, 0.36, 0.1, SILVER, deck=1.14, clear=0.17, pillars=(2.0, 3.45), doors=(1.95, 3.0), upright=True)


def minivan(k):
    car(k, 4.4, 1.73, 1.69, 2.75, 0.84, 0.305, 0.88, 1.03, 0.82, 1.62, 0.42, 0.12, WHITE, deck=1.06, pillars=(2.1, 3.3), doors=(2.05, 2.95))


# ---- 2. public ----
def span(s, a, b):
    return tuple(sorted((s * a, s * b)))


def taxi(k):
    car(k, 4.32, 1.7, 1.47, 2.55, 0.82, 0.3, 0.76, 0.95, 1.08, 1.82, 1.12, 0.5, WHITE, deck=1.0, pillars=(2.28,), doors=(2.22, 3.1))
    k.block((-0.02, 0.14), (-0.3, 0.3), (1.44, 1.6), '#d9a52c', 0.03, drop=('-z',))   # blank roof sign


def uv_express(k):
    car(k, 5.25, 1.9, 2.08, 3.1, 0.98, 0.335, 1.08, 1.2, 0.5, 1.22, 0.24, 0.08, WHITE, deck=1.22, clear=0.18, pillars=(1.75, 2.95, 4.1), doors=(1.7, 2.9), upright=True)
    k.block((0.35, 1.0), (-0.45, 0.45), (2.04, 2.16), SILVER, 0.04, drop=('-z',))      # air conditioner


def jeepney(k):
    red, steel = '#a5322b', '#c2c8cb'
    F, half, low, r, xf, xr = 3.2, 0.97, 0.5, 0.37, 2.28, -1.95
    bays = [-3.02 + 0.62 * i for i in range(8)]                             # open window bays along the cabin
    side = [(-3.2, low), (1.42, low), (1.42, 1.3), (1.2, 2.0), (-3.2, 2.0)] if k.far else [(-3.2, low), *arch(xr, r, low, 0.06, 7), (1.42, low), (1.42, 1.3), (1.2, 2.0), (-3.2, 2.0)]

    def paint(c, n):
        flat = abs(n.y) > 0.6
        if n.z < -0.7 and c.z < low + 0.05:
            return TRIM
        if not k.far and not flat and math.hypot(c.x - xr, c.z - r) < r + 0.07:
            return TRIM
        if n.z > 0.9:
            return None
        if flat:
            if 1.3 < c.z < 1.88 and c.x < 1.12:
                return steel if not k.far and (min(abs(c.x - b) for b in bays) < 0.03 or c.x < -3.05) else GLASS
            if (1.23 < c.z < 1.3 and not k.far) or c.z > 1.88:
                return steel
            if 0.98 < c.z < 1.06:
                return WHITE
            return red
        if c.x > 0.9:
            return GLASS if 1.36 < c.z < 1.92 and 0.04 < abs(c.y) < 0.86 else steel
        return TRIM if not k.far and abs(c.y) < 0.42 and (0.6 < c.z < 1.9) else steel if c.z > 1.23 else red

    cuts = [Z(0.98), Z(1.06), Z(1.3), Z(1.88), X(1.12), Z(1.36), Z(1.92), Y(0.86), Y(-0.86)] if k.far else [Z(v) for v in (0.6, 0.98, 1.06, 1.23, 1.3, 1.36, 1.88, 1.92)] + [X(1.12), X(-3.05)] + [X(b + s * 0.03) for b in bays for s in (-1, 1)] + [Y(s * v) for s in (1, -1) for v in (0.04, 0.42, 0.86)]
    k.shell(side, half, paint, cuts)
    k.block((-3.34, 1.36), (-1.02, 1.02), (1.98, 2.14), '#d7dbdc', 0.05)      # roof, with a shallow second layer
    k.block((-3.1, 0.9), (-0.8, 0.8), (2.12, 2.2), '#c9cecf', 0.04, drop=('-z',))
    k.block((1.05, 1.3), (-0.7, 0.7), (2.12, 2.36), red, 0.03, drop=('-z',))   # blank route board

    nose = [(1.4, low + 0.06), (F - 0.28, low + 0.06), (F - 0.2, 1.08), (F - 0.3, 1.19), (1.4, 1.32)]

    def hood(c, n):
        if n.z < -0.6 or n.x < -0.6:
            return None
        if n.x > 0.6:
            if k.far:
                return TRIM
            return steel if abs(c.y) > 0.36 or not 0.66 < c.z < 1.02 or any(abs(c.y - b) < 0.014 for b in (-0.27, -0.18, -0.09, 0, 0.09, 0.18, 0.27)) else TRIM
        return steel

    bars = [] if k.far else [Y(b + s * 0.014) for b in (-0.27, -0.18, -0.09, 0, 0.09, 0.18, 0.27) for s in (-1, 1)] + [Y(0.36), Y(-0.36), Z(0.66), Z(1.02)]
    k.shell(nose, 0.5, hood, bars, lambda x, y, z: (x, y * (1 - 0.12 * max(0, (x - 1.4) / 1.6)), z - (0.05 * (abs(y) / 0.5) ** 3 if z > 1.05 else 0)))
    wing = [(1.42, 0.52), (1.72, 0.62), *[(xf + (r + 0.09) * math.cos(t), r + (r + 0.09) * math.sin(t)) for t in (math.pi * (0.86 - 0.1 * i) for i in range(8))], (F - 0.32, 0.5)]
    outer = [(x + (0.03 if x > xf else -0.03), z + 0.055) for x, z in wing[::-1]]
    for s in (1, -1):
        if k.far:
            k.block((1.45, F - 0.3), span(s, 0.46, 0.93), (0.5, 0.92), red)
        else:
            k.prism([*wing, *outer], span(s, 0.46, 0.94), red)
            k.block((F - 0.3, F - 0.26), span(s, 0.46, 0.9), (0.5, 0.86), red)
            k.limb((F - 0.42, s * 0.62, 1.0), (F - 0.2, s * 0.62, 1.0), 0.1, 0.115, steel, 10, 'start')
            k.limb((F - 0.2, s * 0.62, 1.0), (F - 0.185, s * 0.62, 1.0), 0.1, 0.095, LAMP, 10, 'end')
            k.back(-3.206, span(s, 0.62, 0.84), (0.74, 0.92), TAIL)
            k.bar((1.2, s * 0.97, 1.42), (1.38, s * 1.12, 1.56), 0.012, TRIM, 4)
            k.box((1.36, 1.4), span(s, 1.04, 1.2), (1.5, 1.72), TRIM, 0.01)
        k.tyre(xf, s * 0.8, r, 0.2, s)
        k.tyre(xr, s * 0.84, r, 0.24, s)
    k.block((F - 0.14, F), (-0.92, 0.92), (0.42, 0.56), steel, 0.02)
    k.block((-3.42, -3.15), (-0.45, 0.45), (0.46, 0.53), steel)
    for s in (1, -1):
        k.bar((2.7, s * 0.4, 0.5), (3.08, s * 0.4, 0.5), 0.035, TRIM, 5)


def jeepney_modern(k):
    coach(k, 6.9, 2.1, 2.72, (1.05, 5.0), 0.375, WHITE, low=0.32, belt=1.2, lintel=2.12, bays=5, doors=((1.75, 0.85),), skirt='#1f5c5a', rake=0.3, wide=0.24)
    k.block((-1.6, 0.3), (-0.6, 0.6), (2.68, 2.86), SILVER, 0.05, drop=('-z',))
    k.mirrors(3.12, 1.04, 1.72, (0.1, 0.16, 0.3))


def bus(k):
    coach(k, 12.0, 2.55, 3.12, (2.7, 8.75), 0.485, WHITE, low=0.32, belt=1.22, lintel=2.42, bays=8, doors=((0.62, 1.2), (5.4, 1.25)), stripe=BLUE, rake=0.14)
    k.block((-4.2, -1.6), (-0.85, 0.85), (3.08, 3.3), SILVER, 0.06, drop=('-z',))
    k.block((1.2, 2.6), (-0.7, 0.7), (3.08, 3.22), SILVER, 0.05, drop=('-z',))
    k.mirrors(5.85, 1.24, 2.0, (0.12, 0.2, 0.42))


def bus_provincial(k):
    coach(k, 12.0, 2.5, 3.52, (2.75, 8.9), 0.5, SILVER, low=0.34, belt=1.72, lintel=2.78, bays=7, doors=((0.62, 0.85),), stripe=RED, skirt=GREY, rake=0.34, glass_front=1.3)
    k.block((-2.6, 0.6), (-0.85, 0.85), (3.48, 3.68), WHITE, 0.06, drop=('-z',))
    k.mirrors(5.75, 1.22, 2.15, (0.12, 0.2, 0.42))


def bus_double(k):
    coach(k, 10.9, 2.52, 4.2, (2.6, 8.1), 0.485, WHITE, low=0.3, belt=1.18, lintel=2.02, bays=7, doors=((0.62, 1.15), (5.0, 1.2)), rake=0.16, decks=((2.62, 3.52),), skirt=RED)
    k.mirrors(5.3, 1.24, 1.9, (0.12, 0.2, 0.4))


# ---- people and two wheels ----
def rider(k, hip, hands, feet, shirt, helmet, knee_out=0.17, lean=0.16):
    x, y, z = hip
    visor = helmet != HAIR
    chest, neck = (x + lean * 0.75, y, z + 0.36), (x + lean, y, z + 0.5)
    k.tube([((x - 0.02, y, z - 0.08), 0.145, 0.12), ((x + 0.02, y, z + 0.06), 0.15, 0.115), (chest, 0.19, 0.125), ((neck[0], y, neck[2] - 0.03), 0.16, 0.085), (neck, 0.06, 0.06)], shirt)
    head = (neck[0] + 0.03, y, neck[2] + 0.15)
    k.helmet(head, (0.14, 0.12, 0.145) if visor else (0.105, 0.085, 0.125), helmet, GLASS if visor else SKIN)
    for s in (1, -1):
        knee, foot = (x + 0.4, y + s * knee_out, z - 0.03), (feet[0], y + s * feet[1], feet[2])
        k.tube([((x + 0.02, y + s * 0.08, z - 0.01), 0.085, 0.085), ((x + 0.36, y + s * (knee_out - 0.01), z), 0.066, 0.068), (knee, 0.06, 0.062), ((foot[0] - 0.02, foot[1], foot[2] + 0.1), 0.045, 0.045)], CLOTH, 6)
        if k.far:
            continue
        hand, shoulder = (hands[0], y + s * hands[1], hands[2]), (neck[0] - 0.02, y + s * 0.17, neck[2] - 0.1)
        elbow = ((shoulder[0] + hand[0]) / 2 - 0.03, (shoulder[1] + hand[1]) / 2 + s * 0.05, (shoulder[2] + hand[2]) / 2 - 0.07)
        k.tube([(shoulder, 0.058, 0.058), (elbow, 0.045, 0.045), (hand, 0.032, 0.032)], lambda i: shirt if i == 0 else SKIN, 6)
        k.box((foot[0] - 0.09, foot[0] + 0.16), (foot[1] - 0.045, foot[1] + 0.045), (foot[2] - 0.0, foot[2] + 0.085), TRIM, 0.015)


def two(k, x, y, r, wide):
    for s in (1, -1):
        if s > 0 or not k.far:
            k.tyre(x, y, r, wide, s, n=14)
    if k.far:
        k.tyre(x, y, r, wide, -1)


def bike(k, y, paint):
    """An everyday small motorcycle with its frame, tank, engine and seat."""
    two(k, 0.64, y, 0.295, 0.085)
    two(k, -0.62, y, 0.295, 0.105)
    for s in (1, -1):
        k.bar((0.64, y + s * 0.075, 0.3), (0.38, y + s * 0.075, 0.96), 0.022, STEEL, 6)
        k.bar((-0.62, y + s * 0.085, 0.3), (-0.42, y + s * 0.1, 0.68), 0.022, STEEL, 6)
    k.tube([((-0.92, y, 0.8), 0.05, 0.03), ((-0.5, y, 0.76), 0.1, 0.07), ((-0.08, y, 0.72), 0.1, 0.08), ((0.12, y, 0.82), 0.13, 0.1), ((0.32, y, 0.88), 0.1, 0.08), ((0.4, y, 0.9), 0.05, 0.05)], paint)
    k.block((-0.72, 0.02), (y - 0.11, y + 0.11), (0.79, 0.86), TRIM, 0.025)
    if not k.far or not y:                                                  # hidden behind the sidecar
        k.block((-0.18, 0.2), (y - 0.13, y + 0.13), (0.3, 0.58), '#5d646a', 0.04)
    k.bar((0.37, y - 0.33, 1.02), (0.37, y + 0.33, 1.02), 0.016, TRIM, 5, 'both')
    if not k.far:
        k.bar((-0.72, y - 0.15, 0.34), (0.08, y - 0.15, 0.32), 0.04, STEEL, 8, 'both')
        k.limb((0.4, y, 0.86), (0.52, y, 0.86), 0.06, 0.085, TRIM, 8, 'start')
        k.limb((0.52, y, 0.86), (0.53, y, 0.86), 0.075, 0.07, LAMP, 8, 'end')
        k.box((-0.97, -0.92), (y - 0.06, y + 0.06), (0.76, 0.82), TAIL)
        k.tube([((0.93, y, 0.5), 0.05, 0.012), ((0.78, y, 0.63), 0.055, 0.012), ((0.56, y, 0.645), 0.055, 0.012)], paint, 6)


def motorcycle(k):
    bike(k, 0, BLACK)
    for s in (1, -1):
        k.bar((0.36, s * 0.24, 1.02), (0.33, s * 0.3, 1.2), 0.009, TRIM, 4)
        if not k.far:
            k.box((0.32, 0.345), span(s, 0.25, 0.36), (1.18, 1.25), TRIM, 0.008)
    rider(k, (-0.24, 0, 0.92), (0.35, 0.29, 1.05), (0.06, 0.18, 0.28), '#68727b', WHITE)


def delivery_rider(k):
    bike(k, 0, RED)
    k.block((-1.02, -0.52), (-0.25, 0.25), (0.88, 1.36), BLUE, 0.03)            # plain delivery box
    if not k.far:
        k.box((-1.03, -0.51), (-0.255, 0.255), (1.24, 1.27), WHITE)
    rider(k, (-0.2, 0, 0.92), (0.35, 0.29, 1.05), (0.06, 0.18, 0.28), BLUE, BLACK)


def scooter(k):
    two(k, 0.6, 0, 0.225, 0.095)
    two(k, -0.58, 0, 0.225, 0.11)
    for s in (1, -1):
        k.bar((0.6, s * 0.075, 0.23), (0.44, s * 0.06, 0.7), 0.022, STEEL, 6)
    body = lambda c, n: WHITE if n.z > -0.6 else TRIM
    k.shell([(-0.88, 0.66), (-0.78, 0.42), (-0.28, 0.3), (0.3, 0.27), (0.38, 0.35), (0.24, 0.37), (-0.16, 0.38), (-0.24, 0.7), (-0.8, 0.8)], 0.16, body, [] if k.far else [Y(0.1), Y(-0.1), X(-0.55)], lambda x, y, z: (x, y * (1 - 0.35 * max(0, (-x - 0.5) / 0.38)), z - 0.03 * (abs(y) / 0.16) ** 2))
    k.shell([(0.3, 0.3), (0.42, 0.3), (0.56, 0.62), (0.46, 0.96), (0.38, 0.98), (0.42, 0.62)], 0.17, body, [] if k.far else [Y(0.09), Y(-0.09), Z(0.62)], lambda x, y, z: (x - 0.1 * (abs(y) / 0.17) ** 2, y * (0.65 if z > 0.9 else 1), z))
    k.block((-0.76, -0.12), (-0.13, 0.13), (0.72, 0.82), TRIM, 0.03)
    k.bar((0.38, -0.32, 1.02), (0.38, 0.32, 1.02), 0.018, TRIM, 5, 'both')
    if not k.far:
        k.box((0.5, 0.54), (-0.07, 0.07), (0.76, 0.86), LAMP, 0.01)
        k.box((-0.9, -0.85), (-0.07, 0.07), (0.6, 0.68), TAIL)
    rider(k, (-0.32, 0, 0.88), (0.35, 0.28, 1.05), (0.12, 0.13, 0.38), '#a9adb0', RED, 0.15, 0.1)


def bicycle(k):
    hoop = 6 if k.far else 18
    for x in (0.52, -0.52):
        ring = lambda rad, y: [(x + rad * math.cos(2 * math.pi * i / hoop), y, 0.34 + rad * math.sin(2 * math.pi * i / hoop)) for i in range(hoop)]
        a, b, c = ring(0.34, 0), ring(0.305, 0.016), ring(0.305, -0.016)
        for i in range(hoop):
            j = (i + 1) % hoop
            k.quad([a[i], a[j], b[j], b[i]][::-1], TYRE)
            k.quad([a[i], a[j], c[j], c[i]], TYRE)
        if not k.far:
            for i in range(6):
                t = math.pi * i / 6
                k.limb((x + 0.3 * math.cos(t), 0, 0.34 + 0.3 * math.sin(t)), (x - 0.3 * math.cos(t), 0, 0.34 - 0.3 * math.sin(t)), 0.004, 0.004, STEEL, 3, '')
    f = BLUE
    seat, crank, neck = (-0.2, 0, 0.8), (-0.06, 0, 0.3), (0.36, 0, 0.82)
    for p, q in ((seat, crank), (crank, neck), ((-0.17, 0, 0.74), neck), ((-0.52, 0, 0.34), crank), ((-0.52, 0, 0.34), seat), (neck, (0.52, 0, 0.34)), (neck, (0.32, 0, 0.98))):
        if not k.far or p != crank and q[2] != 0.98:
            k.limb(p, q, 0.017, 0.017, f, 3 if k.far else 6, '')
    k.bar((0.36, -0.27, 0.99), (0.36, 0.27, 0.99), 0.013, TRIM, 5, 'both')
    k.block((-0.34, -0.08), (-0.065, 0.065), (0.86, 0.91), TRIM, 0.02)
    rider(k, (-0.2, 0, 0.98), (0.36, 0.25, 1.01), (0.02, 0.1, 0.22), '#c5c9cb', WHITE, 0.11, 0.24)


def tricycle(k):
    y, body = 0.5, '#2f5d52'                                                  # one strong but quiet colour
    bike(k, y, body)
    rider(k, (-0.24, y, 0.92), (0.35, 0.29, 1.05), (0.06, 0.18, 0.28), '#7a838a', BLACK)
    tub = [(-0.7, 0.32), (0.72, 0.42), (0.6, 0.95), (-0.7, 0.95)] if k.far else [(-0.7, 0.32), (0.52, 0.32), (0.74, 0.46), (0.78, 0.66), (0.7, 0.86), (0.58, 0.95), (-0.7, 0.95)]

    def paint(c, n):
        if n.z < -0.7:
            return TRIM
        if n.z > 0.9 and c.z > 0.9:
            return TRIM
        if abs(n.y) > 0.6 and 0.62 < c.z < 0.68:
            return STEEL
        return body

    k.shell(tub, 0.46, paint, [] if k.far else [Z(0.62), Z(0.68), Y(0.3), Y(-0.3)], lambda x, v, z: (x - (0.09 * (abs(v) / 0.46) ** 3 if x > 0.5 else 0), v * (0.95 if z < 0.4 else 1) - 0.47, z))
    if not k.far:
        k.block((-0.6, -0.16), (-0.86, -0.1), (0.95, 1.05), '#5b4038', 0.03, drop=('-z',))
        k.block((-0.68, -0.58), (-0.88, -0.08), (0.95, 1.42), '#5b4038', 0.03, drop=('-z',))
    glass = [(0.58, -0.87, 0.97), (0.58, -0.07, 0.97), (0.44, -0.07, 1.62), (0.44, -0.87, 1.62)]
    k.quad(glass, GLASS)
    if not k.far:
        k.quad([(x - 0.006, v, z) for x, v, z in glass][::-1], GLASS)
    for a, b in (((-0.68, 0.94), (-0.7, 1.74)), ((0.6, 0.94), (0.44, 1.74)))[:1 if k.far else 2]:
        for v in (-0.9,) if k.far else (-0.9, -0.04):
            k.limb((a[0], v, a[1]), (b[0], v, b[1]), 0.018, 0.018, STEEL, 3 if k.far else 6, '')
    k.bar((-0.7, 0.62, 0.8), (-0.74, 0.74, 1.74), 0.016, STEEL, 6)
    roof = lambda c, n: '#cfd4d5' if n.z > -0.5 else TRIM
    k.shell([(-0.9, 1.72), (0.8, 1.72), (0.55, 1.83), (-0.8, 1.83)] if k.far else [(-0.9, 1.72), (0.78, 1.72), (0.8, 1.75), (0.55, 1.83), (-0.8, 1.83), (-0.92, 1.76)], 0.86, roof, [] if k.far else [Y(0.55), Y(-0.55)], lambda x, v, z: (x, v - 0.1, z - 0.05 * (abs(v) / 0.86) ** 2))
    two(k, -0.28, -0.95 if k.far else -1.0, 0.25, 0.09)
    if not k.far:
        for v in (-0.72, -0.22):
            k.limb((0.7, v, 0.68), (0.775, v, 0.68), 0.06, 0.068, STEEL, 8, '')
            k.limb((0.775, v, 0.68), (0.785, v, 0.68), 0.06, 0.055, LAMP, 8, 'end')
            k.back(-0.705, (v - 0.05, v + 0.05), (0.78, 0.86), TAIL)
        for x in (-0.42, 0.2):
            k.limb((x, y - 0.05, 0.42), (x, 0.0, 0.42), 0.02, 0.02, TRIM, 5, '')
        k.tube([((-0.58, -1.0, 0.36), 0.06, 0.01), ((-0.46, -1.0, 0.5), 0.06, 0.01), ((-0.28, -1.0, 0.55), 0.06, 0.01), ((-0.1, -1.0, 0.5), 0.06, 0.01), ((0.02, -1.0, 0.36), 0.06, 0.01)], STEEL, 4)


def etrike(k):
    """A six-seat electric three-wheeler: one wheel in front, two behind, open sides."""
    low, body = 0.3, '#e3e6e5'
    side = [(-1.6, low), (0.7, low), (1.05, 0.42), (1.42, 0.55), (1.5, 0.78), (1.36, 0.98), (0.92, 1.06), (0.72, 0.62), (0.66, low + 0.14), (-1.55, low + 0.14)]
    paint = lambda c, n: TRIM if n.z < -0.6 else '#8c9498' if c.z < low + 0.15 else body
    k.shell(side, 0.68, paint, [] if k.far else [Y(0.45), Y(-0.45), Y(0.62), Y(-0.62), Z(0.78)], lambda x, y, z: (x - (0.2 * (abs(y) / 0.68) ** 2.4 if x > 1 else 0), y * (1 - 0.3 * max(0, (x - 0.7) / 0.8)), z))
    k.block((-1.6, -1.48), (-0.68, 0.68), (0.4, 1.12), body, 0.03)
    for x, w in ((-1.35, 1.24), (-0.35, 1.24), (0.32, 0.5))[:2 if k.far else 3]:   # benches
        k.block((x, x + 0.42), (-w / 2, w / 2), (0.44, 0.78), '#4b5257', 0.03, drop=('-z',))
        k.block((x - 0.06, x + 0.03), (-w / 2, w / 2), (0.74, 1.24), '#4b5257', 0.03, drop=('-z',))
    glass = [(1.0, -0.54, 1.03), (1.0, 0.54, 1.03), (0.72, 0.56, 1.72), (0.72, -0.56, 1.72)]
    k.quad(glass, GLASS)
    k.quad([(x - 0.006, y, z) for x, y, z in glass][::-1], GLASS)
    for s in (1, -1):
        for p, q in (((1.0, 1.0), (0.7, 1.78)), ((-1.54, 1.1), (-1.5, 1.78)), ((-0.42, 0.44), (-0.42, 1.78)))[:2 if k.far else 3]:
            k.limb((p[0], s * 0.62, p[1]), (q[0], s * 0.62, q[1]), 0.024, 0.024, '#8c9498', 3 if k.far else 6, '')
        k.tyre(-1.08, s * 0.66, 0.25, 0.14, s, n=14)
        if not k.far:
            k.limb((1.24, s * 0.34, 0.8), (1.36, s * 0.34, 0.8), 0.06, 0.066, LAMP, 8, 'end')
            k.back(-1.605, span(s, 0.46, 0.62), (0.78, 0.9), TAIL)
    k.shell([(-1.68, 1.76), (0.92, 1.76), (0.95, 1.8), (0.68, 1.89), (-1.56, 1.89), (-1.7, 1.81)], 0.74, lambda c, n: body if n.z > -0.5 else TRIM, [] if k.far else [Y(0.48), Y(-0.48)], lambda x, y, z: (x, y, z - 0.05 * (abs(y) / 0.74) ** 2))
    two(k, 1.12, 0, 0.25, 0.11)
    if not k.far:
        rider(k, (0.44, 0, 0.86), (0.8, 0.22, 1.12), (0.86, 0.13, 0.46), '#68727b', HAIR, 0.13, 0.05)
        k.bar((0.8, -0.24, 1.12), (0.8, 0.24, 1.12), 0.016, TRIM, 5, 'both')
        k.bar((0.8, 0, 1.12), (0.95, 0, 0.9), 0.025, TRIM, 5)


# ---- 3. work ----
def delivery_van(k):
    car(k, 5.4, 1.96, 2.3, 3.3, 0.96, 0.345, 1.1, 1.26, 0.72, 1.5, 0.14, 0.05, WHITE, deck=1.3, clear=0.2, doors=(1.75, 2.95), panel=1.72, upright=True, clad=True)


def cab(k, F, W, H, colour, xw, r, long=1.75, low=0.5, crew=False):
    """A plain cab that sits over its front wheels."""
    half, back = W / 2, F - long
    side = [(back, low), (F, low), (F, 1.35), (F - 0.2, H - 0.2), (F - 0.5, H), (back, H)] if k.far else [(back, low), *arch(xw, r, low, 0.09, 7), (F - 0.04, low), (F, low + 0.12), (F - 0.01, 1.35), (F - 0.17, H - 0.24), (F - 0.28, H - 0.06), (F - 0.5, H), (back + 0.08, H), (back, H - 0.08)]
    sill, head = 1.46, H - 0.34
    door = [F - 0.36, F - 1.5] + ([F - 2.6] if crew else [])

    def paint(c, n):
        flat = abs(n.y) > 0.6
        if n.z < -0.7 or (not flat and not k.far and math.hypot(c.x - xw, c.z - r) < r + 0.1):
            return TRIM
        if flat:
            if sill < c.z < head and (F - 1.38 < c.x < F - 0.42 or (crew and F - 2.5 < c.x < F - 1.6)):
                return GLASS
            return TRIM if not k.far and any(abs(c.x - d) < 0.008 for d in door) and c.z > low + 0.08 else colour
        if c.x > F - 0.35 and n.z < 0.8:
            if sill - 0.08 < c.z < head + 0.04 and abs(c.y) < half * 0.92:
                return GLASS
            if low + 0.2 < c.z < low + 0.42 and abs(c.y) > half * 0.6 and not k.far:
                return LAMP
            if not k.far and ((low + 0.55 < c.z < low + 0.72 and abs(c.y) < half * 0.7) or c.z < low + 0.14):
                return TRIM
        return colour

    cuts = [Z(sill), Z(head), Z(sill - 0.08), Z(head + 0.04), X(F - 0.42), X(F - 1.38)] + ([X(F - 1.6), X(F - 2.5)] if crew else [])
    if not k.far:
        cuts += [Z(low + v) for v in (0.08, 0.14, 0.2, 0.42, 0.55, 0.72)] + [Y(s * half * v) for s in (1, -1) for v in (0.6, 0.7, 0.92)] + [X(d + s * 0.008) for d in door for s in (-1, 1)]
    k.shell(side, half, paint, cuts, lambda x, y, z: (x - (0.1 * (abs(y) / half) ** 4 if x > F - 0.4 and not k.far else 0), y * (0.95 if z > H - 0.12 else 1), z - (0.04 * (abs(y) / half) ** 6 if z > H - 0.03 else 0)))
    k.pair(xw, half * 0.98, r, 0.27, n=14, spokes=False)
    if not k.far:
        for s in (1, -1):
            k.limb((F - 0.2, s * half * 0.98, H - 0.4), (F - 0.08, s * (half + 0.14), H - 0.45), 0.014, 0.014, TRIM, 4, '')
        k.mirrors(F - 0.08, half + 0.06, H - 0.92, (0.07, 0.16, 0.42))


def chassis(k, F, R, axles, half, r, high=0.98):
    k.block((R, F), (-0.42, 0.42), (high - 0.3, high), TRIM)
    for a in axles:
        k.pair(a, half * 0.98, r, 0.5, n=14, spokes=False)
    if not k.far:
        for s in (1, -1):
            k.back(R - 0.004, span(s, 0.24, 0.4), (high - 0.22, high - 0.06), TAIL)
            k.box((axles[0] + r + 0.25, F - 0.3), span(s, half - 0.3, half - 0.04), (0.5, 0.86), '#50575d', 0.03)   # fuel tank and side guard


def truck(k):
    cab(k, 3.6, 2.15, 2.62, WHITE, 2.72, 0.42)
    chassis(k, 1.7, -3.55, (-1.95,), 1.08, 0.42)
    k.block((-3.6, 1.7), (-1.12, 1.12), (0.98, 3.12), '#dfe2e2', 0.03)
    if not k.far:
        for x in [-3.6 + 0.66 * i for i in range(1, 8)]:
            for s in (1, -1):
                k.quad([(x, s * 1.123, 1.05), (x + 0.02, s * 1.123, 1.05), (x + 0.02, s * 1.123, 3.05), (x, s * 1.123, 3.05)][::-s], '#c3c8c9')
        k.back(-3.603, (-0.01, 0.01), (1.05, 3.05), TRIM)
        for y in (-0.35, 0.35):
            k.box((-3.64, -3.6), (y - 0.015, y + 0.015), (1.05, 3.05), STEEL, drop=('+x',))


def cement_mixer(k):
    cab(k, 4.2, 2.45, 2.85, WHITE, 3.0, 0.5, low=0.6)
    chassis(k, 2.4, -4.0, (-1.55, -2.85), 1.22, 0.5, 1.12)
    n = 14
    band = lambda i: '#8a9298' if i in (2, 5) else '#d5d9da'
    k.tube([((1.75, 0, 1.95), 0.55, 0.55), ((1.4, 0, 2.02), 0.95, 0.95), ((0.5, 0, 2.18), 1.14, 1.14), ((0.3, 0, 2.21), 1.15, 1.15), ((-1.0, 0, 2.44), 1.13, 1.13), ((-1.2, 0, 2.47), 1.1, 1.1), ((-2.9, 0, 2.79), 0.62, 0.62), ((-3.1, 0, 2.83), 0.5, 0.5)], band, n)
    k.block((1.7, 2.25), (-0.75, 0.75), (1.12, 2.3), GREY, 0.04)
    k.block((-3.3, -2.8), (-0.62, 0.62), (1.12, 2.1), GREY, 0.04)
    k.block((-3.75, -3.0), (-0.4, 0.4), (3.1, 3.5), GREY, 0.03, top=(-0.12, 0, -0.15))
    k.shell([(-4.45, 1.25), (-3.5, 2.2), (-3.42, 2.12), (-4.35, 1.18)], 0.26, lambda c, m: STEEL)


def dump_truck(k):
    cab(k, 3.75, 2.45, 2.8, RED, 2.65, 0.5, low=0.6)
    chassis(k, 1.9, -3.5, (-1.25, -2.55), 1.22, 0.5, 1.1)
    c = '#7d858a'
    for s in (1, -1):
        k.block((-3.75, 1.75), span(s, 1.12, 1.2), (1.2, 2.45), c, 0.015)
        if not k.far:
            for x in (-3.0, -2.1, -1.2, -0.3, 0.6, 1.4):
                k.box((x - 0.05, x + 0.05), span(s, 1.2, 1.26), (1.22, 2.42), c, 0.012, drop=('-y',) if s > 0 else ('+y',))
    k.block((-3.75, 1.75), (-1.14, 1.14), (1.12, 1.26), c)
    k.block((-3.78, -3.7), (-1.14, 1.14), (1.2, 2.35), c, 0.015)
    k.block((1.68, 1.76), (-1.14, 1.14), (1.2, 2.5), c, 0.015)
    k.block((1.7, 2.9), (-1.0, 1.0), (2.77, 2.85), c, 0.015)                  # guard over the cab
    load = [(-3.68, 1.9), (-2.4, 2.35), (-0.8, 2.5), (0.8, 2.3), (1.66, 1.95), (1.66, 1.3), (-3.68, 1.3)]
    k.shell(load, 1.1, lambda c, n: '#8d8274' if n.z > 0.2 else None, [] if k.far else [Y(0.5), Y(-0.5)], lambda x, y, z: (x, y, z - 0.35 * (abs(y) / 1.1) ** 2 if z > 1.5 else z))


def container_truck(k):
    cab(k, 8.1, 2.48, 3.1, WHITE, 6.85, 0.5, long=2.15, low=0.6)
    chassis(k, 6.0, 3.1, (3.75,), 1.23, 0.5, 1.1)
    for x in (-4.4, -5.7, -7.0):
        k.pair(x, 1.21, 0.5, 0.5, n=12, spokes=False)
    for s in (1, -1):
        k.block((-8.0, 4.4), span(s, 0.4, 0.52), (1.06, 1.32), TRIM)
    k.block((-1.9, -1.75), (-0.7, 0.7), (0.35, 1.1), TRIM)
    lines = [] if k.far else [-7.9 + 0.31 * i for i in range(40)]
    ribs = [X(v) for v in lines]
    box, dark = '#8a3b33', '#7b332c'
    k.shell([(-8.05, 1.34), (4.45, 1.34), (4.45, 3.93), (-8.05, 3.93)], 1.22, lambda c, n: box if k.far or abs(n.y) < 0.6 or not 1.5 < c.z < 3.8 or int((c.x + 7.9) / 0.31) % 2 else dark, [*ribs, *([] if k.far else [Z(1.5), Z(3.8)])])
    if not k.far:
        for y in (-0.62, -0.42, 0.42, 0.62):
            k.box((-8.1, -8.05), (y - 0.015, y + 0.015), (1.45, 3.85), STEEL, drop=('+x',))


def garbage_truck(k):
    green = '#46584f'
    cab(k, 3.85, 2.4, 2.75, WHITE, 2.8, 0.48, low=0.58)
    chassis(k, 2.0, -3.4, (-1.5, -2.75), 1.2, 0.48, 1.08)
    side = [(-2.75, 1.08), (1.9, 1.08), (1.9, 3.0), (1.75, 3.1), (-2.75, 3.1)]
    k.shell(side, 1.2, lambda c, n: green, [] if k.far else [Y(1.05), Y(-1.05)], lambda x, y, z: (x, y, z - (0.12 if abs(y) > 1.1 and z > 3 else 0)))
    tail = [(-2.8, 0.75), (-3.55, 0.75), (-4.1, 1.15), (-4.1, 1.6), (-3.55, 2.95), (-3.35, 3.05), (-2.8, 3.05)]
    k.shell(tail, 1.16, lambda c, n: TRIM if n.x < -0.5 and c.z > 1.5 and c.z < 2.45 and abs(c.y) < 0.95 else '#3b4a43', [] if k.far else [Z(1.55), Z(2.45), Y(0.95), Y(-0.95)])
    if not k.far:
        for x in (-2.0, -1.1, -0.2, 0.7, 1.55):
            for s in (1, -1):
                k.box((x - 0.05, x + 0.05), span(s, 1.2, 1.26), (1.12, 2.95), green, 0.012, drop=('-y',) if s > 0 else ('+y',))


def tanker(k):
    cab(k, 4.4, 2.45, 2.85, BLUE, 3.2, 0.5, low=0.6)
    chassis(k, 2.6, -4.3, (-1.9, -3.2), 1.22, 0.5, 1.12)
    k.tube([((2.42, 0, 2.05), 0.9, 0.62), ((2.3, 0, 2.05), 1.12, 0.82), ((1.1, 0, 2.05), 1.16, 0.86), ((1.04, 0, 2.05), 1.16, 0.86), ((-1.0, 0, 2.05), 1.16, 0.86), ((-1.06, 0, 2.05), 1.16, 0.86), ((-4.1, 0, 2.05), 1.12, 0.82), ((-4.22, 0, 2.05), 0.9, 0.62)], lambda i: STEEL if i in (2, 4) else '#cfd3d5', 18)
    k.block((-3.9, 2.2), (-0.32, 0.32), (2.86, 2.94), GREY)
    for x in () if k.far else (-3.0, 0, 1.6):
        k.bar((x, 0, 2.92), (x, 0, 3.05), 0.22, STEEL, 10, 'end')
    for s in (1, -1):
        k.block((-1.1, 1.9), span(s, 0.7, 1.12), (0.62, 1.12), GREY, 0.03)


# ---- 5. emergency ----
def light_bar(k, x, z, w=1.1):
    if not k.far:
        k.block((x - 0.12, x + 0.12), (-w / 2, w / 2), (z, z + 0.05), TRIM)
    k.block((x - 0.1, x + 0.1), (0.06, w / 2 - 0.03), (z + 0.05, z + 0.13), '#2d58a8', 0.02, drop=('-z',))
    k.block((x - 0.1, x + 0.1), (-w / 2 + 0.03, -0.06), (z + 0.05, z + 0.13), '#b3262a', 0.02, drop=('-z',))


def ambulance(k):
    car(k, 5.5, 2.0, 2.45, 3.4, 0.98, 0.345, 1.1, 1.28, 0.72, 1.5, 0.16, 0.05, WHITE, deck=1.32, clear=0.2, doors=(1.75, 3.05), panel=1.75, upright=True, band=(0.92, 1.06, '#b3262a'))
    light_bar(k, 1.0, 2.41)


def patrol_car(k):
    car(k, 4.6, 1.8, 1.47, 2.68, 0.88, 0.325, 0.77, 0.96, 1.18, 1.95, 1.2, 0.5, WHITE, deck=1.0, pillars=(2.42,), doors=(2.36, 3.28), band=(0.6, 0.78, BLUE))
    light_bar(k, 0.0, 1.45)


def fire_truck(k):
    red = '#8c2226'
    cab(k, 4.2, 2.45, 2.95, red, 3.0, 0.5, long=2.8, low=0.58, crew=True)
    chassis(k, 1.5, -3.8, (-2.0,), 1.22, 0.5, 1.1)
    gates = [(-3.6, -2.75), (-1.2, -0.3), (-0.2, 0.55), (0.62, 1.3)]

    def paint(c, n):
        if n.z < -0.7:
            return TRIM
        if abs(n.y) > 0.6:
            if not k.far and any(a < c.x < b for a, b in gates) and 0.95 < c.z < 2.35:
                return STEEL
            if 2.45 < c.z < 2.56:
                return WHITE
        return red

    body = [(-4.05, 0.72), (1.36, 0.72), (1.36, 2.9), (-4.05, 2.9)] if k.far else [(-4.05, 0.72), (-2.62, 0.72), (-2.55, 1.08), (-1.45, 1.08), (-1.38, 0.72), (1.36, 0.72), (1.36, 2.9), (-4.05, 2.9)]
    k.shell(body, 1.24, paint, [Z(2.45), Z(2.56)] if k.far else [Z(0.95), Z(2.35), Z(2.45), Z(2.56), *[X(v) for g in gates for v in g]])
    if k.far:
        k.block((-3.95, 2.6), (-0.34, 0.34), (2.95, 3.22), STEEL)
    for y in () if k.far else (-0.32, 0.32):
        k.block((-3.95, 2.6), (y - 0.04, y + 0.04), (3.12, 3.22), STEEL)
    if not k.far:
        for i in range(15):
            x = -3.75 + i * 0.44
            k.limb((x, -0.32, 3.17), (x, 0.32, 3.17), 0.018, 0.018, STEEL, 4, '')
        for x in (-3.6, 1.0):
            k.box((x - 0.05, x + 0.05), (-0.4, 0.4), (2.88, 3.13), TRIM)
        for s in (1, -1):
            k.back(-4.054, span(s, 0.95, 1.15), (0.95, 1.35), TAIL)
    light_bar(k, 3.35, 2.93, 1.5)


# ---- 6. rail ----
def rail(k, rake, cabin):
    band = '#2f5f73'
    coach(k, 20.0, 2.6, 3.55, (3.0, 5.0, 15.0, 17.0), 0.38, '#d9dddd', low=0.62, belt=1.7, lintel=2.72, bays=4, doors=((2.2, 1.35), (6.9, 1.35), (11.75, 1.35), (16.45, 1.35)), stripe=band, rake=rake, both=True, wide=0.14, round=9, wheels_seen=not k.far, sign=cabin, glass_front=1.55)
    for a, b in ((-6.8, 4.6),) if k.far else ((-6.8, -3.4), (1.2, 4.6)):
        k.block((a, b), (-0.8, 0.8), (3.5, 3.74), SILVER, 0.06, drop=('-z',))
    k.block((-10.12, -9.95), (-0.65, 0.65), (0.85, 2.9), TRIM)                 # walk-through between cars
    if not cabin:
        k.block((9.95, 10.12), (-0.65, 0.65), (0.85, 2.9), TRIM)
    for x in (-6.0, 6.0):
        k.block((x - 1.6, x + 1.6), (-0.95, 0.95), (0.28, 0.72), TRIM)


def train_car(k):
    rail(k, 0.03, False)


def train_end(k):
    rail(k, 0.75, True)


PRIVATE = [hatchback, sedan_compact, sedan_midsize, suv_compact, suv_large, pickup, van, minivan]
PUBLIC = [taxi, uv_express, jeepney, jeepney_modern, bus, bus_provincial, bus_double, tricycle, etrike]
WORK = [delivery_van, truck, cement_mixer, dump_truck, container_truck, garbage_truck, tanker]
TWO = [scooter, motorcycle, delivery_rider, bicycle]
HELP = [ambulance, fire_truck, patrol_car]
TRAIN = [train_car, train_end]
ALL = PRIVATE + PUBLIC + WORK + TWO + HELP + TRAIN
