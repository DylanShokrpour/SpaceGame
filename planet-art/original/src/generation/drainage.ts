// Priority flood from the coast. Each visited cell drains to an earlier cell,
// including through depressions whose spill elevation becomes their lake level.
export function drain(raw:Float32Array,rain:Float32Array,n:number,sea:number){
  const level=raw.slice(), parent=new Int32Array(raw.length).fill(-2)
  const flow=rain.slice(), order:number[]=[], heap:number[]=[]
  function push(i:number){
    let k=heap.length
    heap.push(i)
    while(k>0){
      const p=(k-1)>>1
      if(level[heap[p]]<=level[i]) break
      heap[k]=heap[p]; k=p
    }
    heap[k]=i
  }
  function pop(){
    const first=heap[0], last=heap.pop()!
    if(heap.length){
      let k=0
      while(k*2+1<heap.length){
        let c=k*2+1
        if(c+1<heap.length && level[heap[c+1]]<level[heap[c]]) c++
        if(level[last]<=level[heap[c]]) break
        heap[k]=heap[c]; k=c
      }
      heap[k]=last
    }
    return first
  }
  for(let i=0;i<raw.length;i++){
    const x=i%n,z=Math.floor(i/n)
    if(x===0||z===0||x===n-1||z===n-1){
      parent[i]=-1;level[i]=Math.max(sea,raw[i]);push(i)
    }
  }
  while(heap.length){
    const i=pop(),x=i%n,z=Math.floor(i/n)
    order.push(i)
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      const a=x+dx,b=z+dz,j=b*n+a
      if(a<0||a>=n||b<0||b>=n||parent[j]!==-2) continue
      parent[j]=i;level[j]=Math.max(raw[j],level[i]);push(j)
    }
  }
  for(let k=order.length-1;k>=0;k--){
    const i=order[k]
    if(parent[i]>=0) flow[parent[i]]+=flow[i]
  }
  return {level,parent,flow}
}
