"""Rebuild the read-only GLB inventory with Python 3.10+ (standard library)."""

from collections import Counter, defaultdict
from itertools import product
import json
from pathlib import Path
import re
import struct


HERE = Path(__file__).resolve().parent
ART = HERE.parent
GAME = ART.parent
ORIGINAL = ART / "original"
NOCTURNE = ART / "nocturne" / "DreamscapeAssets"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def game_path(path):
    return path.relative_to(GAME).as_posix()


def words(value):
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def match(value, pattern):
    return bool(re.search(r"\b(?:" + pattern + r")\b", value))


# Keep the source's more specific category as well as a smaller placement family.
FAMILIES = {
    "terrain": "terrain|terrain support|landscape support|bank|terrain rim|terrain and inlays|biotic habitat surface|dessert landforms",
    "geology": "geology|rock|rock formation|geology cluster|boulder|boulder group|scenery rock|terrain scatter|ground scatter|cliff|cliff module|natural arch|fossils and exuviae",
    "tree": "tree|trees|orchard tree|festival trees|sapling|canopy|alien canopy|windswept tree|candy orchard|candy tree|topiary",
    "fungus": "fungus|candycap",
    "deadwood": "deadwood|debris|roots",
    "water": "water garden",
    "landmark": "landmark|landmarks|rare ecology landmarks|storybook landmarks",
    "structure": "architecture|buildings|village buildings|arches|bridges|bridge|pavilions|fountains|facade modules|field structure|garden structure|fence module|cottage module|ruin|ruin module|modular bakery architecture|modular outdoor world interior|sweet crossings|natural crossing|organic structures|path|path module|plaza modules|waterfront|wreck|wreckage|interiors",
    "prop": "artifact|furniture|street furniture|containers|garden and waterfront props|gardening prop|seating and tables|village furnishings|hamlet infrastructure|hanging decor|weather prop|dreamobjects",
    "flora": "flora|foliage|grass|field|groundcover|ground cover|cultivated plant|flowering greenery|biotic groundcover|alien understory|moor vegetation|jelly understory|candybed|confection|candyvine|hedge|shrub|midstory|fern|flower|moss|vine|planter|coral|kelp|anemone|tube|fan|plate|branch|arch",
}
CATEGORY_FAMILY = {key: family for family, keys in FAMILIES.items() for key in keys.split("|")}
NATURAL = {"tree", "flora", "fungus", "deadwood", "geology", "terrain", "water"}


def family_for(asset_id, category, layer):
    name = words(asset_id)
    if asset_id in {"bf_sporefall_veil", "bf_lantern_umbrella", "bf_mycelium_pinweb", "bf_cinder_cups", "bf_chorus_trumpets"}:
        return "fungus"
    if asset_id in {"tc_conch_shell_scatter", "ds4_garden_copper_rain_chain"}:
        return "prop"
    if asset_id in {"vb_soot_tassels", "ds4_garden_cattail_margin", "ds4_garden_lily_pad_raft"}:
        return "flora"
    if match(name, "canal water|saltmirror pool|sea glass pools|springhead basin"):
        return "water"
    if category == "Environments":
        return "terrain"
    if category in ("Support", "scatter", "nests_and_growths"):
        return "prop"
    if match(name, "stump|driftwood|snag|nurse log|hollow ring trunk"):
        return "deadwood"
    if match(name, "puffball|shelfcap|mycelial|fungus|mushroom|ribboncap|spore log"):
        return "fungus"
    family = CATEGORY_FAMILY.get(words(category))
    if family:
        return family
    if match(name, "alder|willow|broadleaf|beech|coconut|palm|cypress|tree|twinned cathedral"):
        return "tree"
    if match(name, "arch|shelter|shrine|ruin|pier|monument|ribspan|gate"):
        return "structure"
    if match(name, "boulder|stones|prism|limestone|reef|needles|obsidian|spall|scree|blisterscoria|ropeflow|vent|cairn|lavatube|peat"):
        return "geology"
    if match(name, "drift"):
        return "terrain"
    if layer in ("groundcover", "banks", "canopy", "shallows") or category == "Nature":
        return "flora"
    return "other"


