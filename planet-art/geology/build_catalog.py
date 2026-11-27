"""Measure the authored GLBs and curatorial selection, and rebuild catalog.json.

Run with NumPy installed. The optional archive argument supplies additional
CrystalDepths GLBs from Dylan's Dreamscape Phase 4 runtime collection.
"""
import argparse
import hashlib
import io
import json
import struct
import zipfile
from pathlib import Path

import numpy as np


HERE = Path(__file__).resolve().parent
ART = HERE.parent

# IDs remain independent of file names and the order of these lists.
FAMILIES = {
    "rock": (
        "Scattered stones and erratics", ["ground", "talus"], [.7, 1.45], 36,
        "Cluster at the foot of outcrops. Seat the lowest face in the ground.",
        """lf_moss_boulder ds3_lush_moss_erratic ds3_lush_rootbound_rock
        ds3_lush_polished_pebble_bar ds4_storm_sharktooth_boulder ds4_storm_scree_fan
        ds5_alien_rough_aliolith_egg_boulder ds5_alien_rindstone_rubble_mantle"""),
    "cliff": (
        "Exposed beds and ledges", ["rim", "escarpment"], [.8, 1.26], 50,
        "Lay the long axis along a contour. Sink the landward edge and leave the fractured face exposed.",
        """ds3_lush_mossy_shelf_escarpment ds3_volcanic_stepped_canyon_sill
        ds4_storm_hanging_strata_ledge ds4_storm_high_shelf_straight ds4_storm_shelf_corner
        ds4_drown_riven_shelf_cliff ds4_sweet_stratified_cake_cliff ds4_sweet_wafer_shelf_overhang"""),
    "crystal": (
        "Crystal habits and geodes", ["ground", "cave-floor"], [.65, 1.35], 29,
        "Use an exposed bed or a cave pocket. Aim open geode faces toward an approach and space clusters by their measured footprint.",
        """ds4_crystal_amethyst_geode_half ds4_crystal_rose_gypsum_cluster
        ds4_crystal_selenite_fishtail ds4_crystal_doubled_scepter_quartz
        ds4_crystal_cubic_fluorite_stair ds4_sweet_sugar_quartz_outcrop
        ds4_sweet_sandwich_cookie_geode ds5_alien_twin_mineral_lamellae"""),
    "arch": (
        "Natural arches and bridges", ["ridge", "coast", "ground"], [.85, 1.18], 18,
        "Support both feet. Rotate around local up to preserve a clear view through the opening.",
        """tc_saltstone_arch vb_lavatube_span ds4_storm_natural_keyhole_arch
        ds4_drown_swimthrough_reef_window ds5_alien_hollowcast_vein_bridge"""),
    "volcanic": (
        "Lava flows, scoria and vents", ["lava-field", "crater-rim"], [.74, 1.32], 34,
        "Place vents on open ground. Align long flows downslope and bank loose cinders against obstacles.",
        """vb_redmouth_vent vb_ropeflow_rind vb_ember_spall vb_blisterscoria
        ds3_volcanic_ropy_flow_toe ds3_volcanic_broken_aa_flow_toe
        ds3_volcanic_pumice_gas_lump ds3_volcanic_welded_ash_bomb ds5_alien_fractured_iron_vent"""),
    "coastal": (
        "Intertidal shelves and sea stacks", ["intertidal", "shallows", "shore"], [.75, 1.27], 28,
        "Register ledges to the local tide line. Run broad shelves alongshore and keep the shelf top partly exposed at low water.",
        """tc_intertidal_limestone tc_shattered_reef_shelf tc_sea_glass_pools
        ds3_coast_wave_cut_bank ds3_coast_tidal_flat_layers ds3_coast_wet_black_basalt
        ds3_coast_scalloped_boulders ds4_drown_split_reef_stack ds4_drown_pillow_basalt_flow"""),
    "cave-mineral": (
        "Cave deposits and mineral crusts", ["cave-floor", "cave-wall", "cave-ceiling"], [.75, 1.20], 25,
        "Use the individual source attachment. Ceiling and wall pieces retain their native mounting pivot. Reserve the passage center for travel.",
        """ds4_crystal_candle_stalagmite_cluster ds4_crystal_limestone_soda_straws
        ds4_crystal_drapery_baconstone ds4_crystal_organ_pipe_flowstone
        ds4_crystal_botryoidal_malachite ds4_crystal_manganese_dendrite_crust
        ds4_crystal_helictite_spray ds4_crystal_rimstone_cascade"""),
    "spire": (
        "Fins, needles and columnar stacks", ["ridge", "shore", "rocky-ground"], [.80, 1.23], 30,
        "Group along a joint direction. Preserve a gap between skyline peaks and bury the shared plinth.",
        """vb_ironlung_needles vb_obsidian_shear ds3_coast_narrow_surf_spires
        ds3_lush_shale_fins ds4_storm_basalt_organ ds4_storm_broken_fin_needle
        ds4_drown_needle_basalt_outcrop ds5_alien_trace_mineral_fin"""),
}

