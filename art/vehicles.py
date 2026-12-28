"""Philippine vehicles, designed for What If Roads. No real brands, names or copied designs.

Sizes are ordinary real sizes in metres. Traffic keeps right, so bus doors and the
tricycle's sidecar are on the right, which is -Y here.
"""
from kit import Kit

CHROME, DARK, GLASS, TYRE = '#d3dade', '#30353c', '#3f5966', '#2b2d33'
LAMP, AMBER, RED = '#fff3c4', '#f5a623', '#d8342b'


def rider(k, hip, hands, feet, shirt, helmet, trousers='#3a4a63', skin='#b67a50'):
    """A seated person. `hands` and `feet` are given for the left; the right mirrors them."""
    x, y, z = hip
    neck = (x + 0.12, y, z + 0.52)
    k.limb((x, y, z - 0.04), neck, 0.17, 0.2, shirt, 8)
    k.limb(neck, (neck[0] + 0.03, y, neck[2] + 0.1), 0.07, 0.07, skin, 6, 'end')
    k.ball((neck[0] + 0.05, y, neck[2] + 0.2), (0.17, 0.155, 0.165), helmet, 2)
    k.box((neck[0] + 0.11, neck[0] + 0.215), (y - 0.095, y + 0.095), (neck[2] + 0.15, neck[2] + 0.245), GLASS, drop=('-x',))
    for s in (1, -1):
        shoulder = (neck[0] - 0.01, y + s * 0.2, neck[2] - 0.05)
        hand = (hands[0], y + s * hands[1], hands[2])
        elbow = tuple((a + b) / 2 for a, b in zip(shoulder, hand))
        elbow = (elbow[0] - 0.03, elbow[1] + s * 0.05, elbow[2] - 0.08)
        k.limb(shoulder, elbow, 0.075, 0.06, shirt, 6)
        k.limb(elbow, hand, 0.052, 0.05, skin, 6)
        foot = (feet[0], y + s * feet[1], feet[2])
        knee = (x + 0.42, y + s * 0.19, z - 0.02)
        k.limb((x + 0.02, y + s * 0.09, z), knee, 0.105, 0.085, trousers, 6)
        k.limb(knee, (foot[0] - 0.02, foot[1], foot[2] + 0.07), 0.08, 0.06, trousers, 6)
        k.box((foot[0] - 0.09, foot[0] + 0.17), (foot[1] - 0.05, foot[1] + 0.05), (foot[2], foot[2] + 0.09), DARK)


def bike(k, y, paint, seat='#30353c'):
    """A small everyday motorcycle standing at `y`, front wheel at x = 0.66."""
    for x in (0.66, -0.62):
        k.wheel(x, y, 0.3, 0.12, 1, n=12, both=True)
    k.limb((0.64, y, 0.36), (0.42, y, 0.98), 0.055, 0.05, CHROME, 6)                         # fork
    k.box((0.42, 0.9), (y - 0.08, y + 0.08), (0.6, 0.68), paint, 0.02)                         # front mudguard
    k.prism([(-0.2, 0.32), (0.22, 0.32), (0.3, 0.55), (-0.1, 0.6)], (y - 0.13, y + 0.13), '#8b949b', 0.03)  # engine
    k.prism([(-0.95, 0.72), (-0.3, 0.56), (0.12, 0.58), (0.36, 0.5), (0.5, 0.88), (0.36, 0.96), (0.05, 0.78), (-0.9, 0.86)], (y - 0.12, y + 0.12), paint, 0.025)
    k.box((-0.78, 0.08), (y - 0.13, y + 0.13), (0.79, 0.88), seat, 0.03)
    k.box((0.36, 0.58), (y - 0.11, y + 0.11), (0.84, 1.04), paint, 0.04)                       # headlight cover
    k.limb((0.56, y, 0.95), (0.61, y, 0.95), 0.08, 0.075, LAMP, 8, 'end')
    k.limb((0.38, y - 0.33, 1.06), (0.38, y + 0.33, 1.06), 0.025, 0.025, DARK, 6)            # handlebar
    k.limb((-0.75, y - 0.17, 0.36), (0.1, y - 0.17, 0.34), 0.055, 0.04, CHROME, 6)           # exhaust
    k.box((-0.99, -0.9), (y - 0.08, y + 0.08), (0.74, 0.83), RED)


