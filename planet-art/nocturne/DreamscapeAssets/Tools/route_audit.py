"""Test a linked dream from actual exported meshes in an isolated Blender scene."""
import json
import pathlib
import math
import sys
import bpy
from mathutils import Vector

root = pathlib.Path(__file__).resolve().parents[1]
room_path = pathlib.Path(sys.argv[-1]) if '--' in sys.argv else None
if room_path is None:
    raise SystemExit('Pass the bedroom GLB path after --')
bpy.ops.wm.read_factory_settings(use_empty=True)

def place(path, offset):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    added = set(bpy.data.objects) - before
    for node in added:
        if node.parent not in added:
            node.location += Vector(offset)
    return added

island = root/'GLB'/'Environments'/'env_lodestar_island_01.glb'
gallery = root/'GLB'/'Architecture'/'gallery_of_sleep.glb'
door = root/'GLB'/'Architecture'/'lunar_latch.glb'
place(room_path, (0,0,0))
place(gallery, (0,6,0))
nodes = place(door, (0,4,0))
place(island, (0,12,0))
hinge = next(o for o in nodes if 'HINGE' in o.name)
scene = bpy.context.scene
def shot(origin,direction,distance):
    dep = bpy.context.evaluated_depsgraph_get()
    hit, loc, _, _, obj, _ = scene.ray_cast(dep, Vector(origin), Vector(direction), distance=distance)
    return hit, loc, obj
def cross(y0,y1,x,z):
    return shot((x,y0,z),(0,1,0),y1-y0)
bpy.context.view_layer.update()
closed_hit, closed_at, closed_mesh = cross(3.65,4.35,0,1.25)
hinge.rotation_mode = 'QUATERNION'
from mathutils import Quaternion
# Apply world vertical rotation to the imported leaf. Blender glTF import is Z-up.
hinge.rotation_quaternion = Quaternion((0,0,1),math.radians(95)) @ hinge.rotation_quaternion
bpy.context.view_layer.update()

floor_points = []
for i in range(37):
    y = 2.0+i*.25
    for x in [-.7,0,.7]:
        hit, loc, _ = shot((x,y,.5),(0,0,-1),1.0)
        if not hit or abs(loc.z) > .065:
            floor_points.append([x,y,round(loc.z,4) if hit else None])
obstacles = []
for x in [-.7,0,.7]:
    for z in [.2,1.25,2.1]:
        hit, loc, obj = cross(2,11,x,z)
        if hit:
            obstacles.append(dict(x=x,z=z,hit_y=round(loc.y,4),mesh=obj.name))
r = dict(route=[room_path.stem,gallery.stem,island.stem], hinged_threshold=door.stem,
         closed_center_stopped=bool(closed_hit), closed_mesh=closed_mesh.name if closed_hit else None,
         floor_samples=111, floor_failures=floor_points, clearance_rays=9, obstacles=obstacles,
         note='Neutral rotation and specific 8m room → 4m hallway → 8m island path only. Not a gameplay physics test.')
r['passed'] = bool(closed_hit and not floor_points and not obstacles)
(root/'Manifests'/'route_audit.json').write_text(json.dumps(r,indent=2)+'\n')
print(json.dumps(r,indent=2))
if not r['passed']:
    raise RuntimeError('Linked route did not pass')
