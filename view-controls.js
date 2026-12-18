let desktopEye;

function prepareViewControls() {
  desktopEye = world.camera.cameraEl.object3D.position.clone();
  window.addEventListener('keydown', event => {
    if (event.repeat || event.target?.closest?.('input, select, textarea, [contenteditable]')) return;
    if (event.key === 'Shift' || event.code === 'ShiftLeft' || event.code === 'ShiftRight') requestPilotBoost();
    if (event.code === 'KeyT' && !event.ctrlKey && !event.metaKey && !event.altKey) recenterView();
  });
  window.addEventListener('blur', () => { requestedBoostPilot = null; });
  world.camera.rightHand.addEventListener('gripdown', requestPilotBoost);
  world.camera.rightHand.addEventListener('thumbstickdown', recenterView);
}

// Camera drag accumulates in look-controls and is reapplied each frame.
function resetDesktopLook(yaw) {
  const camera = world.camera.cameraEl;
  const look = camera.components['look-controls'];
  if (look?.yawObject) look.yawObject.rotation.y = yaw;
  if (look?.pitchObject) look.pitchObject.rotation.x = 0;
  look?.magicWindowDeltaEuler?.set(0, 0, 0);
  camera.object3D.rotation.set(0, yaw, 0);
}

function rigHeading() {
  const rig = world.camera.holder.object3D;
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.quaternion);
  return Math.atan2(-forward.x, -forward.z);
}

function centerViewHeading(heading, keepEye = false) {
  if (!world.scene.is('vr-mode')) {
    resetDesktopLook(heading - rigHeading());
    return;
  }
  const rig = world.camera.holder.object3D, camera = world.scene.camera;
  const gaze = camera.getWorldDirection(new THREE.Vector3());
  if (Math.hypot(gaze.x, gaze.z) < .05) return;
  const eye = keepEye ? camera.getWorldPosition(new THREE.Vector3()) : null;
  const yaw = Math.atan2(-gaze.x, -gaze.z);
  // Rotate only the playspace around its vertical axis, leaving the tracked
  // headset pose and controller transforms under WebXR control.
  rig.rotateY(heading - yaw);
  if (eye) rig.position.add(eye.sub(camera.getWorldPosition(new THREE.Vector3())));
}

function faceRoomSpawn(heading) {
  const rig = world.camera.holder.object3D;
  rig.rotation.set(0, heading, 0);
  centerViewHeading(heading);
  if (!world.scene.is('vr-mode')) return;
  const offset = world.scene.camera.getWorldPosition(new THREE.Vector3()).sub(rig.position);
  rig.position.x -= offset.x;
  rig.position.z -= offset.z;
}

function placeShipSeat(parent, position, rotation) {
  const seat = flightModel.getObjectByName('SEAT_CAMERA_ANCHOR');
  parent.add(flightModel);
  flightModel.quaternion.copy(rotation);
  if (seat) {
    const offset = parent.worldToLocal(seat.getWorldPosition(new THREE.Vector3()));
    flightModel.position.add(position.clone().sub(offset));
  }
}

function shipSeatRotation() {
  const rotation = flightModel.userData.seatRotation;
  return rotation ? new THREE.Quaternion().fromArray(rotation) : flightModel.quaternion.clone();
}

function centerCockpitView() {
  requestedBoostPilot = null;
  rushGame?.restoreBank();
  centerChaseCamera();
  centerViewHeading(0);
  const rig = world.camera.holder.object3D;
  if (!world.scene.is('vr-mode') && desktopEye) world.camera.cameraEl.object3D.position.copy(desktopEye);
  if (flightModel) {
    const eye = rig.worldToLocal(world.scene.camera.getWorldPosition(new THREE.Vector3()));
    const rotation = rig.quaternion.clone().invert().multiply(shipSeatRotation());
    placeShipSeat(rig, eye, rotation);
  }
}

function recenterView() {
  if (warp || document.querySelector('dialog[open]')) return;
  if (shipyardOpen) {
    if (yardRoom.active) centerViewHeading(rigHeading(), true);
    return;
  }
  if (survey?.mode === 'walk') centerViewHeading(0, true);
  else if (ship?.health) centerCockpitView();
}
