"""Builds vehicles or street pieces, bakes soft shading on the graphics card, exports them and takes pictures.

blender --background --factory-startup --python art/make.py -- fleet                 everything in fleet.py
blender --background --factory-startup --python art/make.py -- fleet taxi suv_large  only these
blender --background --factory-startup --python art/make.py -- buildings             everything in buildings.py; the same for street, walkbridge, works, life and city
Add --draft to skip the baking and the export. Pictures go to art/raw/previews, which Git ignores.
"""
import importlib
import math
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
draft, names = '--draft' in args, [a for a in args if not a.startswith('--')]
MODELS, SHOTS = HERE.parent / 'public' / 'models', HERE / 'raw' / 'previews'
SHOTS.mkdir(parents=True, exist_ok=True)
DEEPEST = 0.45                                                             # the darkest corner loses at most this much

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
from shell import Body  # noqa: E402


def use_card():
    """Cycles on the RTX 3070 through CUDA. OptiX fails here: Blender 5.2 needs a newer graphics driver than 560.94."""
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('CUDA',):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
        except TypeError:
            continue
        cards = [d for d in prefs.devices if d.type == kind]
        if cards:
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = 'GPU'
            print('CARD', kind, cards[0].name)
            return
    print('CARD none, using the processor')


def floor(colour=(0.62, 0.63, 0.64, 1)):
    mesh = bpy.data.meshes.new('floor')
    mesh.from_pydata([(-400, -400, 0), (400, -400, 0), (400, 400, 0), (-400, 400, 0)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.new('floor')
    m.use_nodes = True
    look = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    look.inputs['Base Color'].default_value, look.inputs['Roughness'].default_value = colour, 1
    mesh.materials.append(m)
    thing = bpy.data.objects.new('floor', mesh)
    scene.collection.objects.link(thing)
    return thing


def shade(thing, reach):
    """Bakes how much sky each corner sees, then darkens its colour. Corners that belong together share one value, which keeps the file small."""
    mesh = thing.data
    sky = mesh.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER')
    mesh.color_attributes.active_color = sky
    scene.world.light_settings.distance = reach
    bpy.ops.object.select_all(action='DESELECT')
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing
    scene.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    sky = mesh.color_attributes['AO']
    n = len(mesh.loops)
    ao, col, nor, vert = np.empty(n * 4, np.float32), np.empty(n * 4, np.float32), np.empty(n * 3, np.float32), np.empty(n, np.int32)
    sky.data.foreach_get('color', ao)
    paint = mesh.color_attributes['Col']
    paint.data.foreach_get('color', col)
    mesh.corner_normals.foreach_get('vector', nor)
    mesh.loops.foreach_get('vertex_index', vert)
    ao, col, nor = ao.reshape(-1, 4)[:, 0], col.reshape(-1, 4), nor.reshape(-1, 3)
    if ao.max() < 0.2:                                                     # thin railings can be dark on average, a failed bake is black everywhere
        raise RuntimeError(f'{thing.name}: the shading came out black, so nothing was exported')
    if names[0] != 'fleet':                                                # a big roof has corners only at its edges, so their shadow would cover all of it
        for f in mesh.polygons:
            if f.normal.z > 0.3 and f.area > 4:
                ids = list(f.loop_indices)
                ao[ids] = 1 - (1 - ao[ids]) * 0.2
    if names[0] in ('street', 'city', 'works', 'walkbridge', 'life'):                                     # the ends of thin bars sit inside other parts, which would darken the whole bar
        for f in mesh.polygons:
            if min((mesh.vertices[a].co - mesh.vertices[b].co).length for a, b in f.edge_keys) < 0.2:
                ids = list(f.loop_indices)
                ao[ids] = 1 - (1 - ao[ids]) * 0.25
    groups = defaultdict(list)
    for i in range(n):
        groups[(vert[i], *np.round(nor[i], 2), *np.round(col[i, :3], 3))].append(i)
    for ids in groups.values():
        ao[ids] = ao[ids].mean()
    # The far versions have few corners, some hidden inside, so strong shading would smear over whole sides.
    deepest = DEEPEST * 0.35 if thing.name.endswith('_far') else DEEPEST
    col[:, :3] *= (1 - deepest * (1 - np.clip(ao, 0, 1)) ** 1.15)[:, None]
    paint.data.foreach_set('color', col.ravel())
    mesh.color_attributes.remove(sky)
    mesh.color_attributes.active_color = mesh.color_attributes['Col']
    mesh.color_attributes.render_color_index = 0
    return float(ao.min()), float(ao.mean())


def weld(thing):
    """Joins corners that lie on the same spot, so neighbours share them and the file gets smaller."""
    bm = bmesh.new()
    bm.from_mesh(thing.data)
    # Two faces back to back in the same place, such as a wall block's top under a pitched roof, can never be seen.
    pairs = defaultdict(list)
    for f in bm.faces:
        pairs[(*(round(v, 3) for v in f.calc_center_median()), round(f.calc_area(), 2))].append(f)
    hidden = [f for same in pairs.values() if len(same) == 2 and same[0].normal.dot(same[1].normal) < -0.999 for f in same]
    bmesh.ops.delete(bm, geom=hidden, context='FACES')
    before = sum(f.calc_area() for f in bm.faces)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0005)
    after = sum(f.calc_area() for f in bm.faces)
    bm.to_mesh(thing.data)
    bm.free()
    thing.data.shade_smooth()
    thing.data.set_sharp_from_angle(angle=math.radians(38))
    if abs(before - after) > before * 0.001:
        raise RuntimeError(f'{thing.name}: joining corners lost some faces ({before:.1f} to {after:.1f} m2)')


def look_round(bm, first, lifts):
    """Looks at the model from 24 directions. Gives how often each face shows its front and its back, and how many spots were seen.
    The website draws only the front of a face, so a back that shows would be a hole."""
    bm.normal_update()
    bm.faces.ensure_lookup_table()
    tree = BVHTree.FromBMesh(bm)
    corners = [v.co for v in bm.verts]
    mid = (Vector(map(min, zip(*corners))) + Vector(map(max, zip(*corners)))) / 2
    big = max((c - mid).length for c in corners)
    fronts, backs, seen = defaultdict(int), defaultdict(int), 0
    for lift in lifts:
        for turn in range(first, first + 360, 45):
            a, b = math.radians(turn), math.radians(lift)
            away = Vector((math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)))
            right = Vector((-math.sin(a), math.cos(a), 0))
            up = away.cross(right)
            for i in range(56):
                for j in range(56):
                    start = mid + away * big * 2 + right * big * (i / 27.5 - 1) + up * big * (j / 27.5 - 1)
                    spot, normal, face, _ = tree.ray_cast(start, -away)
                    if spot is None:
                        continue
                    seen += 1
                    if normal.dot(away) > -0.02:
                        fronts[face] += 1
                        continue
                    behind, front, _, _ = tree.ray_cast(spot - away * 0.0005, -away, 0.01)   # a front lying on the same spot covers it
                    if behind is None or front.dot(away) <= 0:
                        backs[face] += 1
    return fronts, backs, seen


