"""Numeric floors and straight/turned clearance in selected shipped GLBs."""
import pathlib
import json
import bpy
from mathutils import Vector

root = pathlib.Path(__file__).resolve().parents[1]
architecture = root/'GLB'/'Architecture'

def imported(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(architecture/(name+'.glb')))
    bpy.context.view_layer.update()

def ray(origin, direction, distance):
    s = bpy.context.scene
    hit, location, _, _, obj, _ = s.ray_cast(
        bpy.context.evaluated_depsgraph_get(), Vector(origin), Vector(direction), distance=distance)
    return hit, location, obj

def walk(name, sections, expect, tolerance):
    imported(name)
    samples, failures = 0, []
    for x,y in sections:
        hit, pos, _ = ray((x,y,5),(0,0,-1),6)
        samples += 1
        if not hit or abs(pos.z-expect(x,y)) > tolerance:
            failures.append([x,y,round(pos.z,4) if hit else None])
    return dict(id=name, floor_samples=samples, failure_points=failures, passed=not failures)

r = [
    walk('tidal_stair',[(x,y/10) for x in (-1,0,1) for y in range(-39,40,2)],lambda x,y:(y+4)/2,.27),
    walk('selenic_bridge',[(x,y/10) for x in (-1,0,1) for y in range(-39,40,2)],lambda x,y:0,.055),
]
imported('meridian_turn')
hits = []
for z in (.2,1.25,2.1):
    for origin, direction in [((0,-1.98,z),(0,1,0)),((0,0,z),(1,0,0))]:
        hit, pos, ob = ray(origin,direction,1.96)
        if hit:
            hits.append([z,ob.name,list(pos)])
r.append(dict(id='meridian_turn', clearance_rays=6, obstacles=hits, passed=not hits))
(root/'Manifests'/'module_audit.json').write_text(json.dumps(r,indent=2)+'\n')
print([(a['id'],a['passed'],len(a.get('failure_points',[]))) for a in r])
if not all(a['passed'] for a in r):
    raise RuntimeError('Module geometry exception; inspect Manifests/module_audit.json')
