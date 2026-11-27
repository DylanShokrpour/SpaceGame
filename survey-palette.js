// Coordinated pigments for land, canopy, understory, blossom, bark, rock, water and sky.
const surveyPigments = [
  ['Emerald', '#506b36','#86bd48','#257d66','#ffca55','#66412f','#70766c','#219fbd','#638abd'],
  ['Amethyst', '#70478d','#31bdb5','#98bce1','#fa91ba','#463458','#69628b','#447ec9','#8d95cd'],
  ['Coral', '#ce7651','#ad91d9','#6795ac','#ffda61','#804435','#935e6a','#49adbc','#78a7c0'],
  ['Lagoon', '#398c85','#e4ae55','#76cbad','#f88c98','#4d4657','#577d89','#307da2','#85b9cf'],
  ['Saffron', '#bb8637','#3d9381','#91af50','#ea76ad','#633f49','#967358','#447fbd','#99a5cf'],
  ['Midnight', '#354674','#d977ad','#55b6ca','#f9cc74','#493351','#59638a','#466897','#8584bf'],
  ['Rosewood', '#aa5873','#acc76d','#c78e65','#84dfdb','#604454','#865f79','#498c95','#b89ab5']
];

function generatePlanetPalette(seed, theme) {
  const key=SurveyGeography.hash('palette-v1/'+seed);
  const row=surveyPigments[key % surveyPigments.length];
  const [name,ground,foliage,secondary,flower,bark,stone,water,sky]=row;
  const blend=(a,b,amount)=>'#'+new THREE.Color(a).lerp(new THREE.Color(b),amount).getHexString();
  const pigment=(a,b)=>blend(a,b,.08+.10*SurveyGeography.random(key,2,1));
  const land=pigment(ground,theme.ground), canopy=pigment(foliage,theme.foliage);
  return {name,ground:land,soil:blend(land,bark,.55),meadow:blend(land,secondary,.27),
    grass:blend(secondary,canopy,.37),moss:blend(secondary,land,.44),foliage:canopy,
    secondary,shrub:blend(secondary,flower,.22),bark,flower,fruit:blend(flower,'#ffac32',.4),
    stone:pigment(stone,theme.stone),cliff:blend(pigment(stone,theme.stone),bark,.24),crystal:blend(flower,secondary,.27),
    sand:blend(land,'#ffe4b3',.53),water:theme.id==='VolcanicBadlands'?theme.water:pigment(water,theme.water),
    sky:pigment(sky,theme.sky),haze:blend(sky,flower,.25),sun:blend('#fff2db',flower,.18),
    emissive:blend(flower,'#ffffff',.12),metal:'#86959b',foam:'#e4f6f4',lava:'#ff6a24',cloud:blend(sky,'#ffffff',.7)};
}

function generateSpeciesPalette(palette,seed,id,family,shade=0) {
  const key=SurveyGeography.hash(seed+'/species/'+id);
  const colors=family==='flora'?[palette.shrub,palette.moss,palette.secondary,palette.grass]:
    [palette.foliage,palette.secondary,palette.foliage];
  const leaf=new THREE.Color(colors[key%colors.length]).multiplyScalar(shade?1.12:1);
  return {...palette,foliage:'#'+leaf.getHexString(),bark:key%3===0?palette.soil:palette.bark,
    flower:key%2?palette.flower:palette.fruit};
}
