"""Builds the models and preview pictures.

blender --background --factory-startup --python art/build.py -- vehicles
blender --background --factory-startup --python art/build.py -- city
Add names to build only some: ... -- vehicles jeepney bus
"""
import importlib
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['vehicles']
MODELS, SHOTS = HERE.parent / 'public' / 'models', HERE / 'raw' / 'previews'  # Git ignores art/raw
MODELS.mkdir(parents=True, exist_ok=True)
SHOTS.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def export(thing):
    bpy.ops.object.select_all(action='DESELECT')
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing
    bpy.ops.export_scene.gltf(
        filepath=str(MODELS / f'{thing.name}.glb'), export_format='GLB', use_selection=True, export_yup=True,
        export_texcoords=False, export_normals=True, export_tangents=False, export_animations=False,
        export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False)


def stage():
    """Plain daylight and a grey floor, only for the preview pictures."""
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 1000, 640
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('sky')
    scene.world = world
    world.use_nodes = True
    sky = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    sky.inputs[0].default_value = (0.72, 0.82, 0.9, 1)
    sky.inputs[1].default_value = 0.65
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle = 2.2, 0.1
    sun.rotation_euler = (math.radians(42), math.radians(12), math.radians(35))
    scene.collection.objects.link(sun)
    floor = bpy.data.meshes.new('floor')
    floor.from_pydata([(-300, -300, 0), (300, -300, 0), (300, 300, 0), (-300, 300, 0)], [], [(0, 1, 2, 3)])
    ground = bpy.data.objects.new('floor', floor)
    grey = bpy.data.materials.new('floor')
    grey.use_nodes = True
    next(n for n in grey.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (0.42, 0.45, 0.47, 1)
    floor.materials.append(grey)
    scene.collection.objects.link(ground)
    eye = bpy.data.objects.new('eye', bpy.data.cameras.new('eye'))
    eye.data.lens, eye.data.clip_end = 60, 2000
    scene.collection.objects.link(eye)
    scene.camera = eye
    return eye


def picture(eye, thing, name, turn, lift=24):
    size = thing.dimensions
    mid = Vector((0, 0, size.z * 0.46))
    far = max(size.x, size.y, size.z * 1.45) * 2.3 + 0.8
    a, b = math.radians(turn), math.radians(lift)
    eye.location = mid + Vector((math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b))) * far
    eye.rotation_euler = (mid - eye.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = str(SHOTS / f'{name}.png')
    bpy.ops.render.render(write_still=True)


kind = importlib.import_module(args[0])
made = [make() for make in kind.ALL if len(args) < 2 or make.__name__ in args[1:]]
for thing in made:
    export(thing)
    thing.data.calc_loop_triangles()
    print(f'MADE {thing.name}: {len(thing.data.loop_triangles)} triangles, {tuple(round(v, 2) for v in thing.dimensions)} m')

eye = stage()
for thing in made:
    for other in made:
        other.hide_render = other is not thing
    picture(eye, thing, f'{thing.name}-front', -38)
    if args[0] == 'vehicles':
        picture(eye, thing, f'{thing.name}-back', 142)
print('DONE')
