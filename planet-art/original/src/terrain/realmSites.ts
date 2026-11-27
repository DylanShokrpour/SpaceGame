type Recipe = [RegExp,RegExp,RegExp]
// Each site selects one anchor and two associated families. Match categories and IDs.
const recipes:Record<string,Recipe[]>={
  DrownedKingdom:[
    [/temple_portico|processional_gate|crown_of_the_tides|leviathan_court/,/civic_column|reef_capped_pedestal|trident_standard/,/artifact|ruin|scatter/],
    [/wreck_rib_hull|shipwreck_prow|torn_mast_spar/,/cracked_anchor|courier_wheel|cargo_amphora/,/chain_bight|pithos|shell_midden/],
    [/armillary|shell_throne|watchtower|triple_arcade/,/tide_tablet|reliquary|fish_capital/,/scatter|coral/],
    [/reef_window|basalt_outcrop|limestone_flute|reef_stack/,/coral|kelp/,/flora|scatter/]],
  SeaOfClouds:[
    [/dockhouse|sky_cargo_davit|scope_tower/,/rope_return_winch|cleat|mooring_anchor/,/storm_cask|coiled_rope|seed_box/],
    [/lift_sailmill|host_hut|temple_pavilion|roof_lookout/,/wind_pots|observer_post|swing_bell/,/basket|weather_cut|cairn/],
    [/armillary_dais|signal_beacon_platform|observation_dais/,/fenced_sky_marker|tether_banner|temple_gate/,/ground_cover|low_waypoint/]],
  wild:[
    [/organic_structures|rare_ecology_landmarks|landmark|field_structure|ruined_buildings|camp/,/nests|fossil|stranded_transport|wreckage|boulder/,/ground_scatter|terrain_scatter|ground_debris|remains|weather_prop/],
    [/natural_arch|rock_formation|rusted_machinery|herbivore|ground_wildlife/,/nests|wetland|reclamation_growth|moor_vegetation|understory/,/fossil|exuviae|ground_debris|understory/]],
  garden:[
    [/village buildings|garden_structure|pavilions|market_structure|village architecture|dessert landforms|shrine|working structure|gathering place/,/bench|seating|cart|urn|statue|wagon|fountain/,/gardening_prop|flowering_greenery|village furnishings|garden_lantern|pottery|relic|ground scatter/]],
  plaza:[[/midway games|food stalls|market displays|tents and concessions/,/bench|lantern|decor and signage/,/small props|street furniture|wayfinding/]],
  abstract:[[/monuments|folded landforms/,/frames and architecture/,/paper botany|wayfinding/]]
}
export function siteRecipes(id:string,form:string){return recipes[id]??recipes[form]??[]}