def motorcycle():
    k = Kit()
    bike(k, 0, '#1f8a70')
    for s in (1, -1):
        k.limb((0.36, s * 0.25, 1.06), (0.33, s * 0.31, 1.24), 0.012, 0.012, DARK, 3, '')
        k.box((0.3, 0.33), (s * 0.31 - 0.06, s * 0.31 + 0.06), (1.22, 1.31), DARK)
    rider(k, (-0.22, 0, 0.93), (0.36, 0.3, 1.09), (0.08, 0.2, 0.28), '#f08a24', '#f4f6f6')
    return k.build('motorcycle')


def tricycle():
    k = Kit()
    y, body, trim = 0.48, '#e2572b', '#ffd23f'
    bike(k, y, body)
    rider(k, (-0.22, y, 0.93), (0.36, 0.3, 1.09), (0.08, 0.2, 0.28), '#3d7dca', '#30353c')
    # Sidecar: a tub with a rounded nose, an open door side, a bench and its own wheel.
    k.prism([(-0.72, 0.34), (0.62, 0.34), (0.86, 0.52), (0.8, 0.86), (0.6, 1.0), (-0.72, 1.0)], (-0.94, 0.08), body, 0.05)
    k.quad([(-0.68, -0.945, 0.62), (0.7, -0.945, 0.62), (0.7, -0.945, 0.74), (-0.68, -0.945, 0.74)], trim)
    k.quad([(-0.68, -0.945, 0.46), (0.66, -0.945, 0.46), (0.66, -0.945, 0.53), (-0.68, -0.945, 0.53)], '#f4f6f6')
    k.box((-0.66, 0.5), (-0.86, 0.0), (1.0, 1.02), DARK, drop=('-z',))                         # inside, seen from above
    k.box((-0.64, -0.2), (-0.84, -0.02), (1.02, 1.12), '#8c3a2b', 0.03, drop=('-z',))        # bench
    k.box((-0.7, -0.58), (-0.88, 0.02), (1.0, 1.5), '#8c3a2b', 0.03, drop=('-z',))
    k.quad([(0.74, -0.86, 1.0), (0.74, 0.0, 1.0), (0.548, 0.0, 1.7), (0.548, -0.86, 1.7)], '#a9ccd8')  # windscreen
    k.quad([(0.735, 0.0, 1.0), (0.735, -0.86, 1.0), (0.543, -0.86, 1.7), (0.543, 0.0, 1.7)], '#a9ccd8')
    for a, b in (((0.78, 0.98), (0.55, 1.86)), ((-0.68, 0.98), (-0.72, 1.86))):              # roof posts
        for p in (-0.9, 0.04):
            k.limb((a[0], p, a[1]), (b[0], p, b[1]), 0.03, 0.03, CHROME, 4, '')
    k.limb((-0.72, 0.6, 0.84), (-0.78, 0.72, 1.86), 0.025, 0.025, CHROME, 4, '')
    k.prism([(-0.98, 1.84), (0.72, 1.88), (0.86, 1.84), (0.74, 2.0), (-0.9, 1.98)], (-0.98, 0.82), trim, 0.04)  # roof over both
    k.box((0.6, 0.8), (-0.82, -0.08), (1.98, 2.16), '#2d6fb5', 0.03, drop=('-z',))            # blank route board
    k.front(0.803, (-0.76, -0.14), (2.02, 2.12), '#f4f6f6')
    k.limb((0.84, -0.68, 0.72), (0.89, -0.68, 0.72), 0.08, 0.075, LAMP, 8, 'end')
    k.limb((0.84, -0.18, 0.72), (0.89, -0.18, 0.72), 0.08, 0.075, LAMP, 8, 'end')
    k.wheel(-0.3, -0.99, 0.27, 0.1, -1)
    k.prism([(-0.64, 0.42), (-0.5, 0.6), (-0.1, 0.6), (0.04, 0.42), (-0.06, 0.42), (-0.16, 0.55), (-0.44, 0.55), (-0.54, 0.42)], (-1.06, -0.92), CHROME)
    for x in (-0.45, 0.25):                                                                 # bars joining bike and sidecar
        k.limb((x, y - 0.05, 0.42), (x, 0.05, 0.42), 0.03, 0.03, DARK, 4, '')
    k.back(-0.723, (-0.86, -0.72), (0.84, 0.94), RED)
    k.back(-0.723, (-0.12, 0.02), (0.84, 0.94), RED)
    return k.build('tricycle')


