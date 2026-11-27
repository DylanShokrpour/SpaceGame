// Build the shared drainage grid away from the p5 draw loop.
importScripts('survey-geography.js','survey-drainage.js');
self.onmessage=({data})=>{
  const globe=Object.assign(Object.create(SurveyGeography.Globe.prototype),data);
  const grid=SurveyRivers.grid(globe);
  self.postMessage(grid,[grid.raw.buffer,grid.xyz.buffer,grid.level.buffer,grid.parent.buffer,grid.flow.buffer]);
};
