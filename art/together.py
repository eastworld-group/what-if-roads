"""Puts finished model files together in one picture, to see that the pieces join.

blender --background --factory-startup --python art/together.py -- walkbridge      saves art/raw/previews/together-walkbridge.png
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
scene = bpy.context.scene


def paint():
    m = bpy.data.materials.new('paint')
    m.use_nodes = True
    n = m.node_tree.nodes
    c = n.new('ShaderNodeVertexColor')
    b = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = 0.85
    m.node_tree.links.new(c.outputs['Color'], b.inputs['Base Color'])
    return m


def put(name, at=(0, 0, 0), turn=0.0, tilt=0.0, size=(1, 1, 1)):
    """Stands a model at a place. `turn` is around the vertical, `tilt` lifts its +X end; both in radians."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / 'public/models' / f'{name}.glb'))
    for o in set(bpy.data.objects) - before:
        if o.type == 'MESH':
            o.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(-tilt, 4, 'Y') @ Matrix.Diagonal((*size, 1)) @ o.matrix_world
            o.data.materials.clear()
            o.data.materials.append(PAINT)


def ground(x0, x1, y0, y1, colour, z=0.0):
    mesh = bpy.data.meshes.new('ground')
    mesh.from_pydata([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.new('ground')
    m.use_nodes = True
    next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (*colour, 1)
    mesh.materials.append(m)
    scene.collection.objects.link(bpy.data.objects.new('ground', mesh))


def walkbridge():
    put('s_walkbridge_stairs')
    for i in range(3):
        put('s_walkbridge_span', (10.4 + i * 10, 0, 5.0))
    for i in range(4):
        put('s_walkbridge_pillar', (5.4 + i * 10, 0, 0))
    low, n = 10 / 12, 6                                                       # tilted spans down to the ramp
    drop = (5.5 - low) / n
    tilt = math.asin(drop / 10)
    run = 10 * math.cos(tilt)
    for i in range(n):
        mid = Vector((35.4 + run * (i + 0.5), 0, 5.5 - drop * (i + 0.5)))
        put('s_walkbridge_span', mid - Vector((math.sin(tilt), 0, math.cos(tilt))) * 0.5, 0, -tilt)
        if i:
            top = 5.5 - drop * i - 0.5
            if top > 1:
                put('s_walkbridge_pillar', (35.4 + run * i, 0, 0), size=(1, 1, top / 5))
    put('s_walkbridge_ramp_down', (35.4 + run * n + 5, 0, 0))
    ground(-60, 170, -60, 90, (0.62, 0.64, 0.62), -0.02)
    ground(16.5, 34.4, -60, 90, (0.33, 0.35, 0.37))
    put('bus', (21, -9, 0), math.pi / 2)
    put('jeepney', (29, 12, 0), -math.pi / 2)
    return [((-14, -44, 21), (40, 0, 2), 30), ((44, -13, 9), (34, 0, 5), 40), ((112, -16, 7), (92, 0, 1), 35)]


PAINT = paint()
which = sys.argv[sys.argv.index('--') + 1]
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
views = globals()[which]()
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy, sun.data.angle = 3.2, 0.03
sun.rotation_euler = (math.radians(42), 0, math.radians(-35))
scene.collection.objects.link(sun)
scene.world = scene.world or bpy.data.worlds.new('sky')
scene.world.use_nodes = True
sky = next((x for x in scene.world.node_tree.nodes if x.type == 'BACKGROUND'), None)
if sky:
    sky.inputs['Color'].default_value, sky.inputs['Strength'].default_value = (0.75, 0.82, 0.9, 1), 0.7
eye = bpy.data.objects.new('eye', bpy.data.cameras.new('eye'))
scene.collection.objects.link(eye)
scene.camera = eye
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x, scene.render.resolution_y = 1600, 760
scene.view_settings.view_transform = 'Standard'
for i, (place, look, lens) in enumerate(views):
    eye.location = place
    eye.rotation_euler = (Vector(look) - Vector(place)).to_track_quat('-Z', 'Y').to_euler()
    eye.data.lens = lens
    eye.data.clip_end = 1000
    scene.render.filepath = str(ROOT / 'art/raw/previews' / f'together-{which}{i or ""}.png')
    bpy.ops.render.render(write_still=True)
    print('TOGETHER', which, i)
