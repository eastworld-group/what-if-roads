"""Small modelling kit used by vehicles.py and city.py. Runs inside Blender.

Everything is built in metres, facing +X, with Z up and +Y on the left.
Blender's glTF export turns that into +X forward and Y up.
Each model ends up as one mesh, one material, with colours stored per vertex.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector


def linear(hex_colour):
    """'#rrggbb' as people write it, to the linear numbers glTF wants."""
    out = []
    for i in (1, 3, 5):
        c = int(hex_colour[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


class Kit:
    def __init__(self):
        self.verts, self.faces, self.colours = [], [], []

    # ---- adding shapes ----
    def _take(self, bm, colour, drop=()):
        """Copies a finished shape in. `drop` leaves out hidden sides, such as '-z'."""
        bm.normal_update()
        away = [Vector([(1 if d[0] == '+' else -1) * (a == d[1]) for a in 'xyz']) for d in drop]
        base = len(self.verts)
        bm.verts.index_update()
        self.verts += [v.co.copy() for v in bm.verts]
        for f in bm.faces:
            if any(f.normal.dot(d) > 0.98 for d in away):
                continue
            self.faces.append([base + v.index for v in f.verts])
            self.colours.append(colour)
        bm.free()

    def box(self, x, y, z, colour, bevel=0.0, top=(0, 0, 0), drop=(), turn=None):
        """A box. `top` pulls in the back, front and both sides of its top."""
        bm = bmesh.new()
        lo = [(x[0], y[0]), (x[1], y[0]), (x[1], y[1]), (x[0], y[1])]
        hi = [(x[0] + top[0], y[0] + top[2]), (x[1] - top[1], y[0] + top[2]),
              (x[1] - top[1], y[1] - top[2]), (x[0] + top[0], y[1] - top[2])]
        a = [bm.verts.new((*p, z[0])) for p in lo]
        b = [bm.verts.new((*p, z[1])) for p in hi]
        bm.faces.new(a[::-1])
        bm.faces.new(b)
        for i in range(4):
            bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, profile=0.5, affect='EDGES')
        if turn is not None:
            bmesh.ops.transform(bm, matrix=turn, verts=bm.verts)
        self._take(bm, colour, drop)

    def prism(self, points, y, colour, bevel=0.0, drop=()):
        """A side outline, given as (x, z) points, stretched from y[0] to y[1]."""
        area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(points, points[1:] + points[:1]))
        if area < 0:
            points = points[::-1]
        bm = bmesh.new()
        a = [bm.verts.new((p[0], y[0], p[1])) for p in points]
        b = [bm.verts.new((p[0], y[1], p[1])) for p in points]
        n = len(points)
        bm.faces.new(a)
        bm.faces.new(b[::-1])
        for i in range(n):
            bm.faces.new((a[(i + 1) % n], a[i], b[i], b[(i + 1) % n]))
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, profile=0.5, affect='EDGES')
        self._take(bm, colour, drop)

    def quad(self, points, colour):
        """One flat panel. Its front is the side from which the points run anticlockwise."""
        base = len(self.verts)
        self.verts += [Vector(p) for p in points]
        self.faces.append(list(range(base, base + len(points))))
        self.colours.append(colour)

    def side(self, x, z, y, colour):
        """The same flat panel on both sides of a vehicle, at y and -y."""
        self.quad([(x[1], y, z[0]), (x[0], y, z[0]), (x[0], y, z[1]), (x[1], y, z[1])], colour)
        self.quad([(x[0], -y, z[0]), (x[1], -y, z[0]), (x[1], -y, z[1]), (x[0], -y, z[1])], colour)

    def front(self, x, y, z, colour):
        self.quad([(x, y[0], z[0]), (x, y[1], z[0]), (x, y[1], z[1]), (x, y[0], z[1])], colour)

    def back(self, x, y, z, colour):
        self.quad([(x, y[1], z[0]), (x, y[0], z[0]), (x, y[0], z[1]), (x, y[1], z[1])], colour)

    def limb(self, p, q, r0, r1, colour, n=6, caps='both', twist=0.0):
        """A round bar from p to q, r0 thick at the start and r1 at the end."""
        p, q = Vector(p), Vector(q)
        way = (q - p).normalized()
        turn = Vector((0, 0, 1)).rotation_difference(way).to_matrix().to_4x4()
        bm = bmesh.new()
        ring = lambda r, z: [bm.verts.new((r * math.cos(twist + 2 * math.pi * i / n), r * math.sin(twist + 2 * math.pi * i / n), z)) for i in range(n)]
        a, b = ring(r0, 0), ring(r1, (q - p).length)
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
        if caps in ('both', 'start'):
            bm.faces.new(a[::-1])
        if caps in ('both', 'end'):
            bm.faces.new(b)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(p) @ turn, verts=bm.verts)
        self._take(bm, colour)

    def ball(self, centre, size, colour, detail=2, turn=0.0):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
        s = size if isinstance(size, (tuple, list)) else (size,) * 3
        m = Matrix.Translation(centre) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Diagonal((*s, 1))
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
        self._take(bm, colour)

    def wheel(self, x, y, r, wide, out, tyre='#2b2d33', hub='#d5dade', n=12, both=False):
        """A wheel standing on the ground. `out` is 1 for the left side, -1 for the right."""
        a, b = (x, y - out * wide / 2, r), (x, y + out * wide / 2, r)
        self.limb(a, b, r, r, tyre, n, 'both' if both else 'end')
        for s in ((1, -1) if both else (1,)):
            face = y + s * out * wide / 2
            self.limb((x, face, r), (x, face + s * out * 0.02, r), r * 0.58, r * 0.5, hub, 8, 'end')

    # ---- finishing ----
    def build(self, name, centre=True):
        """Makes the Blender object. Vehicles are centred; poles keep their foot at 0, 0."""
        low = min(v.z for v in self.verts)
        mid = [0, 0]
        if centre:
            mid = [(min(v[i] for v in self.verts) + max(v[i] for v in self.verts)) / 2 for i in (0, 1)]
        shift = Vector((mid[0], mid[1], low))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([v - shift for v in self.verts], [], self.faces)
        mesh.update()
        paint = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        for face, colour in zip(mesh.polygons, self.colours):
            for i in face.loop_indices:
                paint.data[i].color = linear(colour)
        mesh.color_attributes.active_color = paint
        mesh.color_attributes.render_color_index = 0
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=math.radians(38))
        mesh.materials.append(material())
        thing = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(thing)
        return thing


def material():
    """One shared plain material that shows the vertex colours."""
    m = bpy.data.materials.get('paint')
    if m:
        return m
    m = bpy.data.materials.new('paint')
    m.use_nodes = True
    m.use_backface_culling = True                                          # previews show holes just as the website would
    look = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    look.inputs['Roughness'].default_value = 0.7
    look.inputs['Metallic'].default_value = 0.0
    colour = m.node_tree.nodes.new('ShaderNodeVertexColor')
    colour.layer_name = 'Col'
    m.node_tree.links.new(colour.outputs['Color'], look.inputs['Base Color'])
    return m
