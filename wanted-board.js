// =====================================================
// wanted-board.js  (Jack)
// A "WANTED" bounty board in the shipyard. It shows the two ships the player meets in the
// pirate chase (the Scrapwing raiders and the gold bounty ship), a short story and their rewards.
// Nothing on it can be pressed: it is only there to read before a flight.
//
// The idea comes from wanted posters and bounty boards in other games and shows
// (One Piece wanted posters, the bounty boards in Red Dead Redemption 2, the hologram
// "bounty pucks" in The Mandalorian); see the final documentation.
// Code written with Claude (AI) on 12/18/2026. The story text was drafted with Claude and edited by Jack.
//
// How it works:
//   1. the picture of the board is drawn with p5 (createGraphics, rect, text...) like in class
//   2. that picture becomes a three.js texture on a flat board in the shipyard
//   3. the two real ship models float in front of the board and turn slowly, like holograms
// =====================================================

// ---------- settings ----------
let BOARD_X = 6.2;          // where the board stands in the shipyard (m);
let BOARD_Z = 4.8;          // the player starts at (1.8, 11.2) looking toward -z, so this is ahead on the right
let BOARD_WIDTH = 2.6;      // size of the board (m)
let BOARD_HEIGHT = 1.7;
let BOARD_BOTTOM = 0.55;    // height of the lower edge of the board above the floor (m)
let PICTURE_WIDTH = 1530;   // size of the p5 picture (pixels): same shape as the board
let PICTURE_HEIGHT = 1000;
let MODEL_WIDTH = 0.85;     // how wide the two little ships are (m)
let MODEL_SPIN = 0.5;       // how fast they turn (radians per second)

// ---------- state ----------
let wantedBoard = null;     // the board once it is built (see makeWantedBoard)
let boardTime = 0;          // seconds, for the turning and bobbing of the models


// called every frame from updatePauseAndWarp() in pause-warp.js
function updateWantedBoard(seconds) {
  // only in the standard shipyard: the premium yards have a different layout
  if (shipyardOpen == false || yardRoom.active == false || yardRoom.environment) {
    return;
  }
  if (wantedBoard == null) {
    wantedBoard = makeWantedBoard(yardRoom);
  }

  // the ship models load in space-chase.js; add each one as soon as it is ready
  if (wantedBoard.pirate == null && pirateTemplate != null) {
    wantedBoard.pirate = makeBoardModel(pirateTemplate, PIRATE_WINGSPAN, false, -1);
  }
  if (wantedBoard.bounty == null && bountyTemplate != null) {
    wantedBoard.bounty = makeBoardModel(bountyTemplate, BOUNTY_WINGSPAN, true, 1);
  }

  // turn slowly and bob up and down a little, like a hologram
  boardTime += seconds;
  let models = [wantedBoard.pirate, wantedBoard.bounty];
  for (let i = 0; i < models.length; i++) {
    let m = models[i];
    if (m != null) {
      m.rotation.y += MODEL_SPIN * seconds;
      m.position.y = m.userData.baseY + sin(boardTime * 1.6 + i * 2) * 0.03;
    }
  }
}

// x position (m, from the board's center) of the middle of the left (-1) or right (1) card
function cardCenterX(side) {
  let pixelX = 392;                     // the left card is drawn from 40 to 745 px
  if (side == 1) {
    pixelX = 1137;                      // the right card from 785 to 1490 px
  }
  return (pixelX / PICTURE_WIDTH - 0.5) * BOARD_WIDTH;
}

// height (m, from the floor) of a pixel row of the picture
function boardY(pixelY) {
  return BOARD_BOTTOM + BOARD_HEIGHT - pixelY / PICTURE_HEIGHT * BOARD_HEIGHT;
}