HEROES = [
    ("ember-caldera", "Ember Caldera", "volcanic", "Rust-black cone with a broken rim, glowing lake and forked spill.",
     "Broad volcanic plateau or crater field. Keep the pit and lava spill exposed.", 13,
     {"craterCenter": [-.45,3.85,-.19], "spillToe": [4.1,.4,5.7]}),
    ("surf-gate", "Surf Gate", "arch", "Twin tide-marked feet carry a warm limestone span and a separate western stack.",
     "Seat both feet on the same shore terrace. Align the span alongshore. Tide level can cross the dark basal band.", 10,
     {"passageCenter": [0,1.3,0], "nearApproach": [0,.1,2.5], "farApproach": [0,.1,-2.5]}),
    ("opal-needles", "Opal Needles", "spire", "One tall blue spear, two tilted flank crystals and rose satellites on a dark breccia bed.",
     "Use exposed bedrock in a mineral biome, cave chamber or impact basin. Reserve a clear silhouette around the central point.", 21,
     {"centralTip": [-.46,9.02,-.52], "basalContact": [0,0,0]}),
    ("switchback-mesa", "Switchback Mesa", "cliff", "A red caprock table breaks down into two eastern steps.",
     "Run the beds across a dry contour with the tallest cap at local negative X. Keep the eastern steps clear.", 14,
     {"highTable": [-1.8,5.22,-.8], "eastStep": [5.3,1.48,.4]}),
    ("karst-mouth", "Karst Mouth", "cave-mineral", "A lopsided through-vault carries pale calcite deposits on each shoulder.",
     "Set across a shallow saddle or build terrain around the outer flanks. Both entrances and the center floor need open ground.", 9,
     {"nearEntrance": [0,.10,3.2], "farEntrance": [.8,.10,-3.15], "passageCenter": [.35,1.0,0]}),
]


def unpack(path):
    raw = path.read_bytes()
    magic, version, length, json_len, tag = struct.unpack_from("<4sIII4s", raw)
    assert (magic,version,length,tag)==(b"glTF",2,len(raw),b"JSON"), path
    g = json.loads(raw[20:20+json_len])
    chunk = 20+json_len
    bin_len,bin_type = struct.unpack_from("<I4s",raw,chunk)
    assert bin_type==b"BIN\0" and chunk+8+bin_len==len(raw),path
    return g, memoryview(raw)[chunk+8:]


