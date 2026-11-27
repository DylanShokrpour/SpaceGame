# Dreamscape planet surfaces

## Run the reference preview

Use Node 22.12+ and run `npm ci` followed by `npm run dev` from the extracted folder. Open the local address printed by Vite. Choose a world and enter a seed, then press Explore. Click the surface for mouse look, use WASD to walk, Shift to run, Space to jump and Escape to release the mouse. The world selector reloads the page to release the previous kit. Use `npm run build` for a type-checked static build. Serve the result over HTTP.

## Handoff prompt for the space-game Codex

Integrate this pack as ten landing environments in the existing space game. Inspect the host project's renderer, coordinate system, planet IDs, scene transitions, movement and collision first. Keep flight, ship upgrades and the host UI. Select the terrain family by explicit world ID and derive the surface seed from the persistent planet ID and landing region. Revisit the same region with the same seed and description.

Start at `src/surface.ts`. Call `createSurface(worldId, seed, description?)` on landing. It returns the seeded World, terrain or realm landscape, optional realm profile, landmarks and the original-biome model collection. Use `src/preview.ts` as a working integration example. For original landmarks call `landmarks.build(teleport, models)`. Place the player at the final world.spawn after construction. Add land.group and landmarks.group to the landing scene. Feed local player X/Z and a perspective camera into land.stream each frame. Advance realm updates, landscape water time, and landmarks. Use the Controller implementation for collision and water-height reference. Release groups, land.dispose(), landmarks.dispose(), listeners, weather, audio, and preview-specific GPU resources on takeoff. Only load the current planet's kit. Keep glTF models at the paths in world-assets.json relative to your public base, or adapt readModel once for your host asset resolver.

World is a finite 960-unit local X/Z heightfield with Y up. Use it in a tangent-plane landing region. Global sphere topology, seamless stitching between regions, orbital rendering and the landing transition belong to the space game. If the host uses a different engine, port the seeded sampler, drainage and placement together so the visual mesh, collision surface, and shorelines agree.

## Source map

- src/generation/world.ts, noise.ts, geology.ts and drainage.ts generate the seed-dependent elevation, slopes, moisture, waterways and spawn data. biomes.ts and realms.ts supply theme defaults. The shared reference code mentions other worlds, but only the ten IDs exported by surface.ts have complete assets here.
- src/generation/placement.ts and density.ts govern biome props and layered placement. src/terrain/groundFoliage.ts, densityInstances.ts, phase6Planting.ts, realmSites.ts and realmLandscape.ts handle instancing, habitat, landmarks, authored compositions and streaming.
- src/terrain/waterGeometry.ts, waterMaterial.ts, fallSpray.ts and landscape.ts implement surface meshes, the animated water/lava materials, waterfalls and shoreline treatment. Keep terrain and water uniforms running together.
- src/dreams contains the sky, lighting, contact and shadow treatment, landmarks and Stormlands ground lightning. reference/main.ts is the original Dreamscape orchestration, including weather timing, flash response, delayed thunder, underwater sky, materials and water lighting. It is a reference excerpt of the project in the form of the original entry file. The small runnable preview has a simpler render loop.
- world-assets.json maps every shipped GLB to a world, path, category and embedded clip names. src/assets holds the matching runtime catalogs, sizes, sockets, rig information and room-floor data. Three cross-world festive dressing models are listed separately because the original generator can reference them.
- Alien Wilderness has five ground wildlife and four hovering wildlife assets in its expansion kit. Follow their existing placement categories and the motion data in realmRig.json. Preserve scene hierarchy when playing glTF clips. bake() exists for static instancing and flattens transforms. Active roaming, herding, targeting, attacks or ship encounters need behavior in the host game.
- The supplied soundtrack files match the selected worlds in reference/soundtrack.ts. ForestJungly is for Lush Forest, Tropical for Tropical Coast, magical for Bioluminescent Forest and Alien Wilderness, romantic for Romantic Haven, happy for Sweetlands and Garden, electricWorld plus loud_thunder for Stormlands, lava for Volcanic Badlands, and murky for Drowned Kingdom. The preview is silent. Start music through the host audio system after player interaction.

## Acceptance checks for the host

Land on each of the ten environments. Check spawn clearance, walking collision, two seeds and repeat visits, especially the waterline on Tropical Coast, underwater lighting in Drowned Kingdom, animated lava, Alien wildlife, and lightning in Stormlands. Verify departure releases the surface and returns control to the ship.
