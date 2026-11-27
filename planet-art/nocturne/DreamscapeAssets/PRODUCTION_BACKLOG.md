# Dreamscape production backlog

Use `Manifests/asset_catalog.json` for the positive inventory, not this plan. A row below describes intended coverage, not a completion claim. A themed kit should combine a traversable base, recognizable backdrop, distinctive focal asset and set dressing, reusing appropriate pieces across categories rather than duplicating a mesh under different names.

| Track | Foundation | Next expansions | Remaining target inventory |
| --- | --- | --- | --- |
| Environments | 8 m terrain module, floating island, forest canopy kit via Nature | Empty neighborhood street, surreal garden plot; assemble forest and island configurations | Abandoned city, infinite desert, underwater ruins, moonlit mountains, celestial landscape, endless grasslands; terrain, backdrop, landmarks and decorations for each |
| Architecture | Hallway, standardized hinged doorway, traversable stair | Floating stair segment, bridge, standalone arch, connecting room | Endless stair composition, twisted tower, impossible bridge, giant doorway, abandoned house, chambers, windows, floating buildings, upside-down structures, temple |
| Dream objects | Melting clock and split floating clock | Oversized book, giant key, fractured mirror, floating candle | Floating mirror, paintings/frames, statues, crystals, empty chairs, suspended furniture, abstract sculpture, colossal eye, unusual handle, dream instrument; variants as needed |
| Nature | Dream trees, rock clusters and glow flora | Vines/roots, giant mushroom, hovering rocks, grass or leaves | Broad trees, crystal formations, trunks and branches, unusual plants and organic structures; silhouette variants for repeated placement |
| Interiors | Bedroom shell, bed, bedside furniture | Bookshelf, desk, library shell, lamp | Chairs, tables, wardrobes, cabinets, curtains, windows, antiques, chandeliers, rugs, clocks, frames, books, papers, decorative and abandoned household objects; school and abandoned-building modules |
| Landmarks | Portal with reusable pivots, floating moon | Suspended monumental clock, shifting geometry monument | Floating celestial structure, fractured statue, giant suspended key, floating fragments, dream machine, gravity-defying sculpture, crumbling monument, giant crystal, rotating mechanical structure, puzzle objects |

## Acceptance sequence

1. Assign the next free task on the track; preserve stable IDs and category ownership.
2. Save editable source and GLB, render the asset, inspect readability and record dimensions, materials, triangle count, sockets and collider guidance.
3. Reimport the GLB; reject missing geometry, broken materials, missing UV attributes, misplaced pivots and severe bounds mismatches.
4. Inspect floor alignment and clearance for linked passages. Share the approved batch with the updated catalog and keep unfinished work explicit.

## Release boundaries

This delivery covers the starter sequence and subsequent environment, prop, landmark, and optimization passes. The ten environment themes can draw from the same set of loose foliage, architecture, ground, and landmarks; they are not ten fixed authored levels. The pack does not include the game loop, input, runtime physics, a full scene generator, or exhaustive alternate versions of all items. Further production would add more modular vistas and transition pieces for each biome, larger building interiors and more prop variations tuned to what the first playable generator actually repeats.
