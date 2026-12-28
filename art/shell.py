"""Adds car-like bodies to the modelling kit: a side outline stretched to the full width,
cut along straight lines, painted face by face, then bent into its curved shape.

Because windows, lamps and door lines are painted parts of one surface, nothing overlaps or flickers.
"""
import math

import bmesh
from mathutils import Vector

from kit import Kit

TRIM, GLASS, TYRE, RIM = '#24282c', '#2b343b', '#1f2124', '#a7adb2'
LAMP, TAIL, AMBER = '#e6e9e6', '#a62b2d', '#c98a2b'
WHITE, SILVER, GREY, BLACK, BLUE, RED = '#eceeed', '#b7bcc0', '#7b8187', '#383c41', '#25395a', '#742128'


def X(x): return ((x, 0, 0), (1, 0, 0))
def Y(y): return ((0, y, 0), (0, 1, 0))
def Z(z): return ((0, 0, z), (0, 0, 1))


def slant(p, q, off=0.0):
    """A cut along the line p to q in the side view, moved `off` metres to its left."""
    dx, dz = q[0] - p[0], q[1] - p[1]
    n = math.hypot(dx, dz)
    nx, nz = -dz / n, dx / n
    return ((p[0] + nx * off, 0, p[1] + nz * off), (nx, 0, nz))


def beside(p, q, x, z):
    """How far a point lies to the left of the line p to q."""
    dx, dz = q[0] - p[0], q[1] - p[1]
    return (dx * (z - p[1]) - dz * (x - p[0])) / math.hypot(dx, dz)


def between(table, v):
    """Reads a value from a short list of (position, value) steps, in a straight line between them."""
    if v <= table[0][0]:
        return table[0][1]
    for (a, p), (b, q) in zip(table, table[1:]):
        if v <= b:
            return p + (q - p) * (v - a) / (b - a)
    return table[-1][1]


def arch(x, r, low, gap=0.055, n=9):
    """The outline of a wheel opening, from its rear foot over the top to its front foot."""
    big = r + gap
    a = math.asin(max(-1, min(1, (low - r) / big)))
    return [(x + big * math.cos(t), r + big * math.sin(t)) for t in (math.pi - a + (2 * a - math.pi) * i / n for i in range(n + 1))]


