# Planet Parade field assets

Run python launch.py from this project directory. Use I at the hub or on foot.
Use 1–0, the wheel or controller grips for the ten quick slots. Select two inventory cells to swap positions. In the hub, deposit or retrieve stacks at Storage. VR players can assign an item from the chest panel to the selected quick slot.

## Imperial Exchange

Use Shop on the ship terminal. The eleven signs each offer one item. Inspect once, then select the same display again to confirm. Stock is saved and rotates on return from gameplay. The central stage previews the current ship and owned equipment. Generate and Paint change the draft. Save design commits it. Owned yards switches between previously unlocked environments. Pirate Battle starts the existing chase.

Publish assets/Planet-Parade-Imperial-Exchange/imperial-exchange.json and PP_Imperial_Exchange.glb alongside the mining runtime directory. The shop uses the manifest anchors, navigation proxies and ship mount. The optional standalone pedestal models are already embedded in the hall. The mining art is configured through assets/Planet-Parade-Hub-Mining-Assets/runtime/planet-parade-assets.json. Keep path capitalization intact for i6.

The Pulsebore tool uses its origin at Grip_R. Desktop strikes are queued to the authored impact time. VR uses the tracked tip and also accepts the normal interaction button. Deposits and fragments share the manifest palettes, with geometry selected by the site seed. Existing material keys, recipes and mineral names are unchanged.

## Missing colossal assets

Configure fieldArt.giants in cargo.js when the ten planetary creatures arrive. Paths are relative to index.html. Do not use cosmic leviathans or the existing landmark rigs as substitutes.

| World ID | Collectible ID | Mineral |
| --- | --- | --- |
| LushForest | livingVine | Moss jade |
| TropicalCoast | reefPearl | Lagoon opal |
| BioluminescentForest | lumenSpore | Glow quartz |
| VolcanicBadlands | emberCore | Pyrite firestone |
| RomanticHaven | petalResin | Rose garnet |
| AlienWilderness | ancientMineral | Void agate |
| StorybookSweetlands | starSap | Candy beryl |
| Stormlands | stormglass | Arc cobalt |
| GardenAfterRain | rainNectar | Dew emerald |
| DrownedKingdom | tidalGlass | Abyss sapphire |

Each giant needs url, name, family, behavior, habitat, scale, position, yaw,
radius, speed, clip, idle, medium (land, air or water) and maxStep for land,
altitude for air or depth for water. Provide steer(actor, dt) and
placeFeet(actor, dt) for species behavior and rig-specific feet. Use the
actor's normal and forward in planet space and model.scene for bones.
The loader, terrain checks, collision and Atlas hooks are in colossal.js,
survey-wildlife.js and discovery-atlas.js. Actual rig fitting, animation timing,
foot contact, water clearance, collision, behavior and preview still need
verification for each delivered asset.

## Checks

Run node tests/cargo-patrol.cjs, node tests/upgrade-manifest.cjs and
node tests/outpost-fleet.cjs from this directory. These use isolated Chrome
profiles. Also verify scale, grips, ray targets, occlusion and frame time in
a headset after replacing assets.
