# Planet Parade surface art

Start with **planet-art-manifest.json**. It links the original asset inventory, modular recipes, geological families and weather components. The folder can be served with the game's ordinary HTTP server. The browser uses the copy of Three.js and GLTFLoader bundled with A-Frame.

## How a planet gets its art

1. The survey's theme and world code seed its geography. Surface cells and landmarks receive their own seeds. Returning to a cell reproduces its choices without drawing from the flight game's random stream.
2. SurveyDressing asks PlanetArt to place objects in a cell. A model's local positive Y points away from the planet. Plants and loose rocks sit on their bases at their authored scale, with seeded size variation. Geological landmarks use a shared authored origin and the near model's height for both levels of detail, so the base stays still during approach.
3. The theme lists in the manifest select compatible plant families. PlanetTreeFactory.plan and PlanetFlora.plan produce a list of modules and their attachment transforms. Their build and assemble methods load only the modules in that plan. Separate standalone specimens provide references for the generated shapes.
4. Preserved models can also populate suitable ground, shore and underwater habitats. The inventory records source mesh and material indices, animation clips, placement limits and available collision data. A collision entry describes source metadata. Gameplay terrain clearance comes from the same height sampler used to draw the globe.
5. PlanetPaint reads approved material roles or exact vertex-color masks. It clones the affected material or geometry before editing it. Unlisted colors preserve authored details. For a masked vertex it recolors the RGB channels and retains alpha. The asset cache belongs to one planet so its palette cannot leak into another world.
6. The renderer reuses geometry and materials while any visible cell needs them. Each animated original instance uses its own mixer and first authored clip. Leaving a cell releases its art. Leaving a world releases its remaining art and pending loads.

## File map

| Folder or file | Use |
| --- | --- |
| original/ | Preserved ten-world archive, including world-assets.json and the original reference implementation. Runtime models are under public/. |
| nocturne/ | Preserved Liminal Nocturne GLBs, Blender sources, manifests and art references. |
| catalog/original-assets.json | Inventory of both packs. Asset paths resolve from the game directory. The separate wildlife array is excluded from placement. |
| trees/ | Tree, palm and shrub modules, recipes, reference specimens, Blender studio and authoring script. |
| flora/ | Socket-based flower, fungus, alien plant, root and crystal vegetation families with editable sources. |
| geology/ | Geological modules, paired orbital and near landmarks, bounds, attachment references and editable Blender files. |
| weather/ | Water, lava and atmosphere components, palette roles, animation definitions and editable sources. |
| planet-art.js and planet-paint.js | Browser model loader, placement, instance lifetime and selective recoloring. |

For deployment, preserve the relative paths to the JSON, scripts and runtime GLBs. Blender sources, Python authoring scripts, previews and the original Dreamscape website sources are for local editing and reference. The game can run without serving those files. To extend a family, edit its Blender source, rebuild its module exports and update its recipe or catalog. Preserve existing IDs so a saved world code still refers to the same design choices.

## Planet pigments
The survey palette supplies a color for each supported role. Original models use the material slots or exact vertex-color groups recorded in the catalog. Tree and flora modules can declare a material's `paletteRole` and `tone` in glTF extras. Other pigments retain the authored color. For a model in `catalog/fixed-pigments.csv`, separate the intended leaves, bark or petals into named, tagged material slots in Blender, or supply an audited vertex-color mask for that primitive. A painted texture with multiple roles on one surface needs separate masks or slots. Keep windows, eyes and other fixed details outside those masks.