def original_layers():
    text = (ORIGINAL / "src/generation/biomes.ts").read_text(encoding="utf-8")
    layers = defaultdict(list)
    for prefix, block in re.findall(r"prefix:'([^']*)',(.*?)ground:'#", text, flags=re.S):
        for role, names in re.findall(r"(canopy|groundcover|geology|banks|shallows|ruins|gate|beacon):'([^']*)'", block):
            for name in names.split():
                layers[(prefix + "_" if prefix else "") + name].append(role)
    return layers


def inventories():
    bank = ORIGINAL / "src/assets"
    catalog = read_json(bank / "catalog.json")
    density = {r["id"]: r for r in read_json(bank / "density.json")}
    phases = {r["id"]: r for rows in read_json(bank / "phase6.json").values() for r in rows}
    expansions = {r[0]: r for rows in read_json(bank / "expansion.json").values() for r in rows}
    rigs = read_json(bank / "realmRig.json")
    layers = original_layers()
    for biome, rows in read_json(ORIGINAL / "world-assets.json").items():
        for row in rows:
            key = row["id"]
            source = {}
            if key in density:
                source.update(density[key])
            if key in phases:
                source.update(phases[key])
            if key in catalog:
                source["name"] = catalog[key]["name"]
                source["maxSlope"] = catalog[key]["maxSlope"]
            if key in expansions:
                source["siteTag"] = expansions[key][2]
                source["repeatable"] = expansions[key][3]
            for section, values in rigs.items():
                if key in values:
                    source[section] = values[key]
            if key in layers:
                source["themeRoles"] = layers[key]
            source["manifest"] = game_path(ORIGINAL / "world-assets.json")
            yield ORIGINAL / "public" / row["path"], "original", biome, row, source
    for path in sorted((NOCTURNE / "GLB").rglob("*.glb")):
        manifest = NOCTURNE / "Manifests" / path.relative_to(NOCTURNE / "GLB").with_suffix(".json")
        source = read_json(manifest)
        source["manifest"] = game_path(manifest)
        yield path, "nocturne", "CelestialDreamscape", source, source


def placement_for(key, biome, family, category, source, extras):
    themes = source.get("themeRoles", [])
    descriptions = [str(source.get(k, "")) for k in ("site", "anchor", "snap", "water", "placement_clearance", "procedural_use", "intended_use")]
    descriptions.extend(str(row[k]) for row in extras for k in ("habitat", "placement") if k in row)
    place = words(" ".join(descriptions))
    if category == "Interiors" or "interior" in category.lower():
        habitat = "interior"
    elif key == "bf_sporefall_veil" or match(place, "ceiling mounted|ceiling mount|or ceiling|hang from ceiling|overhead anchor|authored hang anchor"):
        habitat = "ceiling"
    elif match(place, "wall mount|wall face|vertical masonry|wall mounted|vertical wall|trellis or sweet wall"):
        habitat = "wall"
    elif biome == "DrownedKingdom" or match(place, "seabed|submerged|underwater"):
        habitat = "submerged"
    elif key == "ds4_garden_lily_pad_raft" or match(place, "shallow water|shallows|intertidal") or "shallows" in themes:
        habitat = "shallow-water"
    elif key == "ds4_garden_cattail_margin" or match(place, "shoreline|waterline|riverbank|riparian|bankside|shore above water") or "banks" in themes:
        habitat = "shore"
    elif match(place, "floating island|levitating|floating fragment"):
        habitat = "floating"
    elif category in ("Environments", "Architecture") or source.get("sockets") or "module" in category.lower():
        habitat = "modular"
    else:
        habitat = "ground"
    role = ("interior" if habitat == "interior" else "landmark" if family == "landmark" or
            source.get("hero") or any(t in themes for t in ("gate", "beacon")) else
            "surface" if family in ("terrain", "water") else "cluster" if family in ("structure", "tree") else "scatter")
    habitats = [habitat]
    if habitat == "shallow-water" and match(place, "shoreline|shore|bank"):
        habitats.append("shore")
    if habitat == "shallow-water" and match(place, "moist ground"):
        habitats.append("ground")
    placement = {"habitat": habitat, "habitats": habitats, "maxSlopeDegrees": source.get("maxSlope", source.get("slope"))}
    for k in ("site", "siteTag", "water", "depth", "anchor", "snap", "sockets", "sockets_local_m",
              "placement_clearance", "procedural_use", "intended_use", "pivot", "origin", "orientation",
              "pivot_details", "decoration_anchors", "repeatable", "levels", "themeRoles", "layer", "hero"):
        if source.get(k) not in (None, "", [], {}):
            placement[k] = source[k]
    return role, placement


