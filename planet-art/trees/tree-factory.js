/* Classic script. All module paths are relative to the planet-art directory. */
(function (scope) {
  "use strict";
  const catalog = /* catalog-begin */{"version":1,"units":"meters","axes":"glTF +Y up, -Z forward","pathBase":"planet-art","blenderSource":"trees/tree-studio.blend","generator":"trees/build_trees.py","runtime":"trees/tree-factory.js","specimenSheet":"trees/specimen-sheet.jpg","socketConvention":"position is in module-local glTF meters, yaw is around +Y in radians, size is the designed relative crown scale","parts":{"fork-a":{"path":"trees/parts/fork-a.glb","sockets":[{"name":"leader","position":[0.21,3.05,-0.04],"yaw":0.32,"size":1},{"name":"bough_1","position":[0.57639,2.562,-0.49043],"yaw":0.77,"size":0.76},{"name":"bough_2","position":[-0.85166,2.69315,-0.18348],"yaw":2.8644,"size":0.85},{"name":"bough_3","position":[0.17781,2.8243,0.96943],"yaw":4.95879,"size":0.94}]},"fork-b":{"path":"trees/parts/fork-b.glb","sockets":[{"name":"leader","position":[-0.21,3.2025,-0.04],"yaw":0.32,"size":1},{"name":"bough_1","position":[0.71956,2.6901,-0.23447],"yaw":0.38,"size":0.76},{"name":"bough_2","position":[-0.37501,2.82781,-0.78635],"yaw":1.9508,"size":0.85},{"name":"bough_3","position":[-0.9371,2.96551,0.30536],"yaw":3.52159,"size":0.94},{"name":"bough_4","position":[0.32577,2.6901,0.6831],"yaw":5.09239,"size":0.76}]},"mesa-a":{"path":"trees/parts/mesa-a.glb","sockets":[{"name":"leader","position":[0.21,2.6,-0.04],"yaw":0.32,"size":0.94},{"name":"bough_1","position":[0.89733,2.184,-0.76351],"yaw":0.77,"size":0.76},{"name":"bough_2","position":[-1.00542,2.2958,-0.91032],"yaw":2.3408,"size":0.85},{"name":"bough_3","position":[-1.16862,2.4076,0.99434],"yaw":3.91159,"size":0.94},{"name":"bough_4","position":[0.8734,2.184,0.79078],"yaw":5.48239,"size":0.76}]},"mesa-b":{"path":"trees/parts/mesa-b.glb","sockets":[{"name":"leader","position":[-0.21,2.73,-0.04],"yaw":0.32,"size":0.94},{"name":"bough_1","position":[1.12023,2.2932,-0.36503],"yaw":0.38,"size":0.76},{"name":"bough_2","position":[-0.17695,2.41059,-1.34471],"yaw":1.63664,"size":0.85},{"name":"bough_3","position":[-1.4597,2.52798,-0.47293],"yaw":2.89327,"size":0.94},{"name":"bough_4","position":[-0.56225,2.2932,1.03539],"yaw":4.14991,"size":0.76},{"name":"bough_5","position":[0.79814,2.41059,1.0966],"yaw":5.40655,"size":0.85}]},"honey-a":{"path":"trees/parts/honey-a.glb","sockets":[]},"honey-b":{"path":"trees/parts/honey-b.glb","sockets":[]},"table-a":{"path":"trees/parts/table-a.glb","sockets":[]},"table-b":{"path":"trees/parts/table-b.glb","sockets":[]},"pine-a":{"path":"trees/parts/pine-a.glb","sockets":[{"name":"tier_1","position":[0,1.1,0],"yaw":0,"size":1},{"name":"tier_2","position":[0,1.576,0],"yaw":0,"size":1},{"name":"tier_3","position":[0,2.052,0],"yaw":0,"size":1},{"name":"tier_4","position":[0,2.528,0],"yaw":0,"size":1},{"name":"tier_5","position":[0,3.004,0],"yaw":0,"size":1},{"name":"tier_6","position":[0,3.48,0],"yaw":0,"size":1}]},"pine-b":{"path":"trees/parts/pine-b.glb","sockets":[{"name":"tier_1","position":[0,1.1,0],"yaw":0,"size":1},{"name":"tier_2","position":[0,1.69,0],"yaw":0,"size":1},{"name":"tier_3","position":[0,2.28,0],"yaw":0,"size":1},{"name":"tier_4","position":[0,2.87,0],"yaw":0,"size":1},{"name":"tier_5","position":[0,3.46,0],"yaw":0,"size":1},{"name":"tier_6","position":[0,4.05,0],"yaw":0,"size":1}]},"whorl-a":{"path":"trees/parts/whorl-a.glb","sockets":[]},"whorl-b":{"path":"trees/parts/whorl-b.glb","sockets":[]},"palm-a":{"path":"trees/parts/palm-a.glb","sockets":[{"name":"apical_bud","position":[0.22,3.086,-0.14],"yaw":0,"size":1}]},"palm-b":{"path":"trees/parts/palm-b.glb","sockets":[{"name":"apical_bud","position":[0.9,3.656,0.14],"yaw":0,"size":1}]},"feather-a":{"path":"trees/parts/feather-a.glb","sockets":[]},"feather-b":{"path":"trees/parts/feather-b.glb","sockets":[]},"fan-a":{"path":"trees/parts/fan-a.glb","sockets":[]},"fan-b":{"path":"trees/parts/fan-b.glb","sockets":[]},"paddle-a":{"path":"trees/parts/paddle-a.glb","sockets":[]},"paddle-b":{"path":"trees/parts/paddle-b.glb","sockets":[]},"brush-a":{"path":"trees/parts/brush-a.glb","sockets":[{"name":"central_shoot","position":[0.025,0.52,0.01],"yaw":0.1,"size":1},{"name":"shoot_1","position":[0.35959,0.1976,-0.16491],"yaw":0.43,"size":0.65},{"name":"shoot_2","position":[-0.18409,0.2756,-0.4014],"yaw":2.0008,"size":0.765},{"name":"shoot_3","position":[-0.44321,0.3536,0.20327],"yaw":3.57159,"size":0.88},{"name":"shoot_4","position":[0.16491,0.1976,0.35959],"yaw":5.14239,"size":0.65}]},"brush-b":{"path":"trees/parts/brush-b.glb","sockets":[{"name":"central_shoot","position":[0.025,0.52,0.01],"yaw":0.1,"size":1},{"name":"shoot_1","position":[0.35959,0.1976,-0.16491],"yaw":0.43,"size":0.65},{"name":"shoot_2","position":[-0.05104,0.2756,-0.43864],"yaw":1.68664,"size":0.765},{"name":"shoot_3","position":[-0.47804,0.3536,-0.09607],"yaw":2.94327,"size":0.88},{"name":"shoot_4","position":[-0.19398,0.1976,0.34478],"yaw":4.19991,"size":0.65},{"name":"shoot_5","position":[0.29912,0.2756,0.32487],"yaw":5.45655,"size":0.765}]},"runner-a":{"path":"trees/parts/runner-a.glb","sockets":[{"name":"central_shoot","position":[0.025,0.17,0.01],"yaw":0.1,"size":1},{"name":"shoot_1","position":[0.39867,0.0646,-0.18284],"yaw":0.43,"size":0.65},{"name":"shoot_2","position":[-0.39927,0.0901,-0.28336],"yaw":2.5244,"size":0.765},{"name":"shoot_3","position":[-0.05053,0.1156,0.53823],"yaw":4.61879,"size":0.88}]},"runner-b":{"path":"trees/parts/runner-b.glb","sockets":[{"name":"central_shoot","position":[0.025,0.17,0.01],"yaw":0.1,"size":1},{"name":"shoot_1","position":[0.39867,0.0646,-0.18284],"yaw":0.43,"size":0.65},{"name":"shoot_2","position":[-0.2041,0.0901,-0.44503],"yaw":2.0008,"size":0.765},{"name":"shoot_3","position":[-0.49139,0.1156,0.22536],"yaw":3.57159,"size":0.88},{"name":"shoot_4","position":[0.18284,0.0646,0.39867],"yaw":5.14239,"size":0.65}]},"myrtle-a":{"path":"trees/parts/myrtle-a.glb","sockets":[]},"myrtle-b":{"path":"trees/parts/myrtle-b.glb","sockets":[]},"heather-a":{"path":"trees/parts/heather-a.glb","sockets":[]},"heather-b":{"path":"trees/parts/heather-b.glb","sockets":[]},"aloe-a":{"path":"trees/parts/aloe-a.glb","sockets":[]},"aloe-b":{"path":"trees/parts/aloe-b.glb","sockets":[]},"extension-a":{"path":"trees/parts/extension-a.glb","sockets":[{"name":"extension_leader","position":[0.63,0.33,0.12],"yaw":0.06,"size":0.86}]},"extension-b":{"path":"trees/parts/extension-b.glb","sockets":[{"name":"extension_leader","position":[0.63,0.43,0.12],"yaw":0.06,"size":0.86},{"name":"extension_lateral","position":[0.35,0.24,-0.41],"yaw":1.12,"size":0.57}]}},"families":[{"id":"honeycrown","kind":"tree","label":"Honeycrown","layout":"branches","stems":["fork-a","fork-b"],"tips":["honey-a","honey-b"],"width":[0.83,1.18],"height":[0.85,1.21],"tipSize":[0.88,1.14],"elevation":[-0.06,0.07],"extensions":["extension-a","extension-b"],"extensionChance":0.36,"example":{"path":"trees/specimens/honeycrown.glb","seed":14}},{"id":"mesa-umbrella","kind":"tree","label":"Mesa Umbrella","layout":"branches","stems":["mesa-a","mesa-b"],"tips":["table-a","table-b"],"width":[0.91,1.27],"height":[0.8,1.1],"tipSize":[0.91,1.14],"elevation":[-0.04,0.09],"extensions":["extension-a","extension-b"],"extensionChance":0.36,"example":{"path":"trees/specimens/mesa-umbrella.glb","seed":14}},{"id":"candlepine","kind":"tree","label":"Candlepine","layout":"spire","stems":["pine-a","pine-b"],"tips":["whorl-a","whorl-b"],"width":[0.79,1.23],"height":[0.87,1.22],"tipSize":[0.87,1.14],"elevation":[0,0],"count":[4,6],"example":{"path":"trees/specimens/candlepine.glb","seed":14}},{"id":"tidal-feather","kind":"palm","label":"Tidal Feather Palm","layout":"whorl","stems":["palm-a","palm-b"],"tips":["feather-a","feather-b"],"width":[0.88,1.17],"height":[0.85,1.2],"tipSize":[0.87,1.16],"elevation":[-0.13,0.22],"count":[8,12],"example":{"path":"trees/specimens/tidal-feather.glb","seed":14}},{"id":"pleated-fan","kind":"palm","label":"Pleated Fan Palm","layout":"whorl","stems":["palm-a","palm-b"],"tips":["fan-a","fan-b"],"width":[0.86,1.18],"height":[0.8,1.15],"tipSize":[0.88,1.15],"elevation":[-0.16,0.21],"count":[7,10],"example":{"path":"trees/specimens/pleated-fan.glb","seed":14}},{"id":"ribbon-palm","kind":"palm","label":"Ribbon Palm","layout":"whorl","stems":["palm-a","palm-b"],"tips":["paddle-a","paddle-b"],"width":[0.9,1.16],"height":[0.81,1.18],"tipSize":[0.86,1.15],"elevation":[-0.22,0.13],"count":[7,10],"example":{"path":"trees/specimens/ribbon-palm.glb","seed":14}},{"id":"lantern-myrtle","kind":"bush","label":"Lantern Myrtle","layout":"branches","stems":["brush-a","brush-b"],"tips":["myrtle-a","myrtle-b"],"width":[0.85,1.2],"height":[0.84,1.13],"tipSize":[0.87,1.19],"elevation":[-0.14,0.17],"example":{"path":"trees/specimens/lantern-myrtle.glb","seed":14}},{"id":"coral-heather","kind":"bush","label":"Coral Heather","layout":"branches","stems":["brush-a","brush-b"],"tips":["heather-a","heather-b"],"width":[0.85,1.15],"height":[0.84,1.22],"tipSize":[0.85,1.18],"elevation":[-0.22,0.19],"example":{"path":"trees/specimens/coral-heather.glb","seed":14}},{"id":"ember-aloe","kind":"bush","label":"Ember Aloe","layout":"branches","stems":["runner-a","runner-b"],"tips":["aloe-a","aloe-b"],"width":[0.9,1.27],"height":[0.83,1.18],"tipSize":[0.87,1.19],"elevation":[-0.11,0.15],"example":{"path":"trees/specimens/ember-aloe.glb","seed":14}}]}/* catalog-end */;

  function randomStream(value) {
    let state = 2166136261;
    for (const ch of String(value)) {
      state = Math.imul(state ^ ch.charCodeAt(0), 16777619);
    }
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      let n = Math.imul(state ^ (state >>> 15), 1 | state);
      n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }

  function multiply(a, b) {
    const [x, y, z, w] = a, [i, j, k, r] = b;
    return [w*i + x*r + y*k - z*j, w*j - x*k + y*r + z*i,
      w*k + x*j - y*i + z*r, w*r - x*i - y*j - z*k];
  }

  function rotation(yaw, elevation, twist) {
    const axis = (a, angle) => {
      const result = [0, 0, 0, Math.cos(angle / 2)];
      result[a] = Math.sin(angle / 2);
      return result;
    };
    return multiply(multiply(axis(1, yaw), axis(2, elevation)), axis(0, twist));
  }

  function plan(familyId, seed) {
    const family = catalog.families.find(f => f.id === familyId);
    if (!family) throw new RangeError("Unknown tree family " + familyId);
    const random = randomStream(familyId + "/" + seed);
    const range = (a, b) => a + (b - a) * random();
    const choose = items => items[Math.floor(random() * items.length)];
    const part = choose(family.stems);
    const shape = catalog.parts[part];
    const width = range(...family.width);
    const height = range(...family.height);
    const root = {
      id: "stem", part, path: shape.path, parent: null,
      translation: [0, 0, 0], rotation: rotation(range(-Math.PI, Math.PI), 0, 0),
      scale: [width, height, width]
    };
    const nodes = [root];
    let count;
    if (family.count) {
      count = Math.floor(range(family.count[0], family.count[1] + 1));
    } else {
      count = shape.sockets.length;
    }
    const phase = range(0, Math.PI * 2);
    for (let i = 0; i < count; i++) {
      const socket = family.layout === "whorl" ? shape.sockets[0] : shape.sockets[i];
      const attachment = choose(family.tips);
      let size = range(...family.tipSize) * socket.size;
      let yaw = socket.yaw + range(-0.22, 0.22);
      let elevation = range(...family.elevation);
      let twist = range(-0.12, 0.12);
      let translation = socket.position.slice();
      if (family.layout === "whorl") {
        // Interleave raised, shorter new leaves with older spreading outer leaves.
        yaw = phase + i * 2.39996323 + range(-0.095, 0.095);
        const inner = i >= Math.floor(count * 0.63);
        if (inner) {
          elevation += range(0.47, 0.79);
          size *= range(0.61, 0.82);
          translation[1] += 0.075;
        }
        twist = range(-0.20, 0.20);
      } else if (family.layout === "spire") {
        // Distribute each whorl along the bole, retaining a small terminal crown.
        const t = i / (count - 1);
        translation = shape.sockets[0].position.map((v, axis) =>
          v + (shape.sockets[shape.sockets.length - 1].position[axis] - v) * t);
        size = (1.02 - 0.69 * t) * range(...family.tipSize);
        yaw = phase + 2.39996323 * i;
        elevation = 0;
        twist = 0;
      }
      const scale = [size * range(0.90, 1.12), size * range(0.89, 1.15), size * range(0.89, 1.15)];
      const tipId = "tip-" + (i + 1);
      if (family.extensions && i > 0 && random() < family.extensionChance) {
        const joint = choose(family.extensions);
        const branchId = "branch-" + i;
        nodes.push({
          id: branchId, part: joint, path: catalog.parts[joint].path, parent: root.id,
          socket: socket.name, translation, rotation: rotation(yaw, elevation, twist),
          scale: [range(0.85, 1.30), range(0.86, 1.12), range(0.90, 1.12)]
        });
        catalog.parts[joint].sockets.forEach((end, j) => {
          const crown = j === 0 ? attachment : choose(family.tips);
          nodes.push({
            id: tipId + "-" + (j + 1), part: crown, path: catalog.parts[crown].path,
            parent: branchId, socket: end.name, translation: end.position.slice(),
            rotation: rotation(end.yaw + range(-0.32, 0.32), range(-0.09, 0.09), 0),
            scale: scale.map(value => value * end.size)
          });
        });
      } else {
        nodes.push({
          id: tipId, part: attachment, path: catalog.parts[attachment].path,
          parent: root.id, socket: socket.name, translation,
          rotation: rotation(yaw, elevation, twist), scale
        });
      }
    }
    return {family: familyId, seed: String(seed), nodes};
  }

  async function build(familyId, seed, loadPart) {
    const T = scope.THREE || (scope.AFRAME && scope.AFRAME.THREE);
    if (!T) throw new Error("Tree assembly requires THREE");
    const recipe = plan(familyId, seed);
    const result = new T.Group();
    result.name = familyId;
    result.userData.treeFamily = familyId;
    const roots = new Map();
    const models = await Promise.all(recipe.nodes.map(node => loadPart(node.path)));
    for (let i = 0; i < recipe.nodes.length; i++) {
      const node = recipe.nodes[i];
      const pivot = new T.Group();
      pivot.name = familyId + "/" + node.id;
      pivot.position.fromArray(node.translation);
      pivot.quaternion.fromArray(node.rotation);
      pivot.scale.fromArray(node.scale);
      pivot.add(models[i]);
      (node.parent ? roots.get(node.parent) : result).add(pivot);
      roots.set(node.id, pivot);
    }
    return result;
  }

  const families = catalog.families.map(({id, kind, label}) => Object.freeze({id, kind, label}));
  scope.PlanetTreeFactory = Object.freeze({
    families: Object.freeze(families), familyIds: Object.freeze(families.map(f => f.id)), plan, build
  });
})(globalThis);