def limit(name):
    """The most triangles a model may have. art/check.mjs checks the same numbers."""
    return 200 if name.endswith('_far') or name.startswith('r_') else 600 if name.startswith('s_') else 1500 if name.startswith(('b_', 'w_')) else 400 if names[0] == 'city' else 2500


def spare(thing):
    """Roughly how many bytes the file may still grow: 32 for each corner that differs in place, direction or colour, 6 for each triangle."""
    name, mesh = thing.name, thing.data
    most = 12 if name.endswith('_far') else 15 if name.startswith('r_') else 40 if name.startswith('s_') else 80 if name.startswith(('b_', 'w_')) else 100 if names[0] == 'city' else 120
    paint = mesh.color_attributes['Col'].data
    corners = {(l.vertex_index, *(round(v, 2) for v in mesh.corner_normals[l.index].vector), *(round(v, 3) for v in paint[l.index].color[:3])) for l in mesh.loops}
    mesh.calc_loop_triangles()
    return most * 1024 - 1500 - len(corners) * 32 - len(mesh.loop_triangles) * 6


def judge(bm):
    """The share of spots, in hundredths, where a back shows. These directions are never used for mending."""
    _, backs, seen = look_round(bm, 40, (6, 30, 65))
    return 100 * sum(backs.values()) / seen