FORMATS = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read_glb(path):
    raw = path.read_bytes()
    magic, version, total, length, section = struct.unpack_from("<4s4I", raw)
    if (magic, version, total, section) != (b"glTF", 2, len(raw), 0x4E4F534A):
        raise ValueError(f"Malformed GLB header: {path}")
    doc = json.loads(raw[20:20 + length])
    blen, tag = struct.unpack_from("<II", raw, 20 + length)
    if tag != 0x004E4942 or 28 + length + blen != len(raw):
        raise ValueError(f"Malformed binary chunk: {path}")
    return doc, memoryview(raw)[28 + length:]


def values(doc, buf, index):
    acc = doc["accessors"][index]
    if "sparse" in acc:
        raise ValueError(f"Sparse accessor {index} requires expansion")
    view = doc["bufferViews"][acc["bufferView"]]
    code = acc["componentType"]
    fmt = struct.Struct("<" + FORMATS[code] * WIDTH[acc["type"]])
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = view.get("byteStride", fmt.size)
    end = start + (acc["count"] - 1) * stride + fmt.size
    if end > view.get("byteOffset", 0) + view["byteLength"]:
        raise ValueError(f"Accessor {index} exceeds its view")
    rows = (fmt.iter_unpack(buf[start:end]) if stride == fmt.size else
            (fmt.unpack_from(buf, start + i * stride) for i in range(acc["count"])))
    if not acc.get("normalized"):
        return rows
    divisor = {5120: 127, 5121: 255, 5122: 32767, 5123: 65535, 5125: 4294967295}[code]
    return (tuple(max(-1, value / divisor) for value in row) for row in rows)


IDENTITY = (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)


def local_matrix(node):
    if "matrix" in node:
        return node["matrix"]
    x, y, z, w = node.get("rotation", [0, 0, 0, 1])
    sx, sy, sz = node.get("scale", [1, 1, 1])
    return [(1 - 2*y*y - 2*z*z)*sx, (2*x*y + 2*w*z)*sx, (2*x*z - 2*w*y)*sx, 0,
            (2*x*y - 2*w*z)*sy, (1 - 2*x*x - 2*z*z)*sy, (2*y*z + 2*w*x)*sy, 0,
            (2*x*z + 2*w*y)*sz, (2*y*z - 2*w*x)*sz, (1 - 2*x*x - 2*y*y)*sz, 0,
            *node.get("translation", [0, 0, 0]), 1]


def world_bounds(doc, buf):
    # Nodes can reference a mesh multiple times at different transforms.
    lower = [float("inf")] * 3
    upper = [-float("inf")] * 3

    def visit(index, parent):
        node = doc["nodes"][index]
        local = local_matrix(node)
        world = [sum(parent[k*4 + r] * local[c*4 + k] for k in range(4))
                 for c in range(4) for r in range(4)]
        for prim in doc["meshes"][node["mesh"]]["primitives"] if "mesh" in node else []:
            idx = prim["attributes"]["POSITION"]
            acc = doc["accessors"][idx]
            # For axis-aligned transforms the extrema of each attribute are exact.
            aligned = all(sum(abs(world[k*4 + r]) > 1e-8 for k in range(3)) <= 1 for r in range(3))
            points = product(*zip(acc["min"], acc["max"])) if aligned else values(doc, buf, idx)
            for x, y, z in points:
                for r in range(3):
                    val = world[r]*x + world[4+r]*y + world[8+r]*z + world[12+r]
                    lower[r] = min(lower[r], val)
                    upper[r] = max(upper[r], val)
        for child in node.get("children", []):
            visit(child, world)

    for root in doc["scenes"][doc.get("scene", 0)]["nodes"]:
        visit(root, IDENTITY)
    return {"min": rounded(lower), "max": rounded(upper), "size": rounded(b-a for a, b in zip(lower, upper))}


def rounded(numbers):
    return [round(x, 5) or 0 for x in numbers]


