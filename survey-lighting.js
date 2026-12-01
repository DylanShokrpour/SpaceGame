// Dreamscape lightingFor() and realm overrides, in the survey's local sky frame.
// Sun, sky fill, ground bounce, zenith, horizon, elevation, direct, ambient, fog, night.
const surveyLightProfiles={
  LushForest:['#ffc079', '#b9c4ff', '#cab496', '#6279c1', '#a99aa8', 20, 4.1245, 1.068, 0.00287, 0],
  TropicalCoast:['#ffe5ae', '#b0dafa', '#e3bf8a', '#258cbe', '#79b5c1', 46, 3.2996, 0.9879, 0.00205, 0],
  VolcanicBadlands:['#ffad7c', '#a6a6cb', '#a26450', '#674253', '#895f62', 22, 2.5764, 0.9078, 0.003116, .16],
  BioluminescentForest:['#accbff', '#8799c7', '#659d90', '#19394d', '#476e75', 31, 1.8645, 0.7565, 0.003608, .64],
  GardenAfterRain:['#ffc079', '#b9c4ff', '#cab496', '#81acc4', '#aac5bc', 20, 4.1245, 1.42, 0.005, .05],
  RomanticHaven:['#ffc079', '#b9c4ff', '#cab496', '#be8ca9', '#dfb09e', 20, 4.1245, 1.42, 0.005, .05],
  StorybookSweetlands:['#ffe5ae', '#b0dafa', '#e3bf8a', '#bca6e1', '#ecc8ce', 46, 3.2996, 1.42, 0.005, .05],
  Stormlands:['#ffdcad', '#a7c0ef', '#cf906d', '#404963', '#7a8091', 29, 3.5595, 1.42, 0.005, .05],
  AlienWilderness:['#ffdeb0', '#afbdd7', '#c07947', '#537c94', '#e5ac78', 22, 2.1696, 1.42, 0.005, .05],
  DrownedKingdom:['#d6fff3', '#92e4e8', '#e3bf8a', '#105d78', '#378c98', 46, 3.2996, 1.42, 0.005, .05]
};
function surveyLighting(globe) {
  const [sun,fill,bounce,sky,haze,elevation,direct,ambient,fog,defaultNight]=surveyLightProfiles[globe.theme.id];
  const night=globe.landscape?.night ?? defaultNight;
  const rand=(a,b)=>SurveyGeography.random(globe.seed,a,b);
  const angle=THREE.MathUtils.degToRad(elevation+8*(rand(17,31)-.5));
  const bearing=(rand(3,18)<.5?-1:1)*(1.03+.56*rand(5,41));
  const direction=new THREE.Vector3(Math.sin(bearing)*Math.cos(angle),Math.sin(angle),-Math.cos(bearing)*Math.cos(angle));
  const blend=(a,b,weight)=>new THREE.Color(a).lerp(new THREE.Color(b),weight);
  const p=globe.palette;
  return {sun:blend(sun,p.sun,.34),fill:blend(fill,p.sky,.35),bounce:blend(bounce,p.ground,.42),
    sky:blend(sky,p.sky,.42),haze:blend(haze,p.haze,.48),direction,direct:direct*(1-.60*night)/(1-.60*defaultNight),ambient,
    fog:fog*(globe.landscape?.fog ?? 1),night,exposure:.94+night*.06};
}
