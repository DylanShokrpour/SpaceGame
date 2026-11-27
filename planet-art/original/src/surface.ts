import {themes} from './generation/biomes.ts'
import {realms} from './generation/realms.ts'
import {World} from './generation/world.ts'
import {densityPools} from './generation/density.ts'
import {loadCollection} from './assets/biomeModels.ts'
import {Landscape} from './terrain/landscape.ts'
import {RealmLandscape} from './terrain/realmLandscape.ts'
import {Landmarks} from './dreams/landmarks.ts'

const originals = {LushForest:'lf', TropicalCoast:'tc', BioluminescentForest:'bf', VolcanicBadlands:'vb'}
export const worldIds = [...Object.keys(originals), 'RomanticHaven','AlienWilderness','StorybookSweetlands','Stormlands','GardenAfterRain','DrownedKingdom']
export async function createSurface(id:string, seed:string, description?:string) {
  if (!worldIds.includes(id)) throw Error('Unsupported surface: '+id)
  const realm = realms.find(r=>r.id===id)
  const theme = realm ? themes[realm.base] : themes.find(t=>t.prefix===originals[id as keyof typeof originals])!
  const terrainTheme = realm ? {...theme, ground:realm.ground, relief:realm.form==='garden'?.55:theme.relief,
    ...(id==='AlienWilderness'?{rock:'#a44e2e',sand:'#efa45a'}:{})} : theme
  const world = new World(description??realm?.example??theme.example,0,terrainTheme,0,seed)
  const models = realm ? undefined : await loadCollection(theme,densityPools(world).flat().map(a=>a.id))
  const land = realm ? await RealmLandscape.create(world,realm) : new Landscape(world,models)
  const landmarks = new Landmarks(world)
  return {world,realm,land,landmarks,models}
}