PROTECTED = "eyes?|pupils?|irises|oculus|lens|windows?|panes?|glass|lamps?|emissive|phosphor|glow|glowing|lights?|brass|copper|metal|gold|silver|gilt|iron|hardware|doors?|signs?|glyphs?|runes?|symbols?|outlines?|pivots?|collision|colliders?|sockets?|stairs?|roofs?|masonry|planter|pottery|ceramic"
BARK = "bark|trunks?|woody fiber|wood sap|cutwood|heartwood|lignin|wood grain|timber|driftwood"
LEAF = "leaf|leaves|leaflets|foliage|fronds?|moss|mosses|lichen|blades|grasses|needles|reed|kelp"
BLOOM = "flowers?|blossoms?|petals?|florets?|gills?|fungal skin"
STONE = "stone|stones|basalt|slate|schist|flint|scoria|dolomite|granite|limestone|sandstone|shale|obsidian|chalk|pumice|quartzite|breccia|gneiss|rock|lava rock"
GROUND = "soil|loam|peat|sand|silt|clay|ash|mud|alluvium"
COLD = "ice|permafrost|frost|snow|glacial"
GEM = "crystal|crystals|quartz|amethyst|calcite|selenite"
DECOR = "jewels?|ornament|painted|trim|stripe|marking|inlay|hardware|sugars?|icing|candy|fondant|chocolate"


# Reviewed against default-pose vertex groups, exporter material slots and the
# source Nature manifests. The hex notation identifies exact sRGB8 author paint.
# Keep seed cords, marker rings, core glow and bedrock independent of the canopy.
VESPER = {"bark": "38293e 3f354b 544052 554558 705565 715b69 88757c",
          "foliage": "514766 726389 9a8ab0 beacc8"}
REVIEWED_PAINT = {
    "vesper_fan_tree": VESPER,
    "vesper_fan_tree_lod1": VESPER,
    "wanderbough_tree": {"bark": VESPER["bark"], "foliage": "4a4359 655873 756589 9884a3 aa99b2"},
    "glass_scribe_fern": {"foliage": "405468 58778a 74a6ad a7cfc9 d7e4d8"},
    "hushbell_flora": {"foliage": "557976 7ea49a", "flora": "a79eae c9bdbf e1d3c4"},
    "inward_prism_cluster": {"crystal": "3c5265 4f697f 688d9b 96b3b6 b9d0ca dce2d3 62516a 805e85 a07c9e c0a4bb",
                             "stone": "454455 61576a 817487 a698aa"},
    "ribboncap_elder": {"flora": "5c425b 78546a 936477 9f8798 b2808c c5acb7 e2d2c9"},
}


def swatch_srgb(rgb):
    return bytes(round(255*(12.92*v if v <= .0031308 else 1.055*v**(1/2.4)-.055)) for v in rgb).hex()


