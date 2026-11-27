export const clamp = (v:number, a=0,b=1) => Math.min(b,Math.max(a,v))
export function smooth(a:number,b:number,x:number) {
  const t=clamp((x-a)/(b-a))
  return t*t*(3-2*t)
}
export function hash(text:string) {
  let h=2166136261
  for(const c of text) h=Math.imul(h^c.charCodeAt(0),16777619)
  return h>>>0
}
export function random(seed:number,x:number,z:number,channel=0) {
  let h=seed ^ Math.imul(x,374761393) ^ Math.imul(z,668265263) ^ Math.imul(channel,1442695041)
  h=Math.imul(h^(h>>>16),0x21f0aaad)
  h=Math.imul(h^(h>>>15),0x735a2d97)
  return ((h^(h>>>15))>>>0)/4294967296
}
const gradients=[[1,0],[-1,0],[0,1],[0,-1],[.707,.707],[-.707,.707],[.707,-.707],[-.707,-.707]]
export function noise(seed:number,x:number,z:number) {
  const i=Math.floor(x), j=Math.floor(z), u=x-i,v=z-j
  const dot=(a:number,b:number)=>{
    const g=gradients[Math.floor(random(seed,i+a,j+b)*8)]
    return g[0]*(u-a)+g[1]*(v-b)
  }
  const fade=(t:number)=>t*t*t*(t*(t*6-15)+10)
  const mix=(a:number,b:number,t:number)=>a+(b-a)*t
  return 1.65*mix(mix(dot(0,0),dot(1,0),fade(u)),mix(dot(0,1),dot(1,1),fade(u)),fade(v))
}
