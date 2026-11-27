# Dreamscape Assets: Liminal Nocturne

An editable Blender and glTF asset library for the Dreamscape procedural first-person exploration game. Separate assets let the generator make surprising combinations without hiding the inputs or prescribing their meanings.

## Start here

- Open **Previews/contact_sheet.jpg** for the visual index, or **Previews/example_linked_dream.png** for one composition made from the exported game assets.
- Load any file in **Blender/** to customize it. **GLB/** is the shipped Three.js format. GLBs embed the resources they use; preview cameras, lights, and assembled decorations are not part of an individual asset.
- Start procedural placement with **Manifests/asset_catalog.json**. It contains a single row per included asset, exact exported counts, relative files, and normalized glTF-space socket coordinates when numeric positions are available. **Manifests/<category>/** contains detailed per-asset settings, including collider and node information. A socket with `resolve: node_in_glb` is an exported named object; use its world matrix at runtime.
- **Manifests/example_assembly.json** describes one tested arrangement in Three.js axes. Its geometry is documented in **Manifests/route_audit.json**. It is not a script, a full game, or a replacement for a runtime player controller and physics.
- **ART_DIRECTION.md** describes the art and procedural rules. **PRODUCTION_BACKLOG.md** describes the original scope and future work; the catalog, not the backlog, says what is actually included.

## Load an exported asset

Place the extracted `DreamscapeAssets` folder somewhere that your game can serve for HTTP requests (for example `public/DreamscapeAssets` in a Vite project). Use the `GLTFLoader` version that goes with your installed Three.js. Do not apply a second Z-up conversion in the player code.

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const base = '/DreamscapeAssets/';
const catalog = await fetch(base + 'Manifests/asset_catalog.json').then(r => {
  if (!r.ok) throw new Error('Dreamscape asset catalog did not load');
  return r.json();
});
const entry = catalog.assets.find(asset => asset.id === 'lunar_latch');
const { scene: door } = await loader.loadAsync(base + entry.glb);
door.position.set(0, 0, -4); // threshold in the example assembly
scene.add(door); // your application's THREE.Scene

// Inspect extras instead of relying on punctuation surviving name sanitization.
let hinge;
door.traverse(node => { if (node.userData.interactive === 'hinge') hinge = node; });
if (hinge) hinge.rotation.y = 95 * Math.PI / 180;
```

Moving nodes do not automatically animate or update collisions. For repeated static props, consider merging or instancing meshes by material after clipping the active set by room or visibility. Landmark figures can cost considerably more than a prop; use one or cull it when out of sight. See the exported per-asset triangle and primitive counts in the catalog.

## Checks

The included Python manifest builder verifies that files and IDs match, GLBs have valid embedded chunk sizes, previews have PNG headers, and every mesh primitive has positions, normals, UVs, and triangle geometry. It compares recorded and exported triangle counts. The Blender audit reopens the editable sources and independently imports each GLB to compare geometry bounds. The route test opens the door in Blender and checks floor continuity and corridor clearance on the one example path. These are asset acceptance checks, not a browser run of the game.
