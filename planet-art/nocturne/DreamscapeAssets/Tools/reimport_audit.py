"""Run: blender -b -t 1 --factory-startup --python-exit-code 1 --python Tools/reimport_audit.py"""
import json
import pathlib
import bpy
from mathutils import Vector

root = pathlib.Path(__file__).resolve().parents[1]
output = []
def geometry():
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    vertices = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    if not vertices:
        raise ValueError("no mesh vertices")
    corners = [[min(v[i] for v in vertices) for i in range(3)], [max(v[i] for v in vertices) for i in range(3)]]
    names = sorted(o.name for o in meshes)
    polygons = sum(len(o.data.polygons) for o in meshes)
    return corners, names, polygons

for glb in sorted((root / 'GLB').glob('*/*.glb')):
    rec = {"asset": glb.stem, "category": glb.parent.name}
    try:
        source = root / 'Blender' / glb.parent.name / f'{glb.stem}.blend'
        bpy.ops.wm.open_mainfile(filepath=str(source))
        original, src_mesh_names, _ = geometry()
        # Clear the source scene before the independent import.
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(glb))
        imported, glb_mesh_names, n = geometry()
        err = max(abs(original[k][i]-imported[k][i]) for k in range(2) for i in range(3))
        rec.update(source_mesh_count=len(src_mesh_names), imported_mesh_count=len(glb_mesh_names),
                   imported_polygons=n, source_bounds_blender_m=original, imported_bounds_blender_m=imported,
                   max_source_to_glb_bounds_delta_m=err, imported_mesh_names=glb_mesh_names)
        if err > 0.04:
            raise ValueError(f'world bounds changed by {err:.3f}m; verify modifiers/source-only collider, or fix exporter')
        rec["passed"] = True
    except Exception as e:
        rec.update(passed=False, error=str(e))
    output.append(rec)
(root / 'Manifests' / 'reimport_audit.json').write_text(json.dumps(output, indent=2)+'\n')
print(f"Dreamscape: {sum(x['passed'] for x in output)}/{len(output)} asset reimports passed.")
if not output or any(not x["passed"] for x in output):
    raise RuntimeError("Dreamscape reimport audit failed")
