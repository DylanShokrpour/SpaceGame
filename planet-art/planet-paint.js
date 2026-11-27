// Apply only palette channels explicitly identified by the asset audit or the artist.
const PlanetPaint = (() => {
  const aliases = {flora:'flower', stem:'grass', leaves:'foliage', trunk:'bark', ice:'foam'};
  function target(palette, channel) {
    const value = palette[channel] || palette[aliases[channel]];
    return value ? new THREE.Color(value) : null;
  }
  function colorKey(r,g,b) {
    return [r,g,b].map(n => Number(n).toFixed(5)).join('/');
  }
  function apply(gltf, record, palette) {
    gltf.scene.traverse(mesh => {
      if (!mesh.isMesh || !mesh.material) return;
      const source = mesh.material;
      const tag = source.userData || {};
      const ids = gltf.parser.associations.get(mesh) || {};
      const rules = (record?.paletteChannels || []).filter(rule =>
        rule.mesh === ids.meshes && rule.primitive === ids.primitives);
      const materialRule = rules.find(rule => rule.mode === 'material');
      const tint = target(palette, materialRule?.channel || tag.paletteRole);
      if (tint && source.color) {
        mesh.material = source.clone();
        const tone = {shadow:0.58,base:1,light:1.22,accent:1.10};
        const authoredTone = 0.45 + 0.65*Math.max(source.color.r,source.color.g,source.color.b);
        const painted=tint.clone().multiplyScalar(tone[tag.tone] || authoredTone);
        if(tag.paletteRole==='emissive' && mesh.material.emissive)
          mesh.material.emissive.copy(painted);
        // Retain a little of the original pigment and its authored brightness.
        if(record) mesh.material.color.lerp(painted,.90);
        else mesh.material.color.copy(painted);
      }
      const original = mesh.geometry.getAttribute('color');
      if (!original) return;
      const masks = new Map();
      for (const rule of rules.filter(rule => rule.mode === 'vertex')) {
        const desired = target(palette, rule.channel);
        if (!desired) continue;
        for (const rgb of rule.colors || []) {
          const brightness = Math.max(...rgb);
          const painted=desired.clone().multiplyScalar(0.45 + 0.65*brightness);
          masks.set(colorKey(...rgb),new THREE.Color(...rgb).lerp(painted,.90));
        }
      }
      if (!masks.size) return;
      mesh.geometry = mesh.geometry.clone();
      const color = mesh.geometry.getAttribute('color');
      for (let i=0; i<color.count; i++) {
        const tint = masks.get(colorKey(color.getX(i), color.getY(i), color.getZ(i)));
        if (tint) color.setXYZ(i, tint.r, tint.g, tint.b);
      }
      color.needsUpdate = true;
    });
  }
  return {apply};
})();