def paint_masks(key, family, role, mesh, material, palette):
    """Return disjoint swatches. All unselected colors and paint channels stay authored."""
    mat = words(material.get("name", ""))
    part = words(mesh)
    optical = {"KHR_materials_transmission", "KHR_materials_volume", "KHR_materials_iridescence",
               "KHR_materials_emissive_strength", "KHR_materials_dispersion"}
    if any(material.get("emissiveFactor", [])) or optical.intersection(material.get("extensions", {})) or material.get("alphaMode", "OPAQUE") != "OPAQUE":
        return [], "emission, optical effect, or transparency"
    if material.get("pbrMetallicRoughness", {}).get("baseColorTexture"):
        return [], "authored base-color texture"
    if match(mat, PROTECTED) or match(part, "eyes?|pupils?|irises|oculus|windows?|glazing|signs?|symbols?|inscriptions?|colliders?|sockets?|removable dressed planter"):
        return [], "protected visual or interaction detail"
    if family not in NATURAL or role == "landmark":
        # Standalone, unambiguously botanical submeshes may be tinted independently.
        if not (match(part, LEAF) and match(mat, LEAF)):
            return [], "authored prop, structure, or landmark identity"
    if match(mat, DECOR) and "pigment hand painted satin" not in mat:
        return [], "authored decorative accent"
    channel = None
    for pattern, result in [(LEAF, "foliage"), (BLOOM, "flora"), (BARK, "bark"), (COLD, "ice"),
                            (GEM, "crystal"), (STONE, "stone"), (GROUND, "soil"), ("water|water surface", "water")]:
        if match(mat, pattern):
            channel = result
            break
    if palette is None:
        if not channel and family in ("flora", "tree", "fungus"):
            if match(part, "trunks?|rootstock|woody branches") and not match(part, "canopy|leaves|fruit"):
                channel = "bark"
            elif match(part, "cultivated crown|leaf blades|leaf fans|palm crown|swaying crown|fronds") and not match(part, "buds|fruit|flower|blossom"):
                channel = "foliage"
        return ([{"mode": "material", "channel": channel}], None) if channel else ([], "unassigned material")

    # A joined export can retain only its first component's name. Mixed generic
    # paint never inherits a channel from the mesh name alone.
    generic = mat in ("foliage vertex palette", "field pigments opaque matte vertex color",
                      "brineglass facet colors", "pigment hand painted satin")
    masks = defaultdict(list)
    reviewed = {}
    if mat == "pigment hand painted satin":
        reviewed = {code: channel for channel, codes in REVIEWED_PAINT.get(key, {}).items() for code in codes.split()}
    for rgb in sorted(palette):
        r, g, b = rgb
        green = g > max(r*1.14, b*1.17) and g > .04
        reddish_wood = r > g*1.13 and g > b*1.06
        selected = channel
        if reviewed:
            selected = reviewed.get(swatch_srgb(rgb))
        elif generic:
            selected = None
            if family in ("flora", "tree") and green and not match(part, "blossoms?|fruit|flowers?|planter|vessel|stone"):
                selected = "foliage"
            if mat == "foliage vertex palette" and match(part, "blossoms|petals") and r > max(g*1.25, b*1.05):
                selected = "flora"
        elif mat == "lf bark":
            selected = "foliage" if green else "bark" if reddish_wood else None
        elif mat in ("lf stone", "ln env stone"):
            selected = None
            if mat == "lf stone" and not green:
                selected = "stone"
            if match(part, "hanging permafrost|ice floe") and b > r:
                selected = "ice"
        if selected:
            masks[selected].append(list(rgb))
    return ([{"mode": "vertex", "channel": key, "colors": colors} for key, colors in masks.items()],
            None if masks else "mixed or unassigned vertex paint")


def mesh_usage(doc, index, mesh):
    nodes = [i for i, n in enumerate(doc["nodes"]) if n.get("mesh") == index]
    if any("skin" in doc["nodes"][i] for i in nodes) or any("targets" in p for p in mesh["primitives"]):
        use = "retain deformation rig"
    elif doc.get("animations"):
        use = "retain animated hierarchy"
    elif len(nodes) > 1:
        use = "shared mesh with authored instance transforms"
    elif len(doc["meshes"]) == 1:
        use = "whole silhouette"
    else:
        use = "distinct assembly component; retain authored node transform"
    return {"nodes": nodes, "use": use}