// ---------- building the board ----------
function makeWantedBoard(room) {
  let board = { root: new THREE.Group(), pirate: null, bounty: null };
  board.root.position.set(BOARD_X, 0, BOARD_Z);
  // turn it to face the spot where the player starts
  board.root.rotation.y = Math.atan2(1.8 - BOARD_X, 11.2 - BOARD_Z);
  room.root.add(board.root);

  let metal = new THREE.MeshStandardMaterial({ color: 0x1b2440, roughness: 0.6, metalness: 0.5 });
  let cyan = new THREE.MeshBasicMaterial({ color: 0x5be7ff });

  // dark metal frame behind the picture, with a thin cyan light strip on top
  let frame = new THREE.Mesh(new THREE.BoxGeometry(BOARD_WIDTH + 0.14, BOARD_HEIGHT + 0.14, 0.08), metal);
  frame.position.set(0, BOARD_BOTTOM + BOARD_HEIGHT / 2, -0.05);
  board.root.add(frame);
  let strip = new THREE.Mesh(new THREE.BoxGeometry(BOARD_WIDTH + 0.14, 0.03, 0.1), cyan);
  strip.position.set(0, BOARD_BOTTOM + BOARD_HEIGHT + 0.085, -0.05);
  board.root.add(strip);

  // two legs and a foot plate
  for (let side = -1; side <= 1; side += 2) {
    let leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, BOARD_BOTTOM, 0.12), metal);
    leg.position.set(side * (BOARD_WIDTH / 2 - 0.35), BOARD_BOTTOM / 2, -0.05);
    board.root.add(leg);
  }
  let foot = new THREE.Mesh(new THREE.BoxGeometry(BOARD_WIDTH - 0.3, 0.05, 0.6), metal);
  foot.position.set(0, 0.025, -0.05);
  board.root.add(foot);

  // the picture drawn with p5 becomes the face of the board
  let picture = drawWantedPicture();
  let texture = new THREE.CanvasTexture(picture.elt);
  texture.colorSpace = THREE.SRGBColorSpace;
  let face = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_WIDTH, BOARD_HEIGHT),
                            new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  face.position.set(0, BOARD_BOTTOM + BOARD_HEIGHT / 2, 0);
  board.root.add(face);

  // a glowing hologram projector under each ship picture (no shelf: a shelf would hide the names)
  for (let side = -1; side <= 1; side += 2) {
    let padY = boardY(450);             // just inside the bottom of the picture area of the card
    let pad = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.02, 32), cyan);
    pad.position.set(cardCenterX(side), padY, 0.2);
    board.root.add(pad);
    // a faint cone of light going up from the projector
    let beam = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.16, 0.34, 32, 1, true),
                              new THREE.MeshBasicMaterial({ color: 0x5be7ff, transparent: true, opacity: 0.1,
                                                            blending: THREE.AdditiveBlending, depthWrite: false,
                                                            side: THREE.DoubleSide }));
    beam.position.set(cardCenterX(side), padY + 0.18, 0.2);
    board.root.add(beam);
  }
  return board;
}

// one of the two ship models, floating above the projector of the left (-1) or right (1) card
function makeBoardModel(template, wingspan, gold, side) {
  let ship3d = template.scene.clone(true);
  ship3d.position.copy(template.center).multiplyScalar(-1);   // the middle of the model at (0, 0, 0)

  // the bounty ship gets the same gold color as in the chase (with its own copies of the materials,
  // so the ships in the chase do not change)
  if (gold) {
    let meshes = [];
    ship3d.traverse(function (node) {
      if (node.isMesh) {
        meshes.push(node);
      }
    });
    for (let node of meshes) {
      let copy = node.material.clone();
      if (copy.color) {
        copy.color.lerp(new THREE.Color(0xffc640), 0.35);
      }
      node.material = copy;
    }
  }

  let model = new THREE.Group();
  let turn = new THREE.Group();
  turn.rotation.y = template.turn;                          // nose the same way as in the chase
  turn.scale.setScalar(template.scale * MODEL_WIDTH / wingspan);
  turn.add(ship3d);
  model.add(turn);
  model.rotation.x = 0.35;                                  // tipped toward the viewer to show the top
  model.userData.baseY = boardY(330);                       // the middle of the picture area of the card
  model.position.set(cardCenterX(side), model.userData.baseY, 0.2);
  wantedBoard.root.add(model);
  return model;
}