def jeepney():
    k = Kit()
    red, blue, yellow = '#d63a2f', '#2563b0', '#ffc928'
    k.box((-3.05, 2.95), (-0.8, 0.8), (0.4, 0.62), DARK)
    k.box((-3.2, 1.2), (-1.0, 1.0), (0.56, 1.4), red, 0.06)                                   # long passenger tub
    k.box((-3.06, 1.08), (-0.93, 0.93), (1.4, 2.04), GLASS, drop=('-z', '+z'))               # open window band
    for x in (-3.12, -2.42, -1.72, -1.02, -0.32, 0.38, 1.02):
        k.box((x, x + 0.1), (-0.99, 0.99), (1.38, 2.05), CHROME, drop=('-z', '+z'))
    k.box((-3.12, 1.12), (-0.985, 0.985), (1.38, 1.46), CHROME, drop=('-z',))
    k.box((-3.38, 1.42), (-1.06, 1.06), (2.03, 2.25), yellow, 0.07)
    k.side((-3.3, 1.34), (2.1, 2.17), 1.065, red)
    k.side((-3.1, 1.1), (1.12, 1.28), 1.004, blue)                                           # painted stripes
    k.side((-3.1, 1.1), (1.02, 1.08), 1.004, yellow)
    k.side((-3.1, -2.72), (0.72, 0.96), 1.004, yellow)
    for i in range(5):                                                                      # diamonds along the side
        x = -1.62 + i * 0.52
        for s in (1, -1):
            p = [(x + 0.2, 0.82), (x, 0.94), (x - 0.2, 0.82), (x, 0.7)]
            k.quad([(a, s * 1.004, b) for a, b in (p if s < 0 else p[::-1])], yellow if i % 2 else '#f4f6f6')
    k.prism([(1.1, 1.36), (1.62, 1.36), (1.36, 2.05), (1.1, 2.05)], (-0.95, 0.95), CHROME)  # windscreen frame
    for a, b in ((-0.86, -0.04), (0.04, 0.86)):
        k.quad([(1.607, a, 1.42), (1.607, b, 1.42), (1.405, b, 1.96), (1.405, a, 1.96)], '#a9ccd8')
    k.box((1.15, 2.92), (-0.6, 0.6), (0.6, 1.4), CHROME, 0.07, top=(0, 0.12, 0.06))           # bonnet
    k.quad([(1.6, -0.2, 1.405), (2.68, -0.17, 1.405), (2.68, 0.17, 1.405), (1.6, 0.2, 1.405)], red)
    k.quad([(2.925, -0.44, 0.72), (2.925, 0.44, 0.72), (2.85, 0.42, 1.24), (2.85, -0.42, 1.24)], DARK)  # grille
    for i in range(5):
        y = -0.34 + i * 0.17
        k.box((2.86, 2.955), (y - 0.025, y + 0.025), (0.72, 1.24), CHROME, top=(-0.0, 0.075, 0), drop=('-x', '-z'))
    arch = [(1.3, 0.56), (1.42, 0.9), (1.7, 1.1), (2.55, 1.1), (2.86, 0.94), (3.0, 0.66), (2.82, 0.66), (2.62, 0.9), (1.76, 0.9), (1.56, 0.56)]
    for s in (1, -1):
        k.prism(arch, tuple(sorted((s * 0.56, s * 1.0))), blue)
        k.limb((2.72, s * 0.78, 1.13), (2.94, s * 0.78, 1.13), 0.13, 0.15, CHROME, 10, 'start')
        k.limb((2.94, s * 0.78, 1.13), (2.96, s * 0.78, 1.13), 0.13, 0.12, LAMP, 10, 'end')
        k.wheel(2.16, s * 0.86, 0.42, 0.26, s)
        k.wheel(-2.1, s * 0.88, 0.42, 0.28, s)
        k.prism([(-2.66, 0.56), (-2.5, 0.88), (-1.7, 0.88), (-1.54, 0.56)], tuple(sorted((s * 0.9, s * 1.012))), DARK)
        k.box((1.35, 1.42), (s * 1.1 - 0.09, s * 1.1 + 0.09), (1.5, 1.74), CHROME)            # mirrors
        k.back(-3.204, tuple(sorted((s * 0.6, s * 0.93))), (0.76, 1.24), CHROME)
        k.back(-3.208, tuple(sorted((s * 0.65, s * 0.88))), (0.99, 1.19), RED)
        k.back(-3.208, tuple(sorted((s * 0.65, s * 0.88))), (0.81, 0.95), AMBER)
        k.limb((-3.1, s * 0.92, 2.42), (0.95, s * 0.92, 2.42), 0.03, 0.03, CHROME, 4, 'both')  # roof rack
        for x in (-3.05, -1.72, -0.4, 0.9):
            k.limb((x, s * 0.92, 2.22), (x, s * 0.92, 2.42), 0.025, 0.025, CHROME, 4, '')
        k.limb((2.42, s * 0.36, 1.38), (2.62, s * 0.4, 1.62), 0.05, 0.02, yellow, 5)          # little horns on the bonnet
    for x in (-3.05, -1.72, -0.4, 0.9):
        k.limb((x, -0.92, 2.42), (x, 0.92, 2.42), 0.025, 0.025, CHROME, 4, '')
    k.box((1.16, 1.4), (-0.78, 0.78), (2.24, 2.56), blue, 0.04, drop=('-z',))                 # blank route board
    k.front(1.403, (-0.68, 0.68), (2.3, 2.5), '#f4f6f6')
    k.box((3.0, 3.2), (-0.98, 0.98), (0.42, 0.62), CHROME, 0.04)
    k.back(-3.204, (-0.42, 0.42), (0.7, 1.4), DARK)                                          # rear entrance and step
    k.back(-3.124, (-0.42, 0.42), (1.4, 2.02), DARK)
    k.box((-3.44, -3.18), (-0.5, 0.5), (0.42, 0.52), CHROME, 0.02)
    return k.build('jeepney')


