# Planetary geology

Five authored landmarks have a surface mesh, an orbital mesh and an editable Blender scene. The accompanying collection contains 63 Dreamscape modules across eight geological families. Open [the comparison sheet](landmark-comparison.jpg) to compare each landmark at identical scale, heading and elevation.

| Landmark | Width × height × depth, m | Surface triangles | Orbital triangles | Shape to preserve |
| --- | ---: | ---: | ---: | --- |
| Ember Caldera | 18.0 × 5.7 × 15.8 | 3,666 | 726 | Broken rim, recessed lava lake and two asymmetric spill channels |
| Surf Gate | 14.8 × 5.7 × 3.8 | 2,548 | 704 | Wide opening, separate western stack and ledges at the tide line |
| Opal Needles | 7.2 × 9.1 × 3.5 | 1,442 | 568 | Tall central crystal, two tilted blue spires and shorter rose satellites |
| Switchback Mesa | 13.9 × 5.9 × 6.5 | 4,252 | 1,236 | High western table descending through two eastern steps |
| Karst Mouth | 12.8 × 4.9 × 7.3 | 2,730 | 1,112 | Double-ended vault, drip-edge teeth and calcite shoulders |

## Keeping a landmark in place

The origin lies at the center of the placement plane. All GLBs use meters and glTF Y-up coordinates. Both detail levels of a landmark share one local frame. The high-detail meshes add edge debris, finer contours and small deposits. The bottom of the rock may extend slightly below grade.

1. Pick the landmark once for each persistent planet and site ID. Store the chosen catalog ID, body-fixed unit direction, ground elevation, heading and uniform model scale with that site. A seeded generator can reproduce the same record in both views.
2. Build the object's world transform from that record. Align local +Y to the same radial or sampled surface normal in both views. Define the heading relative to one stable tangent basis. Near the pole, select a secondary reference axis before taking the cross product.
3. Switch only the mesh reference between `landmarks[].orbit` and `landmarks[].near`. Keep the transform, including heading and any planet-relative size conversion. To size by height, divide the requested height by `sizeM[1]` from the landmark record in both views.
4. Retain the orbital mesh while the detailed GLB loads. Swap them on the same frame after load. A range band between the switch-in and switch-out distances prevents flicker during a stationary approach.

Each record includes a `placement` description, suggested maximum ground slope and labeled local-space `anchors`. The two through-landmarks open along local ±Z. A sampled pedestrian corridor 1.32 m wide and 1.55 m high cleared both versions along Z at native scale. Its center lies at X = 0 for Surf Gate and X = 0.42 m for Karst Mouth. Walkable ground, water level and collision geometry belong to the receiving site. Model the supports and roof separately if the runtime supplies colliders.

## Finding surface modules

[catalog.json](catalog.json) uses paths relative to `planet-art/`. The eight family records list the member IDs, placement surfaces, suggested variation and slope. The module records contain the exact GLB paths, measured world-space bounds, triangle counts and SHA-256 hashes. All measurements use glTF XYZ order.

| Family | Modules | Placement cue |
| --- | ---: | --- |
| Rock | 8 | Bank loose scree against obstacles and bury the underside of erratics. |
| Cliff | 8 | Follow the contour with the long edge so the exposed strata face the drop. |
| Crystal | 8 | Leave space around the crystal habit and turn geode openings toward a path. |
| Arch | 5 | Support both feet and preserve clearance through the middle. |
| Volcanic | 9 | Run flows downhill. Seat cinders and vents into the surrounding field. |
| Coastal | 9 | Put ledges at local tide height and align shelves alongshore. |
| Cave mineral | 8 | Match the source pivot to its floor, shelf, ceiling or bank. |
| Spire | 8 | Align groups to a geological joint while preserving gaps in the skyline. |

Fifty modules reference the supplied Dreamscape files in place under `original/`. Thirteen additional CrystalDepths GLBs under `dreamscape/` are byte-for-byte extracts from the Phase 4 runtime archive. Their catalog records preserve the source member and attachment notes. Original attachment notes use Blender coordinates where indicated. Downward-growing mineral meshes extend toward negative Y in the exported GLB and mount directly beneath the ceiling at their native orientation.

## Editing and verification

Open a file in `source/` to edit the matching landmark. Both detail levels have named collections at the same origin. The orbital collection starts hidden. The meshes use vertex colors and compact PBR materials. Ember Caldera has a separate emissive primitive for the melt.

To regenerate all five scenes and ten GLBs, run Blender in background mode with `--python build_landmarks.py`. To remeasure the exported files, run `build_catalog.py` with Python and NumPy. Supplying `--archive <Dreamscape-Phase-4-and-5-Complete.zip>` also restores the supplemental CrystalDepths files and refreshes available source attachment metadata.

Three orthographic views per landmark gave surface/orbital silhouette intersection-over-union scores of 0.939–0.993. The arch and cave clearance check sampled 81 parallel rays per mesh in each of four GLBs. The comparison sheet shows renders of the shipped GLBs.