def audit(path, pack, biome, row, source):
    doc, buf = read_glb(path)
    key = row["id"]
    category = row["category"]
    family = family_for(key, category, next(iter(source.get("themeRoles", [])), None))
    extras = [n["extras"] for n in doc["nodes"] if isinstance(n.get("extras"), dict)]
    role, placement = placement_for(key, biome, family, category, source, extras)
    scale = source.get("scale", [1, 1] if role in ("landmark", "interior") or family in ("structure", "prop", "terrain") else [.9, 1.1])
    materials = doc.get("materials", [])
    meshes, channels, swatches = [], [], {}
    for mi, mesh in enumerate(doc["meshes"]):
        primitives = []
        for pi, primitive in enumerate(mesh["primitives"]):
            attrs = primitive["attributes"]
            acc = doc["accessors"][attrs["POSITION"]]
            element_count = doc["accessors"][primitive["indices"]]["count"] if "indices" in primitive else acc["count"]
            mode = primitive.get("mode", 4)
            tris = element_count // 3 if mode == 4 else max(0, element_count-2) if mode in (5, 6) else 0
            material_index = primitive.get("material")
            material = {} if material_index is None else materials[material_index]
            colored = attrs.get("COLOR_0")
            palette = None
            record = {"material": material_index, "attributes": attrs, "vertices": acc["count"], "triangles": tris}
            if colored is not None:
                if colored not in swatches:
                    swatches[colored] = Counter(tuple(rounded(c[:3])) for c in values(doc, buf, colored))
                palette = swatches[colored]
            masks, reason = paint_masks(key, family, role, mesh.get("name", ""), material, palette)
            if reason:
                record["paletteLock"] = reason
            for mask in masks:
                channels.append({"mesh": mi, "primitive": pi, "material": material_index, **mask})
            primitives.append(record)
        meshes.append({"name": mesh.get("name", ""), "primitives": primitives, "reuse": mesh_usage(doc, mi, mesh)})

    paint = {}
    for index, colors in swatches.items():
        a = doc["accessors"][index]
        paint[index] = {"type": a["type"], "componentType": a["componentType"], "normalized": a.get("normalized", False),
                        "vertices": a["count"], "distinctRGB": len(colors), "frequent": colors.most_common(6),
                        "minRGB": list(map(min, zip(*colors))), "maxRGB": list(map(max, zip(*colors)))}
    nodes = [{k: n[k] for k in ("name", "mesh", "children", "translation", "rotation", "scale", "matrix", "skin", "extras") if k in n}
             for n in doc["nodes"]]
    clips = [clip.get("name", "") for clip in doc.get("animations", [])]
    if pack == "original" and clips != row["clips"]:
        raise ValueError(f"Manifest / embedded clip mismatch: {path}")
    collision = {k: source[k] for k in ("solid", "collision", "collision_notes", "colliders", "collider_note", "collider_notes") if k in source}
    variation = {k: source[k] for k in ("variant", "variant_group", "variant_state", "lod", "runtime_lods", "lod_of", "lod_level", "recommended_switch_m", "display_only", "season", "family", "motion", "roofs") if source.get(k)}
    variation["scaleSource"] = "source" if "scale" in source else "placement default"
    variation["palettePolicy"] = "listed primitives and swatches only" if channels else "authored colors"
    return {"id": key, "path": game_path(path), "name": source.get("name", key.replace("_", " ")),
            "pack": pack, "biome": biome, "category": category, "family": family, "role": role,
            "scaleRange": scale, "variation": variation, "placement": placement, "collision": collision,
            "sourceManifest": source["manifest"], "bounds": world_bounds(doc, buf), "materials": materials,
            "meshes": meshes, "nodes": nodes, "sceneRoots": doc["scenes"][doc.get("scene", 0)]["nodes"],
            "clips": clips, "vertexColors": paint, "paletteChannels": channels}


def main():
    assets, wildlife, paths = [], [], set()
    for path, pack, biome, row, source in inventories():
        if path in paths:
            raise ValueError(f"Duplicate source path: {path}")
        paths.add(path)
        if "wildlife" in row["category"].lower():
            wildlife.append({"id": row["id"], "path": game_path(path), "biome": biome, "pack": pack,
                             "category": row["category"], "clips": row["clips"]})
        else:
            assets.append(audit(path, pack, biome, row, source))
    files = set(ORIGINAL.rglob("*.glb")) | set(NOCTURNE.rglob("*.glb"))
    if files != paths:
        raise ValueError(f"Inventory mismatch: {files ^ paths}")
    # Separate lines per asset keep the manifest compact and diffs local.
    options = {"ensure_ascii": False, "allow_nan": False, "separators": (",", ":")}
    header = {"version": 1, "units": "meters", "up": "Y", "boundsSpace": "default scene, authored rest pose",
              "paletteChannels": ["foliage", "bark", "stone", "soil", "flora", "water", "ice", "crystal"],
              "paintEncoding": "RGB in decoded linear glTF COLOR_0, rounded to five decimals. Preserve all unmatched colors, alpha, emissive and PBR parameters.",
              "missingCollision": "No authored collision record in the supplied metadata."}
    out = HERE / "original-assets.json"
    tmp = out.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(header, **options)[:-1] + ',"assets":[\n')
        f.write(",\n".join(json.dumps(a, **options) for a in assets))
        f.write('\n],"wildlife":' + json.dumps(wildlife, **options) + "}\n")
    tmp.replace(out)
    print(f"{len(assets)} environment assets, {len(wildlife)} wildlife IDs, "
          f"{sum(bool(a['paletteChannels']) for a in assets)} assets with editable palette channels")


if __name__ == "__main__":
    main()