def bus():
    k = Kit()
    body, band, light = '#f1f4f4', '#12807a', '#ffc928'
    k.box((-5.9, 5.9), (-1.15, 1.15), (0.35, 0.6), DARK)
    k.box((-6.0, 6.0), (-1.27, 1.27), (0.5, 3.05), body, 0.14, top=(0.05, 0.18, 0.05))
    k.box((-6.02, 5.99), (-1.285, 1.285), (0.52, 1.12), band, 0.05, drop=('-z',))
    k.side((-5.8, 5.75), (1.17, 1.25), 1.262, light)
    for i in range(7):                                                                      # side windows
        x = -5.55 + i * 1.46
        a, b = x, x + 1.32
        for s in (1, -1):
            lo, hi = 1.27 - 0.05 * (1.42 - 0.5) / 2.55 + 0.006, 1.27 - 0.05 * (2.5 - 0.5) / 2.55 + 0.006
            p = [(a, s * lo, 1.42), (b, s * lo, 1.42), (b, s * hi, 2.5), (a, s * hi, 2.5)]
            k.quad(p if s < 0 else p[::-1], GLASS)
    slope = lambda z: 6.0 - 0.18 * (z - 0.5) / 2.55 + 0.008
    k.quad([(slope(1.3), -1.08, 1.3), (slope(1.3), 1.08, 1.3), (slope(2.48), 1.04, 2.48), (slope(2.48), -1.04, 2.48)], GLASS)
    k.quad([(slope(2.58), -0.86, 2.58), (slope(2.58), 0.86, 2.58), (slope(2.86), 0.84, 2.86), (slope(2.86), -0.84, 2.86)], DARK)
    k.quad([(slope(2.63) + .004, -0.74, 2.63), (slope(2.63) + .004, 0.74, 2.63), (slope(2.81) + .004, 0.72, 2.81), (slope(2.81) + .004, -0.72, 2.81)], AMBER)  # blank sign
    for x in (4.72, -0.6):                                                                  # doors, right side only
        k.box((x, x + 0.98), (-1.3, -1.2), (0.56, 2.5), DARK, drop=('+y',))
        for a in (x + 0.06, x + 0.52):
            k.quad([(a, -1.304, 0.72), (a + 0.4, -1.304, 0.72), (a + 0.4, -1.304, 2.4), (a, -1.304, 2.4)], '#8fb6c4')
    for s in (1, -1):
        for x in (3.55, -3.3):
            k.prism([(x - 0.68, 0.5), (x - 0.5, 0.98), (x + 0.5, 0.98), (x + 0.68, 0.5)], tuple(sorted((s * 1.1, s * 1.292))), DARK)
            k.wheel(x, s * 1.13, 0.48, 0.32, s, n=14)
        k.front(6.0, tuple(sorted((s * 0.74, s * 1.08))), (0.74, 0.96), LAMP)
        k.front(6.0, tuple(sorted((s * 0.56, s * 0.7))), (0.74, 0.96), AMBER)
        k.back(-6.026, tuple(sorted((s * 0.9, s * 1.12))), (0.68, 1.04), RED)
        k.limb((5.75, s * 1.18, 2.7), (6.12, s * 1.42, 2.62), 0.03, 0.03, DARK, 4, '')
        k.box((6.06, 6.16), (s * 1.42 - 0.1, s * 1.42 + 0.1), (2.2, 2.64), DARK, 0.02)
    k.quad([(-5.982, 0.95, 1.75), (-5.982, -0.95, 1.75), (-5.966, -0.92, 2.5), (-5.966, 0.92, 2.5)], GLASS)
    k.back(-6.026, (-0.6, 0.6), (0.68, 1.0), DARK)
    k.box((-3.6, -0.8), (-0.8, 0.8), (3.02, 3.28), '#dbe2e3', 0.06, drop=('-z',))             # air conditioner
    k.box((1.4, 3.0), (-0.65, 0.65), (3.02, 3.2), '#dbe2e3', 0.05, drop=('-z',))
    k.box((5.95, 6.1), (-1.2, 1.2), (0.42, 0.62), DARK, 0.03)
    k.box((-6.12, -5.95), (-1.2, 1.2), (0.42, 0.62), DARK, 0.03)
    return k.build('bus')