def mend(thing):
    """Closes holes, worst first and within the triangle limit: a face that shows only its back is turned round,
    and one that shows both sides gets a second face behind it. Keeps the result only if fewer holes are left."""
    bm = bmesh.new()
    bm.from_mesh(thing.data)
    count = lambda: sum(len(f.verts) - 2 for f in bm.faces)
    start, before, bytes_left = count(), judge(bm), spare(thing)
    for first, lifts in ((10, (4, 25, 60)), (25, (8, 35, 75))):
        fronts, backs, _ = look_round(bm, first, lifts)
        bad = sorted((i for i in backs if backs[i] > 2), key=lambda i: -backs[i])   # one or two spots is only a ray slipping through a seam
        turn = [bm.faces[i] for i in bad if fronts[i] * 20 < backs[i]]
        both, room = [], limit(thing.name) - count()
        for f in (bm.faces[i] for i in bad if fronts[i] * 20 >= backs[i]):
            size = len(f.verts) * 32 + (len(f.verts) - 2) * 6
            if len(f.verts) - 2 <= room and size <= bytes_left:
                room -= len(f.verts) - 2
                bytes_left -= size
                both.append(f)
        if turn:
            bmesh.ops.reverse_faces(bm, faces=turn)
        if both:
            new = bmesh.ops.duplicate(bm, geom=both)['geom']
            faces = [g for g in new if isinstance(g, bmesh.types.BMFace)]
            bmesh.ops.reverse_faces(bm, faces=faces)
            bm.normal_update()
            shift = defaultdict(Vector)
            for f in faces:
                for v in f.verts:
                    shift[v] += f.normal
            for v, d in shift.items():
                if d.length > 1e-6:
                    v.co += d.normalized() * 0.002                         # just behind, so the two do not shade each other
    after = judge(bm)
    if after < before:
        bm.to_mesh(thing.data)
        thing.data.shade_smooth()
        thing.data.set_sharp_from_angle(angle=math.radians(38))
        print(f'HOLES {thing.name}: {before:.2f}% before, {after:.2f}% after, {count() - start} triangles added')
    else:
        print(f'HOLES {thing.name}: {before:.2f}% before, {before:.2f}% after, 0 triangles added')
    bm.free()


def export(thing):
    bpy.ops.object.select_all(action='DESELECT')
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing
    bpy.ops.export_scene.gltf(
        filepath=str(MODELS / f'{thing.name}.glb'), export_format='GLB', use_selection=True, export_yup=True, export_texcoords=False, export_normals=True,
        export_tangents=False, export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False)


def stage():
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 900, 560
    scene.view_settings.view_transform = 'Standard'
    sky = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    sky.inputs[0].default_value, sky.inputs[1].default_value = (0.86, 0.9, 0.95, 1), 0.62
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 2.1, 0.12, (math.radians(40), math.radians(16), math.radians(30))
    scene.collection.objects.link(sun)
    eye = bpy.data.objects.new('eye', bpy.data.cameras.new('eye'))
    eye.data.lens, eye.data.clip_end = 70, 2000
    scene.collection.objects.link(eye)
    scene.camera = eye
    return eye


def picture(eye, thing, name, turn, lift):
    size, mid = thing.dimensions, Vector((0, 0, thing.dimensions.z * 0.45))
    far = (max(size.x, size.y, size.z * 1.5) * 1.0 + 1.0) * 2.05
    if names[0] != 'fleet':                                                # buildings: step back until every corner is in the picture
        a, b = math.radians(turn), math.radians(lift)
        away = Vector((math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)))
        right = Vector((-math.sin(a), math.cos(a), 0))
        up, mid, far = away.cross(right), Vector((0, 0, size.z / 2)), 0
        corners = [Vector(c) for c in thing.bound_box]
        for p in corners:
            d = p - mid
            far = max(far, d.dot(away) + abs(d.dot(right)) / 0.24, d.dot(away) + abs(d.dot(up)) / 0.148)
    a, b = math.radians(turn), math.radians(lift)
    eye.location = mid + Vector((math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b))) * far
    eye.rotation_euler = (mid - eye.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = str(SHOTS / f'{name}.png')
    bpy.ops.render.render(write_still=True)


kind = importlib.import_module(names[0])
todo = [f for f in kind.ALL if len(names) < 2 or f.__name__ in names[1:]]
world = bpy.data.worlds.new('sky')
scene.world = world
world.use_nodes = True
ground = floor()
made = []
for draw in todo:
    for far in (False, True) if getattr(kind, 'FAR', True) else (False,):
        k = Body(far)
        draw(k)
        thing = k.build(draw.__name__ + ('_far' if far else ''), centre=getattr(kind, 'CENTRE', True))
        if names[0] != 'fleet':
            weld(thing)
        mend(thing)
        thing.data.calc_loop_triangles()
        made.append(thing)
        print(f'MADE {thing.name}: {len(thing.data.loop_triangles)} triangles, {tuple(round(v, 2) for v in thing.dimensions)} m')
if not draft:
    use_card()
    scene.cycles.samples = 256
    for thing in made:
        for other in made:
            other.hide_render = other is not thing
        low, mean = shade(thing, min(2.0 if names[0] == 'fleet' else 5.0, max(0.5, thing.dimensions.z * 0.8)))
        export(thing)
        print(f'BAKED {thing.name}: open sky {low:.2f} at the darkest corner, {mean:.2f} on average')
eye = stage()
for thing in made:
    for other in made:
        other.hide_render = other is not thing
    if thing.name.endswith('_far'):
        picture(eye, thing, thing.name, -38, 22)
    else:
        picture(eye, thing, f'{thing.name}-front', -38, 18)
        picture(eye, thing, f'{thing.name}-back', 145, 26)
print('DONE')
