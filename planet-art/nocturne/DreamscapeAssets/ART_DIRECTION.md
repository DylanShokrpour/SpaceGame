# Dreamscape: Liminal Nocturne

The dream should look deliberately built at first glance and quietly impossible at second glance. Let shape do most of the work: stepped plinths, long curves interrupted by fractures, repeated architectural ribs, and silhouettes legible through fog. Treat brass as an artifact of a forgotten architecture and turquoise light as a navigational accent, not a universal outline. Use bright bone and lilac against shadowed plum and slate. Favor simple, matte surfaces with a few deliberate fine details over high-frequency noise. The player should recognize ordinary things (bed, door, stairs, clocks) even when the rules rearrange them.

## Shared production contract

- Source lengths in meters, Blender Z-up. glTF exports Y-up. A Blender point `(x,y,z)` maps to glTF and Three.js `(x,z,-y)`. Manifest entries should explicitly state their coordinate system; do not assume an exported Empty's translation is in Blender axes.
- Walk plane at Blender Z=0. Architecture uses a 4 m horizontal grid; larger elements occupy integer multiples where practical. Passage mouths aim for at least 2 m × 2.5 m clearance. Connect opposing sockets at the same position with inward/outward axes reversed. Read each asset's actual socket positions and whether its geometry is walkable.
- A logical collision proxy can be simpler than the visible surface. Use authored rectangles/boxes/ramps or an explicitly tagged collider. Do not blindly use a decorative mesh as a concave physics collider. For door swings, use hinge nodes and update the runtime collider when appropriate.
- Material slots use glTF-compatible Principled BSDF with plain color, metallic/roughness, and occasional emissive accents. Avoid a Blender-only dependency for essential surfaces. Scene fog, sky and lighting belong to the runtime. Preserve animation pivots.
- Every validated asset ships an editable .blend, self-contained .glb, inspection render, and a manifest entry with usage, geometry statistics and validation. Asset IDs remain stable between revisions.
- In the first lighting pass, try a cool light high to the side, a soft lilac fill, turquoise highlights, and sparse distant fog. Keep navigable steps and threshold edges readable.

## Procedural rules worth testing

Keep 3 constraints in every generated session: a connected walkable route, deliberate clearance around portals, and reachable exits. Vary 3 things: the adjacency of rooms, repeated symbolic motifs, and landmark placement. Introduce a mismatch sparingly (an open door onto a floating island, or a clock in a forest) so it feels intentional without needing a scripted plot. A seed should regenerate the same arrangement for debugging. The generator juxtaposes objects; it does not prescribe what they mean.