def truck():
    k = Kit()
    cab, box, trim = '#2f74c0', '#f3f1ea', '#f08a24'
    k.box((-3.25, 3.1), (-0.5, 0.5), (0.5, 0.78), DARK)
    k.box((-3.35, 1.35), (-1.08, 1.08), (0.86, 3.0), box, 0.05)
    k.side((-3.2, 1.2), (1.3, 1.62), 1.084, trim)
    k.side((-3.2, 1.2), (1.16, 1.24), 1.084, cab)
    k.box((-3.36, 1.36), (-1.1, 1.1), (0.82, 0.94), '#9aa4aa', 0.02)
    for a, b in ((-1.0, -0.03), (0.03, 1.0)):                                               # rear doors
        k.back(-3.354, (a, b), (1.02, 2.9), '#dcd9cf')
    for y in (-0.16, 0.16):
        k.box((-3.4, -3.35), (y - 0.02, y + 0.02), (1.1, 2.8), '#9aa4aa', drop=('+x',))
    k.prism([(1.5, 0.6), (3.3, 0.6), (3.3, 1.42), (3.02, 2.36), (2.8, 2.46), (1.5, 2.46)], (-1.0, 1.0), cab, 0.08)
    slope = lambda z: 3.3 - 0.28 * (z - 1.42) / 0.94 + 0.012
    k.quad([(slope(1.52), -0.84, 1.52), (slope(1.52), 0.84, 1.52), (slope(2.26), 0.8, 2.26), (slope(2.26), -0.8, 2.26)], '#a9ccd8')
    for s in (1, -1):
        p = [(2.02, 1.5), (3.05, 1.5), (2.86, 2.22), (2.02, 2.22)]
        p = [(x, s * 1.004, z) for x, z in p]
        k.quad(p if s < 0 else p[::-1], GLASS)
        k.limb((3.12, s * 0.98, 2.1), (3.24, s * 1.16, 2.06), 0.02, 0.02, DARK, 4, '')
        k.box((3.18, 3.28), (s * 1.18 - 0.09, s * 1.18 + 0.09), (1.66, 2.08), DARK, 0.02)
        k.box((2.12, 2.3), (s * 1.02 - 0.015, s * 1.02 + 0.015), (1.3, 1.36), CHROME)
        k.front(3.305, tuple(sorted((s * 0.6, s * 0.9))), (0.86, 1.06), LAMP)
        k.front(3.305, tuple(sorted((s * 0.42, s * 0.56))), (0.86, 1.06), AMBER)
        k.back(-3.254, tuple(sorted((s * 0.3, s * 0.48))), (0.56, 0.72), RED)
        k.prism([(1.8, 0.6), (1.92, 0.98), (2.88, 0.98), (3.0, 0.6)], tuple(sorted((s * 0.86, s * 1.012))), DARK)
        k.wheel(2.4, s * 0.88, 0.43, 0.26, s)
        k.wheel(-2.0, s * 0.86, 0.43, 0.4, s)
        k.box((-0.9, 1.0), (s * 0.94 - 0.03, s * 0.94 + 0.03), (0.44, 0.7), '#9aa4aa')         # side guards
        k.box((-2.62, -2.56), (s * 0.86 - 0.2, s * 0.86 + 0.2), (0.24, 0.82), DARK)            # mud flaps
    k.front(3.306, (-0.36, 0.36), (0.9, 1.02), DARK)
    k.front(3.306, (-0.7, 0.7), (1.18, 1.3), '#f4f6f6')
    k.box((3.26, 3.42), (-0.98, 0.98), (0.42, 0.68), '#e6eaea', 0.04)
    k.box((-3.36, -3.2), (-0.95, 0.95), (0.46, 0.56), DARK)
    return k.build('truck')


ALL = [jeepney, tricycle, bus, truck, motorcycle]
