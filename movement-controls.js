const WALK_MOVEMENT = {
  speed: 6, boost: 12, vrSprintSpeed: 9, acceleration: 14, braking: 22, turnRate: 1.8, snapAngle: Math.PI / 6
};

class MovementControls {
  constructor() {
    this.velocity = new THREE.Vector2();
    this.target = new THREE.Vector2();
    this.reset();
  }

  reset() {
    this.velocity.set(0, 0);
    this.yawSpeed = 0;
    this.snapTurnReady = false;
  }

  update(seconds, tuning, snapTurns = false) {
    const vr = world.scene.is('vr-mode');
    const left = vr ? world.getControllerLeftThumbstickRawData() || {} : {};
    const right = vr ? world.getControllerRightThumbstickRawData() || {} : {};
    const axis = value => Math.abs(value || 0) > .15 ? value : 0;
    let turn = Number(keyIsDown('KeyA') || keyIsDown('ArrowLeft'))
      - Number(keyIsDown('KeyD') || keyIsDown('ArrowRight'));
    const stickTurn = axis(right.x);
    let snap = 0;
    if (snapTurns) {
      if (Math.abs(stickTurn) <= .25) this.snapTurnReady = true;
      else if (this.snapTurnReady && Math.abs(stickTurn) >= .65) {
        snap = -Math.sign(stickTurn) * tuning.snapAngle;
        this.snapTurnReady = false;
      }
    } else turn -= stickTurn;

    const yaw = THREE.MathUtils.clamp(turn, -1, 1) * tuning.turnRate;
    this.yawSpeed = THREE.MathUtils.damp(this.yawSpeed, yaw, 12, seconds);
    if (Math.abs(this.yawSpeed) < .001) this.yawSpeed = 0;

    const ahead = Number(keyIsDown('KeyW')) - Number(keyIsDown('KeyS')) - axis(left.y);
    const side = Number(keyIsDown('KeyX')) - Number(keyIsDown('KeyZ')) + axis(left.x);
    const shift = keyIsDown('Shift') || keyIsDown('ShiftLeft') || keyIsDown('ShiftRight');
    const vrSprintSpeed = vr ? tuning.vrSprintSpeed : undefined;
    const fast = shift || (vrSprintSpeed !== undefined && world.isControllerLeftThumbstickPressed());
    const speed = fast ? (vrSprintSpeed ?? tuning.boost) : tuning.speed;
    this.target.set(ahead, side).clampLength(0, 1).multiplyScalar(speed);
    const response = this.target.lengthSq() < this.velocity.lengthSq() ? tuning.braking : tuning.acceleration;
    this.velocity.lerp(this.target, 1 - Math.exp(-response * seconds));
    if (this.velocity.lengthSq() < .0001) this.velocity.set(0, 0);
    return {yaw: snap + this.yawSpeed * seconds, tilt: axis(right.y)};
  }

  step(seconds, tryMove) {
    const ahead = this.velocity.x * seconds, side = this.velocity.y * seconds;
    if ((!ahead && !side) || tryMove(ahead, side)) return;
    // A blocked diagonal can still move along its unblocked component.
    if (ahead && side && tryMove(ahead, 0)) this.velocity.y = 0;
    else if (ahead && side && tryMove(0, side)) this.velocity.x = 0;
    else this.velocity.set(0, 0);
  }
}

function easeWalkingHeight(previous, height, seconds) {
  const eased = THREE.MathUtils.damp(previous ?? height, height, 14, seconds);
  return THREE.MathUtils.clamp(eased, height - .45, height + .45);
}
