/* Socket matrices and seeded assembly for the Planet Parade flora modules. */
(function (global) {
  "use strict";

  /* GENERATED SOCKET DATA */
  const catalog = {
    "sugarflare": {"roots":["single-stem","forked-stem"],"branches":[],"terminals":["sunwheel","star-cup"],"maxBranchDepth":0,"sockets":{"single-stem":{"crown":[1.0,0.0,0.0,0.0,0.0,1.0,0.0,0.0,0.0,0.0,1.0,0.0,0.024,0.68,-0.0,1.0]},"forked-stem":{"crown":[1.0,0.0,0.0,0.0,0.0,1.0,0.0,0.0,0.0,0.0,1.0,0.0,0.024,0.68,-0.0,1.0],"side":[-0.7026462,-0.1571254,-1e-07,0.0,-0.1571254,0.7026462,-1e-07,0.0,1e-07,-1e-07,-0.72,0.0,-0.31,0.62,-0.06,1.0]},"sunwheel":{},"star-cup":{}}},
    "inkcap": {"roots":["single-stipe","nurse-stipe"],"branches":[],"terminals":["pleated-parasol","ink-bell"],"maxBranchDepth":0,"sockets":{"single-stipe":{"crown":[0.9968017,-0.0799146,0.0,0.0,0.0799146,0.9968017,0.0,0.0,-0.0,0.0,1.0,0.0,0.045,0.49,-0.0,1.0]},"nurse-stipe":{"crown":[0.9968017,-0.0799146,0.0,0.0,0.0799146,0.9968017,0.0,0.0,-0.0,0.0,1.0,0.0,0.045,0.49,-0.0,1.0],"side":[0.6050564,-0.1353024,0.0,0.0,0.1353024,0.6050564,0.0,0.0,-0.0,0.0,0.62,0.0,0.29,0.27,-0.025,1.0]},"pleated-parasol":{},"ink-bell":{}}},
    "tidepitcher": {"roots":["single-rosette","twin-rosette"],"branches":[],"terminals":["lid-pitcher","curled-frond"],"maxBranchDepth":0,"sockets":{"single-rosette":{"crown":[-0.9872273,-0.1593183,-1e-07,0.0,-0.1593183,0.9872273,-1e-07,0.0,1e-07,-1e-07,-1.0,0.0,-0.044,0.38,-0.0,1.0]},"twin-rosette":{"crown":[-0.9872273,-0.1593183,-1e-07,0.0,-0.1593183,0.9872273,-1e-07,0.0,1e-07,-1e-07,-1.0,0.0,-0.044,0.38,-0.0,1.0],"side":[0.6313697,-0.1545067,0.0,0.0,0.1545067,0.6313697,0.0,0.0,-0.0,0.0,0.65,0.0,0.285,0.335,0.065,1.0]},"lid-pitcher":{},"curled-frond":{}}},
    "ribbonroot": {"roots":["split-heart","fan-heart"],"branches":["runner","forked-runner"],"terminals":["coiled-tip"],"maxBranchDepth":2,"sockets":{"split-heart":{"runner1":[0.1381725,-0.9902681,-0.0166607,0.0,0.9831467,0.1391733,-0.118547,0.0,0.119712,0.0,0.9928086,0.0,0.2850414,0.042,-0.0585439,1.0],"runner2":[-0.1286967,-0.9259006,0.019241,0.0,-0.915723,0.1301271,0.1369066,0.0,-0.138252,-0.0,-0.9247223,0.0,-0.2832636,0.042,0.0666165,1.0]},"fan-heart":{"runner1":[0.1389229,-0.9902681,-0.0083453,0.0,0.9884861,0.1391733,-0.0593803,0.0,0.0599639,0.0,0.9982005,0.0,0.288039,0.042,-0.0413464,1.0],"runner2":[-0.0797012,-0.9259006,-0.1028629,0.0,-0.5671024,0.130127,-0.7319062,0.0,0.7390991,-0.0,-0.5726756,0.0,-0.1965929,0.042,-0.2145396,1.0],"runner3":[-0.0349004,-0.8615332,0.1159419,0.0,-0.2483288,0.1210808,0.824968,0.0,-0.8330755,-0.0,-0.2507693,0.0,-0.0606084,0.042,0.2846096,1.0]},"runner":{"tip":[0.1387936,-0.1485946,-0.8047087,0.0,0.0252563,0.8165902,-0.1464325,0.0,0.8179232,-0.0,0.1410728,0.0,0.04,0.42,-0.092,1.0]},"forked-runner":{"tip":[0.1387936,-0.1485946,-0.8047087,0.0,0.0252563,0.8165902,-0.1464325,0.0,0.8179232,-0.0,0.1410728,0.0,0.04,0.42,-0.092,1.0],"spur":[-0.5200927,-0.4380681,-0.0,0.0,-0.4380681,0.5200927,-1e-07,0.0,1e-07,-1e-07,-0.68,0.0,-0.162,0.337,-0.072,1.0]},"coiled-tip":{}}},
    "prismfern": {"roots":["geode","fan-geode"],"branches":["prism-fork"],"terminals":["lance","lotus"],"maxBranchDepth":1,"sockets":{"geode":{"crown":[0.9896334,-0.0799146,-0.1193292,0.0,0.0793399,0.9968017,-0.0095667,0.0,0.1197121,-0.0,0.9928086,0.0,0.0,0.1,-0.0,1.0]},"fan-geode":{"crown":[0.9896334,-0.0799146,-0.1193292,0.0,0.0793399,0.9968017,-0.0095667,0.0,0.1197121,-0.0,0.9928086,0.0,0.0,0.1,-0.0,1.0],"west":[-0.6743801,-0.3623819,-0.0824063,0.0,-0.3597064,0.6793963,-0.0439546,0.0,0.093396,-1e-07,-0.7643148,0.0,-0.127,0.1,-0.015,1.0],"east":[0.4133689,-0.3226894,-0.2477856,0.0,0.2767735,0.4819456,-0.1659062,0.0,0.2981988,0.0,0.497471,0.0,0.117,0.094,-0.037,1.0]},"prism-fork":{"tip":[-0.7571465,-0.1065438,-0.4554971,0.0,-0.0912961,0.8835997,-0.0549236,0.0,0.4587965,-1e-07,-0.7626308,0.0,-0.022,0.215,-0.0,1.0],"spur":[0.5818062,-0.2254554,-0.1423777,0.0,0.2189935,0.598974,-0.0535914,0.0,0.1521297,0.0,0.6216563,0.0,0.103,0.145,-0.027,1.0]},"lance":{},"lotus":{}}}
  };
  /* END SOCKET DATA */

  function seedNumber(seed) {
    if (typeof seed === "number" && Number.isFinite(seed)) return seed >>> 0;
    let hash = 2166136261;
    for (const char of String(seed == null ? "" : seed)) {
      hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
    }
    return hash >>> 0;
  }

  function seedStream(seed) {
    let state = seedNumber(seed);
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function plan(familyId, seed) {
    const family = catalog[familyId];
    if (!Object.prototype.hasOwnProperty.call(catalog, familyId)) {
      throw new RangeError("Unknown flora family " + familyId);
    }
    const random = seedStream(seed);
    const choose = list => list[Math.floor(random() * list.length)];
    const trailing = familyId === "ribbonroot";
    const instances = [];
    function place(module, depth, parent, socket, rollRadians) {
      const id = instances.length;
      instances.push({ id, module, parent, socket, rollRadians });
      for (const label of Object.keys(family.sockets[module])) {
        const sprout = depth < family.maxBranchDepth &&
          ((trailing && depth === 0) || random() < 0.48);
        const next = choose(sprout ? family.branches : family.terminals);
        const roll = trailing ? -0.57 + 1.14 * random() : Math.PI * 2 * random();
        place(next, depth + 1, id, label, roll);
      }
    }
    place(choose(family.roots), 0, null, null, 0);
    return instances;
  }

  async function assemble(familyId, seed, loadPart) {
    const instances = plan(familyId, seed);
    const T = global.THREE || (global.AFRAME && global.AFRAME.THREE);
    if (!T) throw new Error("Flora assembly requires THREE.");
    const family = catalog[familyId];
    const objects = await Promise.all(instances.map(async item => {
      const path = "flora/" + familyId + "/modules/" + item.module + ".glb";
      const loaded = await loadPart(path);
      const root = loaded && (loaded.scene || loaded);
      if (!root || !root.isObject3D) throw new TypeError("Expected Object3D from " + path);
      const group = new T.Group();
      group.name = familyId + "_" + item.id + "_" + item.module;
      group.userData.floraModule = item.module;
      group.add(root);
      return group;
    }));
    const rotation = new T.Matrix4();
    for (const item of instances.slice(1)) {
      const socket = family.sockets[instances[item.parent].module][item.socket];
      const matrix = new T.Matrix4().fromArray(socket);
      matrix.multiply(rotation.makeRotationY(item.rollRadians));
      const group = objects[item.id];
      matrix.decompose(group.position, group.quaternion, group.scale);
      objects[item.parent].add(group);
    }
    const root = objects[0];
    root.userData.floraFamily = familyId;
    root.userData.floraSeed = seed;
    return root;
  }

  global.PlanetFlora = Object.freeze({ families: Object.freeze(Object.keys(catalog)), plan, assemble });
})(typeof window === "undefined" ? globalThis : window);
