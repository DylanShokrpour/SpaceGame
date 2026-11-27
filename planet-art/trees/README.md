# Trees, palms, and bushes

![Nine seed-14 specimens assembled from the runtime modules](specimen-sheet.jpg)

The kit contains 32 fitted GLB modules and nine assembled GLBs. Each finished specimen has its base at ground level and uses glTF metres with +Y up. The Blender source contains the editable module shelf and the nine linked specimen assemblies.

| Family | ID | What the seed changes |
| --- | --- | --- |
| Honeycrown | `honeycrown` | Forked trunk, optional single or forked branch extensions, scalloped crowns and crown spread |
| Mesa Umbrella | `mesa-umbrella` | Low spreading trunk, optional outboard forks and overlapping flat-topped crowns |
| Candlepine | `candlepine` | Bole height, four to six tiers, whorl shape, yaw and taper |
| Tidal Feather Palm | `tidal-feather` | Ringed trunk curve, eight to twelve fronds, leaflet shape and crown spread |
| Pleated Fan Palm | `pleated-fan` | Trunk curve, seven to ten folded fans, fan width and angle |
| Ribbon Palm | `ribbon-palm` | Trunk curve, seven to ten split paddle leaves, leaf length and twist |
| Lantern Myrtle | `lantern-myrtle` | Four or five lateral shoots and independent scale and rotation of amber-fruited sprays |
| Coral Heather | `coral-heather` | Shoot count and spacing, flowering spike density and orientation |
| Ember Aloe | `ember-aloe` | Runner layout, three or four lateral rosettes, folded spear-shaped leaves and coral leaf tips |

## Use in Three.js

Load `tree-factory.js` as a classic script after Three.js or A-Frame. Supply an async `loadPart` callback that resolves each path relative to `planet-art/` and returns a fresh Object3D hierarchy. Instances can share geometry and materials. The factory returns a Group that can be aligned to the terrain normal and scaled to the desired height.

```js
const palm = await PlanetTreeFactory.build("pleated-fan", "island-42", loadPart);
surface.add(palm);
```

`PlanetTreeFactory.familyIds` lists the supported IDs. `PlanetTreeFactory.families` includes the display labels and kinds. `PlanetTreeFactory.plan(id, seed)` returns the same assembly as an ordered node graph without loading meshes. Each node contains the GLB path, parent ID, local translation, quaternion in XYZW order and XYZ scale. Local transforms include the socket offset. Attach each node directly to its parent pivot.

`tree-recipes.json` records the source paths, specimen paths, module sockets, family choices and variation ranges. Each socket is also an empty in its module GLB with its key in `extras.socket`. Palm leaves share the apical bud, with shorter upright inner fronds. Conifer tiers interpolate between the lowest and highest guide sockets. All materials carry `extras.paletteRole` and `extras.tone` for recoloring. The woody kit uses the bark, foliage, fruit and flower roles.

## Edit and rebuild

Open `tree-studio.blend` to inspect or edit individual meshes. The assembled examples share mesh data with their source modules. Select a module root and all its children to export a replacement after moving the module root back to the origin. The factory reads the socket positions baked into the recipe catalog.

To regenerate the module geometry, sockets, examples, catalog and factory data, edit `build_trees.py` and run the following from this folder with Blender 5.1 and Node.js available.

```sh
blender -b --factory-startup --threads 2 --python-exit-code 1 --python build_trees.py
```

The specimen sheet shows seed 14 for every family. The three rows use independently fitted framing so the bushes are large enough to inspect.
