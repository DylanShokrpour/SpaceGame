# Planet Parade | Imperial Exchange

**Import the environment GLB, not the editable .blend.** This archive replaces the visual layer of Uplink Outfitters. It does not patch JavaScript, change inventory, add prices, include another copy of installed merchandise, or move the existing ship/gear UI.

## Migration without changing shop logic

1. Put `PP_Imperial_Exchange.glb` beside the old Uplink GLB in the game's served assets (or give the new art its own directory). Change the art URL only at the existing **Visit shop** entry door/transition. Keep the old asset available for rollback. This replacement is physically larger; don't drop it into the old 13.9 × 14.5 m footprint or overlap hangar geometry. It is intended for the same shop scene/transition, not as a second economy. Use `imperial-exchange.json` for the replacement floor bounds and spawn points.
2. Keep the existing station IDs (`engine`, `stability`, `maneuver`, `hull`, `defense`, `cargo`, `cockpit`, `traversal`, `equipment`, `featured`, `armory`). Find `display_*`, `prompt_*` and the new optional `price_*` nodes after `gltf-model` loads. Their positions differ from the old shop, so **do not keep old hard-coded coordinates**. Use the manifest's `legacyStation` table if the current loader positions items from JSON rather than named nodes. Attach the existing merchandise previews, actions, prices and ownership state. Duplicate pedestal models are not needed at runtime: the full showroom already includes them.
3. At `display_ship`, instance the **currently selected player ship/parts** using the existing Asterline preview/assembly path, and replace only that displayed instance when selection changes. The scene intentionally contains no ship. Fit the preview using its assembled bounds; center X/Z and align min Y to the anchor height. The central display's conservative maximum footprint (before style spacing) is a **6.92 m diameter inscribed circle**; for a ship with width W and depth D, choose `min(1, 6.8 / hypot(W,D))` to avoid rectangular corners overhanging. Use a preview clone and never change the real player ship's size. If you prefer a full-size hologram, test aisle/view clearance per ship. The mounting convention is glTF +Y up, +Z toward the front entrance; if the authored ship nose is −Z, choose a display-only Y rotation.
4. Bind `prompt_customize` and/or `control_customize` to the existing ship customization or gear panel. Optional `control_hull`, `control_engines`, `control_wings`, `control_paint` and previous/next ports can delegate to existing controls; no trade or model switching happens just from loading a GLB. Use `return_hangar` for the already existing return action. Keep desktop and VR input in the current interaction layer. 
5. Use simple floor, wall, platform and stair colliders; do **not** build a collider from the full GLB AABB or all render triangles. The optional sky dome and exterior planets are background only. Validate the player spawn, station trigger directions, rear stair movement and return first in desktop, then in the headset.

## Lighting

The environment uses gold PBR materials, actual crimson accents, and self-emitting window/stage trim. The GLB has no dynamic light rig; keep the hub's render pipeline and add a soft warm key and cool low-intensity fill in the shop scene if needed. An environment/reflection map greatly helps the metallic finish. For VR, start without post-processing and shadow-casting fixture lights. Emissive trim remains visible without bloom. If you want the planet backdrop visible, keep the camera far clip at 150 m or more when in this shop. Do not let the backdrop affect world collision bounds.

## Files

- `PP_Imperial_Exchange.glb`: Complete runtime environment, including the stage, retail plinths, orrery and window scene.
- `PP_Imperial_Exchange.blend`: Editable assembly.
- `PP_Royal_Ship_Customization_Stage.glb` and `PP_Royal_Retail_Plinth.glb`: Optional standalone modules for reuse elsewhere. Do not load these again on top of the complete environment.
- `imperial-exchange.json`: Actual exported names, transforms, proxy collisions and navigation checks.

## Current checkout wiring verified for Astra

- `field-models.js:111–200`: the current standalone shop uses model ID `uplink-outfitters` from `assets/Planet-Parade-Hub-Mining-Assets/runtime/planet-parade-assets.json` and places the room at world X=240. Preserve that parent transform and the `visitOutfitters()` / `exitOutfitters()` snapshot/restore logic. Convert new local spawn and prompt positions through that room parent. Replace the old rectangle (`|x|≤3.65`, `-4.25≤z≤6.55`) and pedestal blocks with the new navigation metadata; do not simply swap URLs and leave the old bounds.
- `asterline.js`: keep routing current store actions. Asterline actions `open-upgrades` / `inspect-{path}` already call `upgradeManifest.open('ship', path)`. The current aliases are **maneuver→maneuverability, defense→shield, cockpit→cockpit-tech**. Keep them.
- `upgrade-manifest.js` Visit shop and `cargo.js` entry points already exist. Keep their routing. Drive the display clone from `shownShip` / `showDraft`, not the active `flightModel`.
- Merge **only** the `uplink-outfitters` entry or use a room-only manifest. Replacing the full existing manifest would disrupt the pickaxe, ore and pickups. Drop/regenerate any cached `storeBuild` or memoized room on asset revision. Do not populate `fieldArt.shop.mounts` with these positions; it is used by the condensed cargo display. There is no new custom-ship save action in this asset delivery.

### Stair and skyline details

The twin rear stair flights (glTF X centers ±8.26 m, width 2.44 m) run from Z≈−10.40 to −14.24; tread rise/run is 0.18/0.32 m, landing Y=2.16 m. The rear landing spans X≈±10.74 and Z≈−16.92 to −14.20. Keep the doors and displays live on the main floor first. If enabling the balcony, the current shop branch must pass the `level` through to its floor sampler and test height-aware snap/teleport; don't treat the overhead stairs as a flat rectangular hole in the ground floor. 
Disable the old radius-48 shop dome fallback when the replacement art is active; this model already supplies its own stars and planets. An opaque fallback dome between the room and these planets will hide the window view.

An alternate height-sensitive stair integration can reuse the premium-yard floor sampler: Asterline's current VR ray tries fixed deck planes for the original room. Pass the current level into the shop floor sampler if you expose the balcony and check stair descent as well as ascent.