// ---------- the picture (p5) ----------
function drawWantedPicture() {
  let g = createGraphics(PICTURE_WIDTH, PICTURE_HEIGHT);
  g.pixelDensity(1);
  g.textFont('sans-serif');

  // background and border
  g.background(12, 19, 40);
  g.noFill();
  g.stroke(91, 231, 255);
  g.strokeWeight(6);
  g.rect(12, 12, PICTURE_WIDTH - 24, PICTURE_HEIGHT - 24, 24);
  g.noStroke();

  // header
  g.fill(255, 72, 60);
  g.textStyle(BOLD);
  g.textSize(104);
  g.textAlign(LEFT, TOP);
  g.text('WANTED', 48, 34);
  g.fill(91, 231, 255);
  g.textSize(34);
  g.textAlign(RIGHT, TOP);
  g.text('PARADE LANES BOUNTY OFFICE', PICTURE_WIDTH - 48, 46);
  g.fill(255, 198, 64);
  g.textStyle(NORMAL);
  g.textSize(26);
  g.text('DISABLE OR DESTROY  ·  PAID IN COINS', PICTURE_WIDTH - 48, 96);

  // the two cards
  drawWantedCard(g, 40, 'SCRAPWING RAIDERS', 'Salvaged starfighters, a gang of up to 4',
                 ['Dive in from above, slip in behind you',
                  'Green warning shots, then aimed fire',
                  'Shields: 3 hits each',
                  'More cargo in your hold = more raiders'],
                 '2 COINS', 'per ship');
  drawWantedCard(g, 785, 'THE GILDED SOVEREIGN', 'A stolen Celestial Sovereign, plated in gold',
                 ['Joins the raiders a few seconds in',
                  'Flies ahead of you, high and slow',
                  'Heavy armor: 14 hits',
                  'Your red ring locks onto it first'],
                 '15 COINS', 'the big one');

  // "AT LARGE" stamp, turned a little, on the right card
  g.push();
  g.translate(1385, 182);             // on the top right corner of the right card
  g.rotate(-0.25);
  g.noFill();
  g.stroke(255, 72, 60);
  g.strokeWeight(5);
  g.rect(-110, -34, 220, 68, 8);
  g.noStroke();
  g.fill(255, 72, 60);
  g.textStyle(BOLD);
  g.textSize(38);
  g.textAlign(CENTER, CENTER);
  g.text('AT LARGE', 0, 2);
  g.pop();

  // the story
  g.fill(20, 31, 60);
  g.rect(40, 782, PICTURE_WIDTH - 80, 190, 16);
  g.fill(91, 231, 255);
  g.textStyle(BOLD);
  g.textSize(26);
  g.textAlign(LEFT, TOP);
  g.text('CASE FILE', 66, 798);
  g.fill(225, 236, 255);
  g.textStyle(NORMAL);
  g.textSize(24);
  g.textLeading(31);
  g.text('Six cycles ago the Scrapwing Raiders broke into the Outpost yards and flew off with a brand-new ' +
         'Celestial Sovereign. They plated it in gold and now use it as their treasure barge, following pilots ' +
         'who come home from planets with full cargo holds. Watch the radar behind you. The Bounty Office pays ' +
         'for every raider you bring down, and pays the most for the Sovereign.',
         66, 836, PICTURE_WIDTH - 132, 130);
  return g;
}

// one card: x = its left edge; facts = the lines with a dot in front
function drawWantedCard(g, x, name, kind, facts, reward, rewardNote) {
  let w = 705;

  // card and the picture area (the 3D model floats in front of it)
  g.fill(20, 31, 60);
  g.rect(x, 170, w, 596, 16);
  g.fill(7, 12, 26);
  g.rect(x + 20, 190, w - 40, 280, 10);

  // hologram grid in the picture area
  g.stroke(91, 231, 255, 40);
  g.strokeWeight(2);
  for (let gx = x + 40; gx < x + w - 20; gx += 40) {
    g.line(gx, 190, gx, 470);
  }
  for (let gy = 210; gy < 470; gy += 40) {
    g.line(x + 20, gy, x + w - 20, gy);
  }
  // corner brackets
  g.stroke(91, 231, 255);
  g.strokeWeight(5);
  let left = x + 34;
  let right = x + w - 34;
  g.line(left, 204, left + 40, 204);
  g.line(left, 204, left, 244);
  g.line(right, 204, right - 40, 204);
  g.line(right, 204, right, 244);
  g.line(left, 456, left + 40, 456);
  g.line(left, 456, left, 416);
  g.line(right, 456, right - 40, 456);
  g.line(right, 456, right, 416);
  g.noStroke();
  g.fill(91, 231, 255);
  g.textStyle(NORMAL);
  g.textSize(18);
  g.textAlign(LEFT, TOP);
  g.text('HOLO-ID', left + 10, 214);

  // name and facts
  g.fill(255, 255, 255);
  g.textStyle(BOLD);
  g.textSize(42);
  g.text(name, x + 28, 488);
  g.fill(160, 190, 230);
  g.textStyle(NORMAL);
  g.textSize(24);
  g.text(kind, x + 28, 538);
  g.fill(225, 236, 255);
  g.textSize(23);
  for (let i = 0; i < facts.length; i++) {
    g.fill(91, 231, 255);
    g.circle(x + 36, 586 + i * 34, 8);
    g.fill(225, 236, 255);
    g.text(facts[i], x + 52, 574 + i * 34);
  }

  // reward, in a band at the bottom of the card
  g.fill(60, 46, 18);
  g.rect(x + 20, 708, w - 40, 48, 10);
  g.fill(255, 198, 64);
  g.textStyle(BOLD);
  g.textSize(22);
  g.textAlign(LEFT, CENTER);
  g.text('REWARD  ·  ' + rewardNote, x + 36, 732);
  g.textSize(38);
  g.textAlign(RIGHT, CENTER);
  g.text(reward, x + w - 36, 733);
  g.textStyle(NORMAL);
  g.textAlign(LEFT, TOP);
}
