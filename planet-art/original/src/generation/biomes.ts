import {hash} from './noise.ts'
export interface Theme {
  name:string; example:string; words:RegExp; prefix:string
  canopy:string; groundcover:string; geology:string; banks:string; shallows:string; ruins:string; gate:string; beacon:string
  ground:string; rock:string; sand:string; water:string; sky:string; fog:string; sun:string; light:number; haze:number
  density:number; relief:number; rain:number
}
export const themes:Theme[]=[
  {name:'Lush Forest',example:'Amber sunlight on a mossy forest path',words:/forest|meadow|prairie|woodland|canopy|fern|moss|lush|green|trees/gi,prefix:'lf',
   canopy:'oldgrowth_beech forked_alder young_broadleaf',groundcover:'sword_fern verge_wood_sorrel bracket_fungus_stump nurse_log',geology:'moss_boulder',banks:'drooping_creek_willow yellow_flag_reed',shallows:'',ruins:'forester_sod_shelter twinned_cathedral',gate:'ivywood_arch',beacon:'springhead_basin',
   ground:'#587039',rock:'#78805b',sand:'#b1a276',water:'#76a89a',sky:'#8aa995',fog:'#b8c4a0',sun:'#ffda99',light:2.35,haze:.009,density:.83,relief:.58,rain:.95},
  {name:'Desert & Canyon',example:'Sun-baked canyons and wind-carved sandstone',words:/desert|canyon|sandstone|arid|dunes?|cact|\bdry\b|scorch|\bheat\b|\bhot\b|sun-baked/gi,prefix:'dc',
   canopy:'forked_saguaro barrel_cactus',groundcover:'agave_rosette creosote_shrub shattered_scree',geology:'banded_sandstone_stack windshear_hoodoo split_canyon_spires salt_rimmed_ledge',banks:'oasis_date_palm oasis_margin_reeds',shallows:'',ruins:'sunward_waystation',gate:'suspended_sandstone_arch',beacon:'windshear_hoodoo',
   ground:'#d8a16f',rock:'#b96646',sand:'#f0c798',water:'#83b6a2',sky:'#91bac9',fog:'#d9b293',sun:'#ffd3a2',light:3.1,haze:.006,density:.34,relief:.92,rain:.27},
  {name:'Frozen Mountains',example:'Towering snowy peaks and blue glacial ice',words:/frozen|mountains?|snow|\bice\b|icy|glaci|alpine|frost|peaks?/gi,prefix:'fm',
   canopy:'drift_crown_pine leeward_flag_pine snowline_larch',groundcover:'frostbloom_mat rime_tussocks polished_erratic',geology:'blue_split_serac blackhorn_outcrop strata_ice_shelf glacier_scar',banks:'wind_cornice',shallows:'levitating_floe',ruins:'white_pass_shrine',gate:'white_pass_shrine',beacon:'blue_split_serac',
   ground:'#e1edee',rock:'#94aebe',sand:'#cadde1',water:'#77aec3',sky:'#95b8ce',fog:'#c9dee5',sun:'#ebf6ff',light:2.5,haze:.006,density:.48,relief:1.4,rain:.8},
  {name:'Swamps & Wetlands',example:'A drowned boardwalk through a murky cypress swamp',words:/swamp|wetland|marsh|bog|drowned|murky|cypress/gi,prefix:'sw',
   canopy:'cypress_twist cypress_snag',groundcover:'root_knees peat_hummock bracket_fungus',geology:'moss_ironstone sunken_wall',banks:'cattail_clump arrowhead_marsh',shallows:'duckweed_raft anchored_lilies',ruins:'rotten_boardwalk sunken_wall',gate:'drowned_arch',beacon:'amber_wisp',
   ground:'#515535',rock:'#646449',sand:'#726848',water:'#414c2d',sky:'#62704a',fog:'#8d9164',sun:'#e0cc8c',light:1.1,haze:.017,density:.75,relief:.25,rain:1.65},
  {name:'Tropical Coast',example:'A turquoise shoreline with coral and wind-bent palms',words:/tropic|coast|palm|beach|shoreline|coral|turquoise|lagoon/gi,prefix:'tc',
   canopy:'wind_combed_coconut pleated_fan_palm_grove',groundcover:'saffron_hibiscus sea_oat_dune_tuft conch_shell_scatter',geology:'intertidal_limestone shattered_reef_shelf',banks:'driftwood_snag sea_glass_pools',shallows:'carmine_antler_coral',ruins:'shattered_seaside_pier tidehorn_monument',gate:'saltstone_arch',beacon:'shell_mosaic_shrine',
   ground:'#b3bc76',rock:'#ddd0ad',sand:'#f6dbab',water:'#38c8c0',sky:'#80cce0',fog:'#c7e2df',sun:'#ffe8be',light:2.8,haze:.004,density:.48,relief:.42,rain:.88},
  {name:'Volcanic Badlands',example:'Fiery basalt ridges split by glowing lava fissures',words:/volcan|fiery|lava|basalt|\bembers?\b|fissure|inferno|burning|magma|fire/gi,prefix:'vb',
   canopy:'ironlung_needles obsidian_shear ashwreath_snag',groundcover:'ember_spall charcoal_bracken cindered_scree',geology:'obsidian_shear blisterscoria ropeflow_rind',banks:'redmouth_vent paleash_drift',shallows:'',ruins:'lavatube_span kiln_cairn',gate:'furnace_gate_ruin',beacon:'redmouth_vent',
   ground:'#433536',rock:'#362e32',sand:'#6c5148',water:'#dd531b',sky:'#6e3936',fog:'#986345',sun:'#ff9e58',light:1.65,haze:.010,density:.56,relief:1.04,rain:.49},
  {name:'Bioluminescent Forest',example:'A midnight mushroom forest glowing with amber spores',words:/bioluminescen|mushroom|fung[ai]|spore|mycel|luminous|glowing forest/gi,prefix:'bf',
   canopy:'lantern_umbrella mycelial_crown',groundcover:'cinder_cups chorus_trumpets mycelium_pinweb',geology:'porous_peat hollow_spore_log',banks:'coral_dendrites amber_lantern_pods',shallows:'',ruins:'lichengrown_ruin',gate:'ribspan',beacon:'amber_lantern_pods',
   ground:'#244940',rock:'#314e4a',sand:'#486b59',water:'#276c70',sky:'#163d42',fog:'#305858',sun:'#b2e5d7',light:1.32,haze:.015,density:.81,relief:.52,rain:1.08},
  {name:'Celestial Dreamscape',example:'A magical moonlit world of floating rooms and impossible clocks',words:/magical|celestial|cosmic|moon|surreal|dreamy|floating|impossible|otherworld|strange|astral/gi,prefix:'',
   canopy:'vesper_fan_tree_lod1 wanderbough_tree',groundcover:'hushbell_flora glass_scribe_fern wickcup_clump',geology:'inward_prism_cluster levitating_kite_stones',banks:'silver_tongue_groundcover',shallows:'',ruins:'env_lodestar_island_01 bedroom_tidechamber dream_clock_split_ring env_moons_shoulder_01',gate:'lm_unwound_threshold',beacon:'lm_lunar_astrolabe_lod1',
   ground:'#9287a9',rock:'#776e99',sand:'#b2a6c5',water:'#797ab6',sky:'#2d2557',fog:'#9588b4',sun:'#d0bbff',light:1.5,haze:.006,density:.49,relief:.73,rain:.75}
]
export function interpret(text:string){
  let best=themes[hash(text)%themes.length],score=0
  for(const t of themes){
    // Specific imagery outweighs general modifiers such as "hot" or "forest".
    const hits=text.match(t.words)?.length??0
    const s=hits*(t.prefix==='bf'||t.prefix==='vb'?2:1)
    if(s>score){score=s;best=t}
  }
  return best
}
export function ids(t:Theme,list:string){return list.split(' ').filter(Boolean).map(s=>t.prefix?t.prefix+'_'+s:s)}