def accessor(g,buf,index):
    a=g["accessors"][index]
    view=g["bufferViews"][a["bufferView"]]
    dtype=np.dtype({5120:"i1",5121:"u1",5122:"<i2",5123:"<u2",5125:"<u4",5126:"<f4"}[a["componentType"]])
    width={"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4}[a["type"]]
    out=np.ndarray((a["count"],width), dtype=dtype, buffer=buf,
                   offset=view.get("byteOffset",0)+a.get("byteOffset",0),
                   strides=(view.get("byteStride",width*dtype.itemsize),dtype.itemsize))
    if a.get("normalized"):
        return np.maximum(-1,out.astype(float)/np.iinfo(dtype).max)
    return out


def matrix(node):
    if "matrix" in node:
        return np.array(node["matrix"]).reshape((4,4),order="F")
    x,y,z,w=node.get("rotation",[0,0,0,1])
    t=np.eye(4)
    t[:3,:3]=np.array([
        [1-2*y*y-2*z*z,2*x*y-2*w*z,2*x*z+2*w*y],
        [2*x*y+2*w*z,1-2*x*x-2*z*z,2*y*z-2*w*x],
        [2*x*z-2*w*y,2*y*z+2*w*x,1-2*x*x-2*y*y]
    ])*np.array(node.get("scale",[1,1,1]))
    t[:3,3]=node.get("translation",[0,0,0])
    return t


def primitives(g,buf):
    def visit(n,parent):
        node=g["nodes"][n]
        transform=parent@matrix(node)
        if "mesh" in node:
            for p in g["meshes"][node["mesh"]]["primitives"]:
                assert p.get("mode",4)==4
                pos=accessor(g,buf,p["attributes"]["POSITION"])@transform[:3,:3].T + transform[:3,3]
                faces=accessor(g,buf,p["indices"]).reshape(-1,3) if "indices" in p else np.arange(len(pos)).reshape(-1,3)
                assert np.isfinite(pos).all() and faces.max()<len(pos)
                yield pos,faces,p
        for child in node.get("children",[]):
            yield from visit(child,transform)
    for n in g["scenes"][g.get("scene",0)]["nodes"]:
        yield from visit(n,np.eye(4))


def measure(path):
    g,buf=unpack(path)
    parts=list(primitives(g,buf))
    pos=np.concatenate([p[0] for p in parts])
    lo,hi=pos.min(axis=0),pos.max(axis=0)
    assert min(hi-lo)>0
    return {"boundsM":{"min":lo.round(4).tolist(),"max":hi.round(4).tolist()},
            "sizeM":(hi-lo).round(4).tolist(), "triangles":sum(len(p[1]) for p in parts),
            "primitives":len(parts), "bytes":path.stat().st_size,
            "sha256":hashlib.sha256(path.read_bytes()).hexdigest()}


def main(archive):
    wanted={key for *_,ids in FAMILIES.values() for key in ids.split()}
    source={p.stem:p for p in (ART/"original").rglob("*.glb") if p.stem in wanted}
    # Asset-specific attachment metadata is carried across from supplied manifests.
    metadata={}
    old=HERE/"catalog.json"
    if old.exists():
        metadata={p["id"]:p.get("sourcePlacement",{}) for p in json.loads(old.read_text(encoding="utf-8"))["modules"]}
    if archive:
        with zipfile.ZipFile(archive) as outer:
            for phase in (4,5):
                member=f"Dreamscape-Phase-{phase}-Runtime-GLBs.zip"
                with zipfile.ZipFile(io.BytesIO(outer.read(member))) as sub:
                    for name in sub.namelist():
                        stem=Path(name).stem
                        if stem not in wanted: continue
                        if name.endswith(".json"):
                            m=json.loads(sub.read(name))
                            metadata[stem]={k:m[k] for k in ("pivot","placement_surfaces","placement_notes","scale_range") if k in m}
                        if name.endswith(".glb") and stem not in source:
                            path=HERE/"dreamscape"/(stem+".glb")
                            path.parent.mkdir(exist_ok=True)
                            path.write_bytes(sub.read(name))
                            source[stem]=path
                            metadata.setdefault(stem,{})
    for p in (HERE/"dreamscape").glob("*.glb"): source.setdefault(p.stem,p)
    assert wanted==set(source),wanted-set(source)
    result={"version":1, "pathBase":"planet-art/", "units":"meters",
            "coordinates":"glTF, +Y up. Local +Z points toward the front of Karst Mouth.",
            "families":[], "modules":[], "landmarks":[]}
    for family,(title,surfaces,scale,slope,notes,ids) in FAMILIES.items():
        result["families"].append({"id":family,"name":title,"surfaces":surfaces,
            "defaultScaleRange":scale,"maxGroundSlopeDeg":slope,"placement":notes,"moduleIds":ids.split()})
        for key in ids.split():
            path=source[key]
            item={"id":key,"family":family,"path":path.relative_to(ART).as_posix(),**measure(path)}
            if metadata.get(key): item["sourcePlacement"]=metadata[key]
            if path.parent.name=="dreamscape":
                item["sourceMember"]="Dreamscape-Phase-4-Runtime-GLBs.zip!DreamscapePhase4/CrystalDepths/GLB/"+path.name
            result["modules"].append(item)
    for key,name,family,shape,placement,slope,sockets in HEROES:
        near=HERE/"models"/(key+"-near.glb"); orbit=HERE/"models"/(key+"-orbit.glb")
        high,low=measure(near),measure(orbit)
        assert low["triangles"]<high["triangles"] and low["bytes"]<high["bytes"]
        result["landmarks"].append({
            "id":key, "name":name,"family":family,"silhouette":shape,
            "near":near.relative_to(ART).as_posix(),"orbit":orbit.relative_to(ART).as_posix(),
            "blend":"geology/source/"+key+".blend","boundsM":high["boundsM"],"sizeM":high["sizeM"],
            "anchors":{"placement":[0,0,0],**sockets}, "placement":placement,"maxGroundSlopeDeg":slope,
            "levels":{"near":high,"orbit":low}})
    old.write_text(json.dumps(result,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    print(f"Validated {len(result['modules'])} source modules and {len(result['landmarks'])} landmark pairs.")


if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("--archive",type=Path)
    main(ap.parse_args().archive)
