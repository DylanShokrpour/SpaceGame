// A survey owns its model templates. Visible tiles share geometry and materials.
const PlanetArt = (() => {
  const root = new URL('./planet-art/', document.baseURI);
  let library;
  let loading;
  async function readJSON(path) {
    const response = await fetch(new URL(path, root));
    if (!response.ok) throw new Error(path + ' (' + response.status + ')');
    return response.json();
  }
  function load() {
    if (!loading) loading = (async () => {
      const manifest = await readJSON('planet-art-manifest.json');
      const [catalog, geology] = await Promise.all([
        readJSON(manifest.originalAssets), readJSON(manifest.landmarks)
      ]);
      library = {manifest, assets:catalog.assets, landmarks:geology.landmarks};
    })().catch(error => { loading = null; throw error; });
    return loading;
  }

  function resources(root, owned) {
    root.traverse(node => {
      if (!node.isMesh) return;
      owned.add(node.geometry);
      for (const mat of [].concat(node.material || [])) {
        owned.add(mat);
        for (const value of Object.values(mat)) if (value?.isTexture) owned.add(value);
      }
    });
  }
  class WorldArt {
    constructor(theme, seed, palette) {
      this.theme = theme.id || theme;
      this.seed = seed;
      this.palette = palette;
      this.tiles = new Map();
      this.templates = new Map();
      this.closed = false;
      this.originals = library.assets.filter(asset => asset.biome === this.theme ||
        (asset.pack === 'nocturne' && ['BioluminescentForest','RomanticHaven'].includes(this.theme)
          && ['flora','landmark'].includes(asset.family) && !asset.id.endsWith('_lod1')));
      // Keep at least one representative of each size, role and habitat.
      const groups=new Map();
      for(const asset of this.originals){
        const key=[asset.family,asset.role,asset.placement.habitats || asset.placement.habitat,
          asset.bounds.size[1]>2.8,asset.variation.display_only].join('/');
        if(!groups.has(key)) groups.set(key,[]);
        groups.get(key).push(asset);
      }
      this.recipes=[];
      for(const tree of [true,false]){
        const choices=library.manifest.themes[this.theme].filter(id=>PlanetTreeFactory.familyIds.includes(id)===tree);
        const rank=id=>SurveyGeography.hash(seed+'/recipe/'+id);
        this.recipes.push(...choices.sort((a,b)=>rank(a)-rank(b)).slice(0,Math.ceil(choices.length*.62)));
      }
      this.originals=[];
      for(const group of groups.values()){
        const rank=asset=>SurveyGeography.hash(seed+'/roster/'+asset.id);
        group.sort((a,b)=>rank(a)-rank(b));
        this.originals.push(...group.slice(0,Math.ceil(group.length*.58)));
      }
    }
    groundPlants(habitat) {
      return this.originals.filter(row=>row.biome===this.theme &&
        ['flora','fungus'].includes(row.family) && row.bounds.size[1]<=2 &&
        ['scatter','cluster','surface'].includes(row.role) && !row.variation.display_only &&
        (row.placement.habitats || [row.placement.habitat]).includes(habitat));
    }
    async template(path, tile, record, species=record?.id || path, shade=0) {
      if (!tile.active) return null;
      const key=[path,species,shade].join('|');
      let entry = this.templates.get(key);
      if (!entry) {
        entry = {users:0, owned:new Set(), controller:new AbortController()};
        this.templates.set(key, entry);
        entry.ready = (async () => {
          const url = new URL(path, root);
          const response = await fetch(url, {signal:entry.controller.signal});
          if (!response.ok) throw new Error(path + ' (' + response.status + ')');
          const gltf = await new THREE.GLTFLoader().parseAsync(await response.arrayBuffer(), new URL('.',url).href);
          resources(gltf.scene,entry.owned);
          const pigments=generateSpeciesPalette(this.palette,this.seed,species,record?.family,shade);
          PlanetPaint.apply(gltf, record, pigments);
          gltf.scene.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
          resources(gltf.scene,entry.owned);
          gltf.scene.animations = gltf.animations;
          return gltf.scene;
        })();
      }
      if (!tile.paths.has(key)) {
        tile.paths.add(key);
        entry.users++;
      }
      const model = await entry.ready;
      return tile.active ? model.clone(true) : null;
    }
    async place(parent, options) {
      if (this.closed) return null;
      let tile = this.tiles.get(parent);
      if (!tile) {
        tile = {active:true, paths:new Set(), objects:[], mixers:[]};
        this.tiles.set(parent,tile);
      }
      const {kind, seed, height, normal, position, variant} = options;
      const pick = list => list[SurveyGeography.hash(this.seed+'/'+seed+'/'+kind) % list.length];
      // Two cached pigments per species keep individuals related without a material per plant.
      const shade=SurveyGeography.hash('pigment/'+seed)%4===0?1:0;
      const loadPart = async (path,species=path) => {
        const part = await this.template(path,tile,undefined,species,shade);
        if (!part) throw new Error('Tile released');
        return part;
      };
      let object, referenceHeight, naturalScale, authoredBounds;
      try {
        const authoredSites = kind === 'landmark' && options.authored
          ? this.originals.filter(row => row.role === 'landmark') : [];
        if (authoredSites.length) {
          const asset = pick(authoredSites);
          object = await this.template('../'+asset.path,tile,asset,asset.id,shade);
          authoredBounds=asset.bounds;
        } else if (kind === 'landmark') {
          const id = variant || pick(library.manifest.landmarkChoices[this.theme]);
          const site = library.landmarks.find(row => row.id === id);
          if (!site) return null;
          object = await loadPart((options.lod || options.detail) === 'orbit' ? site.orbit : site.near);
          referenceHeight = site.sizeM[1];
        } else if(options.plant){
          const plant=options.plant;
          object=await this.template('../'+plant.path,tile,plant,plant.id,shade);
          authoredBounds=plant.bounds;
          const [min,max]=plant.scaleRange;
          naturalScale=min+(max-min)*SurveyGeography.random(seed,0,7);
        } else {
          const layer=options.layer;
          const groups={canopy:['tree','fungus'],wood:['deadwood'],rock:['geology'],understory:['flora','fungus']};
          const families=groups[layer || kind] || ['tree','flora','deadwood','fungus'];
          const habitat = ['lowland','upland'].includes(options.habitat) ? 'ground' : (options.habitat || 'ground');
          const pool = this.originals.filter(row => families.includes(row.family) && (layer!=='canopy' || row.bounds.size[1]>=2.8) && !row.variation.display_only &&
            ['scatter','cluster','surface'].includes(row.role) && (row.placement.habitats || [row.placement.habitat]).includes(habitat) &&
            (options.slopeDegrees || 0) <= (row.placement.maxSlopeDegrees ?? 90));
          const canGrow = layer!=='wood' && kind === 'vegetation' && ['ground','shore'].includes(habitat) && (options.slopeDegrees || 0) < 35;
          if (pool.length && (!canGrow || SurveyGeography.hash('source/'+seed)%11 !== 0)) {
            const asset = pick(pool);
            object = await this.template('../'+asset.path,tile,asset,asset.id,shade);
          authoredBounds=asset.bounds;
            const [min,max] = asset.scaleRange;
            naturalScale = min + (max-min)*(SurveyGeography.hash('size/'+seed)/4294967296);
          } else if (canGrow) {
            const suitable=this.recipes.filter(id=>layer==='canopy' ? PlanetTreeFactory.familyIds.includes(id) : !PlanetTreeFactory.familyIds.includes(id));
            if(!suitable.length) return null;
            const id = variant || pick(suitable);
            const speciesShape=SurveyGeography.hash(this.seed+'/'+id+'/'+(seed%3));
            object = PlanetTreeFactory.familyIds.includes(id)
              ? await PlanetTreeFactory.build(id,speciesShape,path=>loadPart(path,id))
              : await PlanetFlora.assemble(id,speciesShape,path=>loadPart(path,id));
            naturalScale = 0.85 + 0.6*(SurveyGeography.hash('size/'+seed)/4294967296);
          }
        }
        if (!tile.active || !object) return null;
        const anchor = new THREE.Group();
        if(authoredBounds){
          const {min,max,size}=authoredBounds;
          object.position.sub(new THREE.Vector3((min[0]+max[0])*.5,min[1],(min[2]+max[2])*.5));
          referenceHeight=size[1];
        } else if (!referenceHeight) {
          const bounds = new THREE.Box3().setFromObject(object);
          const center = bounds.getCenter(new THREE.Vector3());
          object.position.sub(new THREE.Vector3(center.x,bounds.min.y,center.z));
          referenceHeight = bounds.max.y-bounds.min.y;
        }
        anchor.add(object);
        if (object.animations.length) {
          const mixer = new THREE.AnimationMixer(object);
          mixer.clipAction(object.animations[0]).play();
          tile.mixers.push(mixer);
        }
        if(options.layer==='canopy' && naturalScale) naturalScale*=1.45;
        anchor.scale.setScalar(naturalScale ?? height / Math.max(0.01,referenceHeight));
        anchor.position.copy(position);
        if (normal) anchor.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),normal);
        anchor.rotateY((SurveyGeography.hash('yaw/'+seed)%360)*Math.PI/180);
        parent.add(anchor);
        tile.objects.push(anchor);
        return anchor;
      } catch (error) {
        if (tile.active) console.warn('Planet surface art:',error);
        return null;
      }
    }
    // Collapse repeated static meshes within a cell after all its parts arrive.
    // Keep animated and skinned hierarchies intact for their animation mixers.
    batchStatic(parent) {
      const tile=this.tiles.get(parent);
      if(!tile) return;
      const batches=new Map(), keep=[];
      parent.updateWorldMatrix(true,true);
      const inverse=parent.matrixWorld.clone().invert();
      for(const object of tile.objects){
        let movable=false;
        object.traverse(n=>{if(n.isSkinnedMesh || n.animations?.length || n.morphTargetInfluences) movable=true;});
        if(movable){keep.push(object);continue;}
        object.traverse(n=>{
          if(!n.isMesh) return;
          const key=n.geometry.uuid+'/'+[].concat(n.material).map(m=>m.uuid).join('/');
          if(!batches.has(key)) batches.set(key,{source:n,matrices:[]});
          batches.get(key).matrices.push(new THREE.Matrix4().multiplyMatrices(inverse,n.matrixWorld));
        });
        parent.remove(object);
      }
      for(const {source,matrices} of batches.values()){
        const mesh=new THREE.InstancedMesh(source.geometry,source.material,matrices.length);
        matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
        mesh.castShadow=true; mesh.receiveShadow=true;
        mesh.computeBoundingSphere();
        parent.add(mesh);
        keep.push(mesh);
      }
      tile.objects=keep;
    }
    update(seconds) {
      for (const tile of this.tiles.values()) {
        for (const mixer of tile.mixers) mixer.update(seconds);
      }
    }
    release(parent) {
      const tile = this.tiles.get(parent);
      if (!tile) return;
      tile.active = false;
      this.tiles.delete(parent);
      for (const mixer of tile.mixers) {
        mixer.stopAllAction();
        mixer.uncacheRoot(mixer.getRoot());
      }
      for (const object of tile.objects) { parent.remove(object); if(object.isInstancedMesh) object.dispose(); }
      for (const path of tile.paths) {
        const entry = this.templates.get(path);
        if (--entry.users > 0) continue;
        this.templates.delete(path);
        entry.controller.abort();
        entry.ready.catch(() => {}).then(() => {
          for (const resource of entry.owned) resource.dispose();
        });
      }
    }
    dispose() {
      this.closed = true;
      for (const parent of this.tiles.keys()) this.release(parent);
    }
  }
  return {load, forWorld:(theme,seed,palette) => new WorldArt(theme,seed,palette)};
})();
