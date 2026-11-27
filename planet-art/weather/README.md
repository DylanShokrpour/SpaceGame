# Water and atmosphere

[View the exported components](weather-components.jpg). [Component dimensions and file paths](components.json) use metres and resolve from `planet-art/`. Every new mesh has an editable Blender scene and an embedded-material GLB. Blender uses Z up. The exported GLBs use Y up.

## Placement

| Component | Placement |
| --- | --- |
| Tidal swell | Seat the crest base at the waterline. Rotate around Y to face the breaking direction. Scale alternate groups along X to vary their width. |
| River reach | Join at local Z −2 and +2. Both open ends have the same width and centerline. Set the bank height slightly above the ribbon edge. |
| Waterfall curtain | Set the origin at pool grade. Place the 2.6 m lip at the upstream sill. The sheet flows toward local +Z. Impact rings and physical drops are included. |
| Lava runnel | Join the four-metre strips along local Z. Sink the perimeter underneath basalt or bank meshes. Exposed seams and crust rafts have independent materials. |
| Cumulus | Set the base at cloud altitude. Rotate and vary its width, depth and scale between repeats. |
| Storm shelf | Place the broad dark underside above the observer. Stretch X along the advancing front. |
| Volcanic plume | Seat the origin in a vent. Rotate the leaning column toward the prevailing wind. |

## Use in a Three.js scene

`weather-module.js` exports `createWeather`, `weatherPalette` and `colorWeatherAsset`. Use the Three.js instance provided by the game. The global scene and renderer belong to the caller.

```js
import {createWeather, colorWeatherAsset} from "./planet-art/weather/weather-module.js";

const weather = createWeather(THREE, {
  theme: globe.theme.id,
  seed: globe.seed,
  palette: globe.palette,
  radius: 75,
  height: 45,
  surface: {
    root: planetRoot,
    radius: globe.radius,
    normal: globe.spawn,
    heightAt: normal => globe.height(normal)
  }
});
scene.add(weather.group);

// Use a loaded GLB instance for a placed river, changing only its WX materials.
const riverPaint = colorWeatherAsset(THREE, riverInstance, {
  theme: globe.theme.id, seed: globe.seed, palette: globe.palette
});

function updateWaterAndAir(elapsedSeconds) {
  weather.update(elapsedSeconds);
  riverPaint.update(elapsedSeconds);
}

function releaseWaterAndAir() {
  weather.dispose();
  riverPaint.dispose();
}
```

Keep the particle group's origin at grade in the observer's local tangent frame. With `surface`, distant banks attach to fixed globe positions around the landing area. Each weather system loads one matching bank GLB and shares its geometry and materials between placements. Volcanic plumes use sampled land height, and underwater regions use the bubble field. With no surface anchor, the banks follow the local weather group.

Set `banks: false` for particles alone. An optional `bankURL(id)` resolves a custom model URL. `weather.ready` resolves true when a bank mounts. Disposing cancels an outstanding fetch, releases bank resources and removes the particles.

| Setting | Effect |
| --- | --- |
| `theme` | Uses the ten surface world IDs. The defaults include storms in Stormlands, spores in Bioluminescent Forest, ash in Volcanic Badlands and bubbles in Drowned Kingdom. |
| `mode` | Overrides the theme with `clear`, `haze`, `mist`, `rain`, `storm`, `ash`, `spores` or `bubbles`. Storm combines rain, low mist, a shelf cloud and intermittent branched lightning. |
| `seed` | A string or number controls particle positions, cloud placements and lightning timing. Supply absolute elapsed seconds to `update` for replay. |
| `intensity` | A multiplier from 0 to 3 controls particle count. At zero the system allocates no particles or banks. |
| `radius`, `height` | Set the local emitter's horizontal radius and vertical travel in metres. |
| `wind` | Set the horizontal wind vector as `[x, z]`. It affects slant and drift. |

## Palette

Pass the same palette object used by `PlanetArt.forWorld(theme, seed, palette)`. Hex colors are sRGB. Three.js Color objects and linear RGB triples are also accepted. Unspecified colors come from the weather preset.

| Channel | Affected art |
| --- | --- |
| `water` | Water bodies, fall curtains, shallows and the derived deep pigment. |
| `deep` | Optional independent deep-water color. |
| `foam` | Breaker caps, droplets, fall rings, surface streaks, rain and underwater bubbles. |
| `lava` | Molten seams and reflected color on the cooling crust. |
| `emissive` | Cinders, hot seams, spores and lightning. |
| `cloud` | Fair-weather banks, storm shelves and their dark undersides. |
| `haze` | Local mist, atmospheric dust and volcanic ash. |

The material controller clones recognized `WX_` materials once per instance and preserves the GLB's baked cloud shading. Water has two overlapping flow phases. Lava carries a slow heat pulse and volcanic smoke deforms above the vent. Call the controller's `dispose` before releasing the source GLB.

## Dreamscape originals

[Curated original system and model paths](dreamscape-reuse.json) identify seven rendering and generation sources and eleven placement companions. Dreamscape's water shader consumes the depth, distance-to-bank, water type, rapid strength, direction and flow speed produced by its terrain and drainage systems. It also uses height, contact and impact textures to produce shoreline wash, foam at rocks, waterfall spray rings and lava convection. Terrain generated by that system can use the original renderer directly.

The original sky shader includes low clouds, storm shelves, clearing rain and underwater lighting. The original lightning class animates a branching strike with a local point light. These live under `original/src/` alongside the water geometry and spray implementations. The local-frame weather module uses Dreamscape's water pigments and phase-based flow treatment with independent seeded particle fields.

Open an individual file in `blender/` to edit its source. The editable construction recipe is `build_weather.py`. To regenerate all seven GLBs, Blender sources and the dimensional manifest, run `blender --background --python build_weather.py` from this folder.
