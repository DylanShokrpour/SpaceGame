// AI-assisted assembly of the authored shipyard modules.
const catalogURL = new URL('shipyard-assets/ship-parts.json', document.baseURI);
let catalog;
let partsById;
const shipLoader = new THREE.GLTFLoader();

async function readShipCatalog() {
  const response = await fetch(catalogURL);
  if (!response.ok) throw new Error(catalogURL.pathname + ' (HTTP ' + response.status + ')');
  catalog = await response.json();
  partsById = new Map(catalog.parts.map(part => [part.id, part]));
}

function freshSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

function fits(part, hull, cockpit) {
  return (!part.compatibleHullIds || part.compatibleHullIds.includes(hull)) &&
    (!part.compatibleCockpitIds || part.compatibleCockpitIds.includes(cockpit));
}

function atlasDesign() {
  const atlas = catalog.examples.find(example => example.id === 'atlas-courier');
  return { name: atlas.displayName, seed: atlas.seed, components: [...atlas.components],
    palette: atlas.palette, paintPattern: atlas.paintPattern };
}

function paintDesign(design, pick) {
  const parts = design.components.map(id => partsById.get(id)).filter(p => p.category !== 'paint-mask');
  const hull = parts.find(p => p.category === 'hull');
  const patterns = Object.keys(catalog.paintPatterns).filter(name =>
    parts.every(p => !p.supportedPaintPatterns || p.supportedPaintPatterns.includes(name)));
  const paintPattern = pick(patterns);
  const mark = catalog.paintPatterns[paintPattern].surfaceMark;
  if (mark) {
    const mask = catalog.parts.find(p => p.category === 'paint-mask' &&
      p.paintPatternNode === mark && fits(p, hull.id));
    if (!mask) throw new Error('Missing fitted mask for ' + hull.id + ' / ' + paintPattern);
    parts.push(mask);
  }
  return { ...design, components: parts.map(p => p.id), palette: pick(Object.keys(catalog.palettes)), paintPattern };
}

function cosmeticPicker(seed) {
  // A private generator keeps ship design choices independent of p5 flight randomness.
  return items => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return items[Math.floor(seed / 4294967296 * items.length)];
  };
}

function rollStarter() {
  const seed = freshSeed();
  const pick = cosmeticPicker(seed);
  const hull = pick(catalog.parts.filter(p => p.category === 'hull' && p.availability === 'starter'));
  const choices = category => catalog.parts.filter(p => p.category === category &&
    p.availability === 'starter' && fits(p, hull.id, cabin?.id));
  let cabin;
  cabin = pick(choices('cockpit-shell'));
  const components = [hull.id, cabin.id, 'baseline-propulsion'];
  for (const category of ['nose','canopy','seat','yoke','dashboard','instruments','consoles',
    'interior-trim','starter-cosmetic','cockpit-lighting']) components.push(pick(choices(category)).id);
  return paintDesign({ seed, components, name: hull.displayName }, pick);
}

function releaseAssembly(root) {
  if (!root) return;
  releaseShipFlower(root);
  root.removeFromParent();
  const materials = new Set();
  root.traverse(node => {
    if (!node.isMesh) return;
    node.geometry.dispose();
    for (const material of [].concat(node.material)) materials.add(material);
  });
  for (const material of materials) material.dispose();
}

async function assembleShip(design, equipment, signal) {
  const root = new THREE.Group();
  const parts = design.components.map(id => partsById.get(id));
  const hull = parts.find(p => p.category === 'hull');
  const cabin = parts.find(p => p.category === 'cockpit-shell');
  const upgrades = Object.values(equipment).filter(item=>item.path!=='hullflower').map(item => partsById.get(item.partId));
  const selected = [hull, cabin, ...parts.filter(p => p !== hull && p !== cabin &&
    !(equipment.engine && p.id === 'baseline-propulsion')), ...upgrades];
  const palette = catalog.palettes[design.palette];
  const roles = catalog.paintPatterns[design.paintPattern].roleColors;
  let hullRoot, cabinRoot;
  try {
    for (const part of selected) {
      if (!fits(part, hull.id, cabin.id)) throw new Error('Incompatible module: ' + part.id);
      const url = new URL(part.glb, catalogURL);
      let module;
      try {
        const res = await fetch(url, { signal });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        module = (await shipLoader.parseAsync(await res.arrayBuffer(), new URL('.', url).href)).scene;
      } catch (error) { throw new Error(part.glb + ' — ' + error.message); }
      module.userData.moduleId=part.id;
      root.add(module); // Keep partially loaded parts available for cleanup.
      signal.throwIfAborted();
      const parent = part.compatibleCockpitIds ? cabinRoot : hullRoot;
      let mount = root;
      if (part.socket === 'SHIP_ROOT') mount = hullRoot;
      else if (part.socket) mount = parent?.getObjectByName(part.socket);
      if (!mount) throw new Error(part.glb + ' needs socket ' + part.socket);
      mount.add(module);
      const transform = part.attachmentTransform;
      module.position.fromArray(transform.translation);
      module.quaternion.fromArray(transform.rotation);
      if (transform.scale) module.scale.fromArray(transform.scale);
      for (const [role, names] of Object.entries(part.materialTargets)) {
        const color = palette[roles[role]];
        if (!color) continue;
        module.traverse(node => {
          if (!node.isMesh) return;
          for (const mat of [].concat(node.material)) {
            if (!names.includes(mat.name)) continue;
            mat.color.set(color);
            if (role === 'ENGINE_GLOW') mat.emissive.set(color);
          }
        });
      }
      if (part === hull) hullRoot = module;
      if (part === cabin) cabinRoot = module;
    }
    if (!root.getObjectByName('SEAT_CAMERA_ANCHOR')) throw new Error(cabin.glb + ' lacks its seat anchor');
    if(equipment.hullflower && !await fitShipFlower(root,design,equipment,signal)){
      const flower=hullflowerModel(equipment.hullflower.tier,palette);
      const socket=hullRoot.getObjectByName('SLOT_ACCESSORY');
      if(!socket)throw Error('Missing flower mount');
      socket.add(flower);flower.position.y=.22;
    }
    return root;
  } catch (error) {
    releaseAssembly(root);
    throw error;
  }
}