class Body(Kit):
    """The kit with bodies. `far` builds the light version for vehicles in the distance."""

    def __init__(self, far=False):
        super().__init__()
        self.far = far

    def shell(self, outline, half, paint, cuts=(), warp=None):
        bm = bmesh.new()
        area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(outline, outline[1:] + outline[:1]))
        pts = outline if area > 0 else outline[::-1]
        a = [bm.verts.new((p[0], -half, p[1])) for p in pts]
        b = [bm.verts.new((p[0], half, p[1])) for p in pts]
        n = len(pts)
        bm.faces.new(a)
        bm.faces.new(b[::-1])
        for i in range(n):
            bm.faces.new((a[(i + 1) % n], a[i], b[i], b[(i + 1) % n]))
        for co, no in cuts:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=co, plane_no=no)
        bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='BEAUTY', ngon_method='BEAUTY')
        bm.normal_update()
        shades, hidden = [], []
        for f in bm.faces:
            colour = paint(f.calc_center_median(), f.normal)
            if not colour:
                hidden.append(f)
                continue
            if colour not in shades:
                shades.append(colour)
            f.material_index = shades.index(colour)
        bmesh.ops.delete(bm, geom=hidden, context='FACES')
        for v in bm.verts:
            if warp:
                v.co = warp(*v.co)
        # flat neighbours of one colour become one face again, which saves about a third of the triangles
        # (a face around a window can fold over itself, so the painted areas are compared before and after)
        def areas(b):
            out = [0.0] * len(shades)
            for f in b.faces:
                out[f.material_index] += f.calc_area()
            return out

        before = areas(bm)
        for way, bend in (('BEAUTY', 1.6), ('EAR_CLIP', 1.6), ('BEAUTY', 0.8), ('EAR_CLIP', 0.8), ('BEAUTY', 0.3), ('EAR_CLIP', 0.3)):
            slim = bm.copy()
            bmesh.ops.dissolve_limit(slim, angle_limit=math.radians(bend), verts=slim.verts[:], edges=slim.edges[:], delimit={'MATERIAL'})
            bmesh.ops.triangulate(slim, faces=slim.faces[:], quad_method='BEAUTY', ngon_method=way)
            if all(abs(a - b) < 0.004 * a + 0.0005 for a, b in zip(before, areas(slim))):
                bm.free()
                bm = slim
                break
            slim.free()
        else:
            print('KEPT a body unsimplified')
        base = len(self.verts)
        bm.verts.index_update()
        self.verts += [v.co.copy() for v in bm.verts]
        for f in bm.faces:
            self.faces.append([base + v.index for v in f.verts])
            self.colours.append(shades[f.material_index])
        bm.free()

    # ---- parts shared by many vehicles ----
    def tyre(self, x, y, r, wide, out, rim=RIM, n=16, spokes=True):
        """A wheel at real size. `y` is the middle of its width; `out` is 1 for the left side."""
        face = y + out * wide / 2
        ring = lambda rad, at, m: [(x + rad * math.cos(2 * math.pi * i / m), at, r + rad * math.sin(2 * math.pi * i / m)) for i in range(m)]
        turn = lambda q: q if out < 0 else q[::-1]
        if self.far:
            face += out * 0.05
            self.quad(turn(ring(r, face, 7)), TYRE)
            self.quad(turn(ring(r * 0.62, face + out * 0.012, 5)), rim)
            return
        inner, outer, lip = ring(r, y - out * wide / 2, n), ring(r, face, n), ring(r * 0.68, face + out * 0.004, n)
        hub = (x, face - out * 0.035, r)
        for i in range(n):
            j = (i + 1) % n
            self.quad(turn([inner[i], outer[i], outer[j], inner[j]])[::-1], TYRE)
            self.quad(turn([outer[i], outer[j], lip[j], lip[i]]), TYRE)
            self.quad(turn([lip[i], lip[j], hub]), rim if not spokes or i % 2 else '#565c62')

    def pair(self, x, half, r, wide, **more):
        for s in (1, -1):
            self.tyre(x, s * (half - wide / 2), r, wide, s, **more)

    def block(self, x, y, z, colour, bevel=0.0, **more):
        """A box that loses its soft edges in the light version."""
        if self.far:
            more['drop'] = (*more.get('drop', ()), '-z')
        self.box(x, y, z, colour, 0 if self.far else bevel, **more)

    def bar(self, p, q, r, colour, n=6, caps=''):
        if self.far and r < 0.04:
            return
        self.limb(p, q, r, r, colour, 3 if self.far else n, caps)

    def tube(self, path, colour, n=8, caps=True):
        """A soft limb through several points: each is (point, half width across Y, half depth)."""
        if self.far:
            fat = max(a for _, a, _ in path) > 0.5
            path = [path[0], path[-1]] if len(path) < 4 else [path[1], path[len(path) // 2], path[-2]] if fat else [path[0], path[len(path) // 2], path[-1]]
            n, path = 6 if fat else 4, [(p, a * (1.05 if fat else 1.25), b * (1.05 if fat else 1.25)) for p, a, b in path]
        pts, rings = [Vector(p) for p, _, _ in path], []
        for i, (_, a, b) in enumerate(path):
            way = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            side = Vector((0, 1, 0)) if abs(way.y) < 0.9 else Vector((1, 0, 0))
            side = (side - way * side.dot(way)).normalized()
            up = way.cross(side)
            rings.append([pts[i] + side * a * math.cos(2 * math.pi * (j + 0.5) / n) + up * b * math.sin(2 * math.pi * (j + 0.5) / n) for j in range(n)])
        base = len(self.verts)
        self.verts += [v for ring in rings for v in ring]
        for i in range(len(rings) - 1):
            for j in range(n):
                q = (j + 1) % n
                self.faces.append([base + i * n + j, base + i * n + q, base + (i + 1) * n + q, base + (i + 1) * n + j])
                self.colours.append(colour(i) if callable(colour) else colour)
        for ring, flip in (((0, True), (len(rings) - 1, False)) if caps else ()):
            ids = [base + ring * n + j for j in range(n)]
            self.faces.append(ids[::-1] if flip else ids)
            self.colours.append(colour(0 if flip else len(rings) - 2) if callable(colour) else colour)

    def helmet(self, centre, size, colour, visor=None):
        """A round head or helmet facing +X, with the visor painted on."""
        if self.far:
            x, y, z = centre
            self.box((x - size[0] * 0.8, x + size[0] * 0.8), (y - size[1] * 0.8, y + size[1] * 0.8), (z - size[2], z + size[2]), colour, drop=('-z',))
            return
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1)
        base = len(self.verts)
        bm.verts.index_update()
        self.verts += [Vector([c + v * s for c, v, s in zip(centre, w.co, size)]) for w in bm.verts]
        for f in bm.faces:
            c = f.calc_center_median()
            self.faces.append([base + v.index for v in f.verts])
            self.colours.append(visor if visor and abs(c.z) < 0.35 and c.x > 0.4 else colour)
        bm.free()

    def mirrors(self, x, y, z, size=(0.09, 0.16, 0.12), colour=TRIM):
        if self.far:
            return
        for s in (1, -1):
            a, b = sorted((s * y, s * (y + size[1])))
            self.box((x - size[0] / 2, x + size[0] / 2), (a, b), (z, z + size[2]), colour, 0.018)


def car(k, L, W, H, wb, fo, r, nose, belt, ws, wt, rt, rb, colour, deck=None, clear=0.17, clad=False, pillars=(), doors=(), panel=None,
        lamp=0.13, tail=0.16, roof=None, upright=False, floor=None, band=None):
    """An ordinary car body. Distances ws, wt are from the front to the foot and top of the windscreen;
    rt, rb from the back to the top and foot of the rear window. `panel`: no windows behind this distance from the front."""
    F, R, half, deck, roof = L / 2, -L / 2, W / 2, deck or belt, roof or colour
    xf, xr, top = F - fo, F - fo - wb, H - 0.035
    foot, head, back, tailfoot = (F - ws, belt), (F - wt, top), (R + rt, top), (R + rb, deck)
    wide = 0.2 + (r - 0.29) * 0.5
    # lower body
    low = clear
    if k.far:
        side = [(R + 0.12, low), (F - 0.12, low), (F, low + 0.25), (F - 0.04, nose), (F - ws, belt), (R + rb, deck), (R, deck - 0.1), (R, low + 0.25)]
    else:
        side = [(R + 0.2, low + 0.05), *arch(xr, r, low), *arch(xf, r, low), (F - 0.22, low + 0.02), (F - 0.05, low + 0.09), (F, low + 0.24), (F - 0.012, nose - 0.17), (F - 0.07, nose - 0.04),
                (F - 0.2, nose + 0.012), (F - ws * 0.6, nose + (belt - nose) * 0.62), (F - ws, belt), (R + rb, deck), (R + min(0.1, rb * 0.6), deck - 0.02), (R + 0.015, deck - 0.12), (R, low + 0.3), (R + 0.04, low + 0.12)]
    l1, t1 = nose - 0.045, deck - 0.1
    l0, t0 = l1 - lamp, t1 - tail
    sill = low + (0.17 if clad else 0.07)
    lines = [F - ws - 0.05, *[F - d for d in doors]]
    mouth = (low + 0.1, min(l0 - 0.05, low + (0.34 if upright else 0.28)))
    ends = lambda x: 1 - (0.15 if not upright else 0.07) * max(0, (abs(x) / F - 0.68) / 0.32) ** 2.2

    def paint(c, n):
        flat = abs(n.y) > 0.6
        if n.z < -0.75 and c.z < low + 0.2:
            return None if k.far else TRIM
        if not flat and any(math.hypot(c.x - w, c.z - r) < r + 0.056 for w in (xf, xr)) and c.z < r * 2.3 and not k.far:
            return TRIM
        if k.far:
            return band[2] if band and flat and band[0] < c.z < band[1] else colour
        if c.x > F - 0.34 and l0 < c.z < l1 and abs(c.y) > half * 0.56 and (not flat or c.x > F - 0.22):
            return LAMP if c.z > l0 + 0.03 else TRIM
        if c.x > F - 0.2 and not flat and mouth[0] < c.z < mouth[1] and abs(c.y) < half * 0.7:
            return TRIM
        if c.x < R + 0.2 and t0 < c.z < t1 and abs(c.y) > half * 0.7:
            return TAIL
        if c.z < sill and not k.far:
            return TRIM
        if flat and any(abs(c.x - v) < 0.007 for v in lines) and c.z > sill:
            return TRIM
        if band and flat and band[0] < c.z < band[1]:
            return band[2]
        if floor and n.z > 0.8 and c.x < R + rb and abs(c.y) < half * 0.86:
            return TRIM
        return colour

    cuts = [Z(v) for v in (band or ())[:2]] if k.far else [*[Z(v) for v in (band or ())[:2]], Z(l0), Z(l0 + 0.03), Z(l1), Z(t0), Z(t1), Z(sill), Z(mouth[0]), Z(mouth[1]), Y(half * 0.56), Y(-half * 0.56), Y(half * 0.7), Y(-half * 0.7), Y(half * 0.86), Y(-half * 0.86), Y(half * 0.96), Y(-half * 0.96),
                                  X(F - 0.22), X(F - 0.6), X(R + 0.2), X(R + 0.5), *[X(v + s * 0.007) for v in lines for s in (-1, 1)]]
    girth = [(low, 0.93), (low + 0.18, 0.985), (belt - 0.3, 1.0), (belt - 0.1, 0.992), (max(belt, deck), 0.955)]

    def warp(x, y, z):
        t, u = abs(y) / half, abs(x) / F
        s = 1 if y > 0 else -1
        y = half * t * between(girth, z) * ends(x) * s
        x -= 0 if k.far else (1 if x > 0 else -1) * (0.17 if not upright else 0.08) * max(0, (u - 0.8) / 0.2) * t ** 2.6
        if z > nose - 0.06 and not k.far:
            z -= 0.05 * max(0, (t - 0.8) / 0.2) ** 2 + 0.012 * t * t
        return (x, y, z)

    k.shell(side, half, paint, cuts, warp)
    # cabin: windows, pillars and roof
    if k.far:
        house = [(tailfoot[0], deck - 0.03), (foot[0], belt - 0.03), head, back]
    else:
        house = [(tailfoot[0], deck - 0.04), (foot[0], belt - 0.04), foot, (foot[0] * 0.5 + head[0] * 0.5 + 0.03, (belt + top) / 2 + 0.02), head, (head[0] - 0.22, H - 0.008), ((head[0] + back[0]) / 2, H), (back[0] + 0.2, H - 0.01), back, tailfoot]
    rail, slim = top - 0.075, 0.055
    posts = [F - d for d in pillars]

    def windows(c, n):
        if n.z < -0.5:
            return None
        if n.z > 0.86 and c.z > rail:
            return roof
        if abs(n.y) > 0.6:
            if k.far:
                return colour if panel else GLASS
            if c.z > rail or beside(foot, head, c.x, c.z) < slim or beside(back, tailfoot, c.x, c.z) < slim * 1.6:
                return roof if c.z > rail else colour
            if panel and c.x < F - panel:
                return colour
            return TRIM if any(abs(c.x - v) < 0.03 for v in posts) or c.z < max(belt, deck) + 0.015 else GLASS
        if panel and c.x < 0:
            return colour
        return roof if c.z > top - 0.03 else colour if abs(c.y) > half * 0.93 else GLASS

    cuts = [] if k.far else [slant(foot, head, slim), slant(back, tailfoot, slim * 1.6), Z(rail), Z(top - 0.03), Z(max(belt, deck) + 0.015), Y(half * 0.93), Y(-half * 0.93), Y(half * 0.6), Y(-half * 0.6), *[X(v + s * 0.03) for v in posts for s in (-1, 1)], *([X(F - panel)] if panel else [])]
    lean = 0.8 if not upright else 0.9

    def tuck(x, y, z):
        t = abs(y) / half
        s = 1 if y > 0 else -1
        u = max(0, min(1, (z - belt) / (top - belt)))
        y = half * t * (0.945 + (lean - 0.945) * u ** 1.25) * ends(x) * s
        x -= 0 if k.far else 0.1 * t ** 2.4 * (1 if x > (foot[0] + back[0]) / 2 else -0.7) * (1 if abs(x - (head[0] + back[0]) / 2) > (head[0] - back[0]) * 0.42 else 0)
        z -= (0.045 * max(0, (t - 0.6) / 0.4) ** 2) if z > rail else 0
        return (x, y, z)

    k.shell(house, half, windows, cuts, tuck)
    if k.far:                                                              # lamps, as four small panels
        for s in (1, -1):
            a, b = sorted((s * half * 0.5, s * half * 0.82))
            k.front(F + 0.004, (a, b), (l0, l1), LAMP)
            k.back(R - 0.004, (a, b), (t0, t1), TAIL)
    if not k.far:
        k.box((xr - r * 0.4, xf + r * 0.4), (-half * 0.68, half * 0.68), (low + 0.02, r * 2), TRIM, drop=('+z',))
        for d in doors:
            for s in (1, -1):
                y = s * half * 0.998
                k.box((F - d + 0.07, F - d + 0.24), tuple(sorted((y, y + s * 0.022))), (belt - 0.13, belt - 0.1), colour, drop=('+y' if s < 0 else '-y',))
    k.pair(xf, half * 0.985, r, wide)
    k.pair(xr, half * 0.985, r, wide)
    k.mirrors(F - ws - 0.2, half * 0.93, belt + 0.01, colour=TRIM if clad or upright else colour)


def coach(k, L, W, H, axles, r, colour, low=0.32, belt=1.35, lintel=None, bays=8, doors=(), stripe=None, skirt=None, rake=0.16, decks=(), sign=True, back_glass=True, wide=0.28, glass_front=None, both=False, wheels_seen=True, round=14):
    """A bus, minibus or rail car: a long box with real window bays. `doors` are (front, width) on the right side."""
    F, R, half = L / 2, -L / 2, W / 2
    lintel = lintel or H - 0.55
    wheels = [F - a for a in axles]
    bands = [(belt, lintel), *decks]
    base = low if not k.far else low + 0.05
    if k.far:
        side = [(R, base), (F, base), (F, belt - 0.1), (F - rake, H - 0.06), (F - rake - 0.2, H), (R + 0.1, H), (R, H - 0.1)]
    else:
        side = [(R + 0.06, base), *[p for w in sorted(wheels) for p in arch(w, r, base, 0.07, 7)], (F - 0.08, base), (F, base + 0.14), (F, belt - 0.2), (F - rake * 0.4, (belt + H) / 2), (F - rake, H - 0.14), (F - rake - 0.12, H - 0.03), (F - rake - 0.35, H), (R + 0.25, H), (R + 0.06, H - 0.05), (R, H - 0.2), (R, base + 0.12)]
    first, last = F - rake - 0.55, R + 0.35
    step = (first - last) / bays
    edges = [last + step * i for i in range(bays + 1)]
    gate = [(F - a, F - a - w) for a, w in doors]
    face = glass_front or belt - 0.12

    def paint(c, n):
        flat = abs(n.y) > 0.6
        if n.z < -0.75 and c.z < base + 0.1:
            return None if k.far else TRIM
        if not flat and not k.far and any(math.hypot(c.x - w, c.z - r) < r + 0.071 for w in wheels) and c.z < r * 2.4:
            return TRIM
        if n.z > 0.6:
            return colour
        if flat:
            if (c.y < 0 or both) and not k.far:
                for a, b in gate:
                    if b < c.x < a and base + 0.05 < c.z < bands[0][1]:
                        return TRIM if min(a - c.x, c.x - b) < 0.05 or abs(c.x - (a + b) / 2) < 0.02 else GLASS
            for i, (z0, z1) in enumerate(bands):
                if z0 < c.z < z1 and last < c.x < F - rake - 0.08:
                    if k.far or c.x > first:
                        return GLASS
                    near = min(abs(c.x - e) for e in edges)
                    return TRIM if near < 0.035 else GLASS
        elif c.x > 0:
            if face < c.z < (bands[-1][1] + 0.05) and not any(a[1] + 0.02 < c.z < b[0] - 0.02 for a, b in zip(bands, bands[1:])):
                return GLASS
            if sign and bands[-1][1] + 0.05 < c.z < H - 0.12 and abs(c.y) < half * 0.72:
                return TRIM
            if base + 0.32 < c.z < base + 0.52 and abs(c.y) > half * 0.62:
                return LAMP if k.far or c.z > base + 0.35 else TRIM
        else:
            if back_glass and any(z0 + 0.12 < c.z < z1 for z0, z1 in bands) and abs(c.y) < half * 0.82:
                return GLASS
            if base + 0.4 < c.z < base + 0.75 and abs(c.y) > half * 0.82:
                return TAIL
        if skirt and c.z < base + 0.42:
            return skirt
        if stripe and belt - 0.3 < c.z < belt - 0.16:
            return stripe
        return colour

    cuts = []
    if k.far:
        cuts = [Z(v) for band in bands for v in band] + [Z(face), Z(bands[-1][1] + 0.05), Z(base + 0.32), Z(base + 0.52), Z(base + 0.75), *[Y(s * half * 0.82) for s in (1, -1)], X(last), X(F - rake - 0.08)] + ([Z(base + 0.42)] if skirt else []) + ([Z(belt - 0.3), Z(belt - 0.16)] if stripe else [])
    else:
        cuts = [Z(v) for band in bands for v in band] + [Z(face), *[Z(base + v) for v in (0.32, 0.35, 0.4, 0.52, 0.75)], Z(bands[-1][1] + 0.05), *[Z(b[0] + 0.12) for b in bands], *[Z(v) for a, b in zip(bands, bands[1:]) for v in (a[1] + 0.02, b[0] - 0.02)], Z(H - 0.12), *[Y(s * half * v) for s in (1, -1) for v in (0.62, 0.82)], Y(half * 0.72), Y(-half * 0.72), Y(half * 0.94), Y(-half * 0.94), X(first), X(last), X(F - rake - 0.08)]
        cuts += [X(e + s * 0.035) for e in edges[1:-1] for s in (-1, 1)]
        cuts += [X(v) for a, b in gate for v in (a, b, a - 0.05, b + 0.05, (a + b) / 2 - 0.02, (a + b) / 2 + 0.02)]
        cuts += ([Z(base + 0.05)] if gate else []) + ([Z(base + 0.42)] if skirt else []) + ([Z(belt - 0.3), Z(belt - 0.16)] if stripe else [])

    def warp(x, y, z):
        t, s = abs(y) / half, 1 if y > 0 else -1
        y = half * t * between([(base, 0.985), (belt, 1.0), (H - 0.35, 0.985), (H, 0.95)], z) * s
        end = max(0, (abs(x) - (F - 0.5)) / 0.5)
        x -= 0 if k.far else (1 if x > 0 else -1) * 0.13 * min(1, end) * max(0, (t - 0.4) / 0.6) ** 2.5
        if z > H - 0.16 and not k.far:
            z -= 0.09 * max(0, (t - 0.7) / 0.3) ** 2
        return (x, y, z)

    k.shell(side, half, paint, cuts, warp)
    if not k.far:
        k.box((min(wheels) - r, max(wheels) + r), (-half * 0.7, half * 0.7), (base + 0.03, base + r * 1.5), TRIM, drop=('+z',))
    for w in wheels if wheels_seen else ():
        k.pair(w, half * 0.985, r, wide, spokes=False, n=round)
