"""Builds vehicles or street pieces, bakes soft shading on the graphics card, exports them and takes pictures.

blender --background --factory-startup --python art/make.py -- fleet                 everything in fleet.py
blender --background --factory-startup --python art/make.py -- fleet taxi suv_large  only these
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

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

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
    if ao.mean() < 0.2:
        raise RuntimeError(f'{thing.name}: the shading came out black, so nothing was exported')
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
    for far in (False, True):
        k = Body(far)
        draw(k)
        thing = k.build(draw.__name__ + ('_far' if far else ''), centre=getattr(kind, 'CENTRE', True))
        thing.data.calc_loop_triangles()
        made.append(thing)
        print(f'MADE {thing.name}: {len(thing.data.loop_triangles)} triangles, {tuple(round(v, 2) for v in thing.dimensions)} m')
if not draft:
    use_card()
    scene.cycles.samples = 256
    for thing in made:
        for other in made:
            other.hide_render = other is not thing
        low, mean = shade(thing, min(2.0, max(0.5, thing.dimensions.z * 0.8)))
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
