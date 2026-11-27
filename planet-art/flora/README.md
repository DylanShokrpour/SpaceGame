# Modular planetary flora

![Five assembled specimens, from a sugarflare flower on the left to a prismfern on the right](flora-preview.png)

The preview shows seed 1 for each family. Each folder contains individual GLB parts, three ready-to-place specimen GLBs, and an editable Blender file with parts and specimens in named collections. The shared palette uses solid faceted materials. Each mesh includes its own geometry, normals, and materials.

| Family ID | Specimen | How the seed changes its structure |
| --- | --- | --- |
| `sugarflare` | Meadow flower | A single or forked stem carries one or two heads. Each head can be a layered sunwheel or an upright star cup with stamens. |
| `inkcap` | Gilled mushroom | A single stipe or a nurse stipe supports one or two independent caps. A pleated parasol has a broad rim and radial gills. An ink bell has a narrow, scalloped crown. |
| `tidepitcher` | Alien pitcher plant | One or two shoots grow from a rosette. Each carries an open pitcher with a raised lid or a curled frond with colored buds. |
| `ribbonroot` | Surface root and vine | A heart sends out two or three runners. Runners extend or fork for up to two branch levels. Every free end receives a coiled tip. |
| `prismfern` | Crystal vegetation | A geode has one or three growth sites. Each supports a lance, a six-petal crystal lotus, or a prism fork bearing two terminals. |

## Place a specimen

Load `flora.js` as a classic script after Three.js or A-Frame. The host supplies an asynchronous loader that returns a fresh Object3D or GLTFLoader result for each requested path. Paths are relative to `planet-art/`. Cache loaded prototypes and clone their scene hierarchies per call. Geometry and materials can be shared until a specimen needs a unique color.

```js
const loader = new THREE.GLTFLoader();
const prototypes = new Map();
function loadPart(path) {
  if (!prototypes.has(path)) {
    prototypes.set(path, loader.loadAsync("planet-art/" + path)
      .catch(error => { prototypes.delete(path); throw error; }));
  }
  return prototypes.get(path).then(gltf => gltf.scene.clone(true));
}

const flower = await PlanetFlora.assemble("sugarflare", 1, loadPart);
scene.add(flower);
```

`PlanetFlora.families` returns the five IDs. `PlanetFlora.plan(familyId, seed)` returns the ordered instance records without loading assets. Integer seeds are unsigned 32-bit values. String seeds are hashed with FNV-1a over Unicode code points. Apply translation, scale and surface-normal alignment to the returned group.

## Assemble from the manifest

`flora.json` contains the module paths, ordered root and terminal choices, available branches, socket transforms, source paths, and example assembly graphs. Module origins sit at the base joint. glTF uses metres and +Y up. Each socket matrix is local to its owning module and stored in glTF column-major order. A socket includes its attachment point, growth direction, and designed scale. To place a child, multiply the parent world matrix by the socket matrix, then by the child's local +Y roll. Load the child's mesh with its original local transform. The GLBs also include named empty nodes whose `extras.socket` identifies the same sockets.

The seed selects a root first, then visits its sockets depth first in manifest order. Each eligible socket has a 48% chance of growing a branch. Ribbonroot always grows a branch at the heart. The socket takes a terminal when it reaches the branch depth limit. Each choice advances the shared Mulberry32 generator once, including a choice from a single-element list. Runner rolls range from −0.57 to +0.57 radians. Other modules can turn through a full circle. The Python and JavaScript implementations share this draw order.

Material extras expose `paletteRole` (`foliage`, `flower`, `bark` or `crystal`) and `tone` (`shadow`, `base`, `light` or `accent`). The material names retain the authored color for direct use.

## Edit and rebuild

Open a family's `.blend` file to edit a module. The collections contain the module shelf and assembled specimens. Instances share mesh data within the file. Keep the module origin and socket transforms when exporting a replacement. The procedural source for all five libraries is `grow_flora.py`. With Blender 5.1 on the path, run the following from this folder.

```sh
blender -b -t 2 --factory-startup --python-exit-code 1 -P grow_flora.py
```

The default command rebuilds all 22 parts, specimens for seeds 1, 8 and 23, the five Blender libraries, and both catalogs. To rebuild selected examples for one family, append `-- --family ribbonroot --seeds 1 8 23`. Regeneration writes the procedural geometry over matching output files, so keep hand-edited Blender copies under a different name. The generator checks exported mesh primitives, palette roles, sockets, assembly links, and source files before writing the catalogs.
