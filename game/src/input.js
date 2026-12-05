// Keyboard and pointer input. Held keys give a thrust vector; one-shot presses (start,
// pause, warp hold, interact, mute) are queued as bit flags and taken once by the loop, so
// a press between two frames is never lost and never counted twice. The mouse aims the ship
// and holding the button fires; the loop converts the screen point to world coordinates.
//
// Touch is twin-stick: a finger on the left half of the screen is a floating virtual
// joystick for thrust, a finger on the right half drags the aim point (relative to where
// it was, so the crosshair never jumps under the finger) and fires automatically while
// it is down. Both fingers work at once, tracked by pointerId. Mouse and keyboard
// behaviour is unchanged: moving the mouse hands aim back to the mouse.

import { VIEW } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_INTERACT = 4;
export const ACTION_MUTE = 8;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const INTERACT = new Set(['KeyE']);
const MUTE = new Set(['KeyM']);
const WARP = new Set(['KeyQ']);

/** Joystick travel in CSS pixels: finger distance from the stick origin maps 0..1 thrust. */
const STICK_RADIUS = 56;
/** How far the aim point moves per pixel of finger drag, in view units (1 = on-screen 1:1). */
const AIM_SENSITIVITY = 1.2;

export function createInput(target) {
  const keys = { up: false, down: false, left: false, right: false, warp: false };
  let actions = 0;
  let mouseX = 640;
  let mouseY = 300;
  let mouseDown = false;
  let spaceDown = false;

  // A virtual stick the play-test (and the screenshot autopilot) can drive instead of keys.
  const virtual = { tx: 0, ty: 0, fire: false, aimX: null, aimY: null, warp: false, active: false };

  // Twin-stick touch state. The stick and the aim are tracked by pointerId so two
  // fingers work independently; the aim point lives in VIEW (1280x720) coordinates and
  // persists after the finger lifts, so the ship keeps aiming where it was pointed.
  let stickId = null;
  let stickOrigin = { x: 0, y: 0 };
  let stickVec = { tx: 0, ty: 0 };
  let aimId = null;
  let aimStart = { x: 0, y: 0 };
  let aimAnchor = { x: VIEW.width / 2, y: VIEW.height / 2 };
  let aimView = { x: VIEW.width / 2, y: VIEW.height / 2 };
  let aimValid = false;
  let aimDown = false;
  // Touch action buttons (WARP hold / VAULT tap) drive these; see setTouchWarp/queueInteract.
  let touchWarp = false;

  // The touch overlay (joystick + aim reticle) lives in index.html; it is positioned
  // from here because only this module sees the touch events. Missing elements (tests
  // that construct input without the page) are simply skipped.
  const stickBase = document.getElementById('stick-base');
  const stickKnob = document.getElementById('stick-knob');
  const aimReticle = document.getElementById('aim-reticle');

  /** CSS pixels per VIEW unit on this screen, and the letterbox offset of the view. */
  function viewTransform() {
    const rect = target.getBoundingClientRect();
    const scale = Math.min(rect.width / VIEW.width, rect.height / VIEW.height) || 1;
    return {
      scale,
      offsetX: (rect.width - VIEW.width * scale) / 2,
      offsetY: (rect.height - VIEW.height * scale) / 2,
    };
  }

  function showStick() {
    if (!stickBase || !stickKnob) return;
    stickBase.style.display = 'block';
    stickKnob.style.display = 'block';
    stickBase.style.left = `${stickOrigin.x - STICK_RADIUS}px`;
    stickBase.style.top = `${stickOrigin.y - STICK_RADIUS}px`;
    stickKnob.style.left = `${stickOrigin.x + stickVec.tx * STICK_RADIUS - 24}px`;
    stickKnob.style.top = `${stickOrigin.y + stickVec.ty * STICK_RADIUS - 24}px`;
  }

  function hideStick() {
    if (!stickBase || !stickKnob) return;
    stickBase.style.display = 'none';
    stickKnob.style.display = 'none';
  }

  function showAim() {
    if (!aimReticle) return;
    const { scale, offsetX, offsetY } = viewTransform();
    aimReticle.style.display = 'block';
    aimReticle.style.left = `${offsetX + aimView.x * scale - 15}px`;
    aimReticle.style.top = `${offsetY + aimView.y * scale - 15}px`;
  }

  function hideAim() {
    if (!aimReticle) return;
    aimReticle.style.display = 'none';
  }

  function startStick(event, x, y) {
    stickId = event.pointerId;
    stickOrigin = { x, y };
    stickVec = { tx: 0, ty: 0 };
    showStick();
  }

  function moveStick(x, y) {
    let dx = (x - stickOrigin.x) / STICK_RADIUS;
    let dy = (y - stickOrigin.y) / STICK_RADIUS;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    stickVec = { tx: dx, ty: dy };
    showStick();
  }

  function startAim(event, x, y) {
    aimId = event.pointerId;
    aimStart = { x, y };
    aimAnchor = { ...aimView };
    aimDown = true;
    aimValid = true;
    showAim();
  }

  function moveAim(x, y) {
    const { scale } = viewTransform();
    aimView = {
      x: Math.max(0, Math.min(VIEW.width, aimAnchor.x + ((x - aimStart.x) / scale) * AIM_SENSITIVITY)),
      y: Math.max(0, Math.min(VIEW.height, aimAnchor.y + ((y - aimStart.y) / scale) * AIM_SENSITIVITY)),
    };
    showAim();
  }

  function endTouch(event) {
    if (event.pointerId === stickId) {
      stickId = null;
      stickVec = { tx: 0, ty: 0 };
      hideStick();
    }
    if (event.pointerId === aimId) {
      aimId = null;
      aimDown = false;
    }
  }

  function clearTouch() {
    stickId = null;
    stickVec = { tx: 0, ty: 0 };
    aimId = null;
    aimDown = false;
    touchWarp = false;
    hideStick();
  }

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) keys.up = true;
    else if (DOWN.has(event.code)) keys.down = true;
    else if (LEFT.has(event.code)) keys.left = true;
    else if (RIGHT.has(event.code)) keys.right = true;
    else if (WARP.has(event.code)) keys.warp = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
      spaceDown = true;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (INTERACT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_INTERACT;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) keys.up = false;
    else if (DOWN.has(event.code)) keys.down = false;
    else if (LEFT.has(event.code)) keys.left = false;
    else if (RIGHT.has(event.code)) keys.right = false;
    else if (WARP.has(event.code)) keys.warp = false;
    else if (CONFIRM.has(event.code)) spaceDown = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    keys.up = false; keys.down = false; keys.left = false; keys.right = false; keys.warp = false;
    mouseDown = false; spaceDown = false;
    clearTouch();
  });
  target.addEventListener('pointermove', (event) => {
    const rect = target.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (event.pointerType === 'touch') {
      if (event.pointerId === stickId) moveStick(x, y);
      else if (event.pointerId === aimId) moveAim(x, y);
      return;
    }
    mouseX = x;
    mouseY = y;
    // A real mouse move hands aim back to the mouse (hybrid touch+laptop screens).
    if (aimValid) {
      aimValid = false;
      hideAim();
    }
  });
  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    // Every press confirms (start on the title screen, resume when paused), touch included.
    actions |= ACTION_CONFIRM;
    if (event.pointerType === 'touch') {
      if (x < rect.width / 2) {
        if (stickId === null) startStick(event, x, y);
      } else if (aimId === null) {
        startAim(event, x, y);
      }
      return;
    }
    mouseX = x;
    mouseY = y;
    mouseDown = true;
  });
  window.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'touch') endTouch(event);
    else mouseDown = false;
  });
  target.addEventListener('pointercancel', (event) => {
    if (event.pointerType === 'touch') endTouch(event);
    else mouseDown = false;
  });
  target.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Thrust vector from held keys (-1..1 each axis), the touch stick, or the virtual stick. */
    thrust() {
      if (virtual.active) return { tx: virtual.tx, ty: virtual.ty };
      if (stickId !== null) return { tx: stickVec.tx, ty: stickVec.ty };
      return {
        tx: (keys.right ? 1 : 0) - (keys.left ? 1 : 0),
        ty: (keys.down ? 1 : 0) - (keys.up ? 1 : 0),
      };
    },
    firing() {
      return virtual.active ? virtual.fire : (mouseDown || spaceDown || aimDown);
    },
    warpHeld() {
      return virtual.active ? virtual.warp : (keys.warp || touchWarp);
    },
    /** Hold-to-warp from the touch WARP button (the Q key's equivalent). */
    setTouchWarp(value) {
      touchWarp = Boolean(value);
    },
    /** One vault interaction from the touch VAULT button (the E key's equivalent). */
    queueInteract() {
      actions |= ACTION_INTERACT;
    },
    /** Mouse position in CSS pixels inside the canvas. */
    mouse() { return { x: mouseX, y: mouseY }; },
    /** Touch aim point in VIEW (1280x720) coordinates, or null when the mouse owns aim. */
    touchAim() {
      return aimValid ? { x: aimView.x, y: aimView.y } : null;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Drive the game without hardware: used by the screenshot autopilot and play-tests. */
    setVirtual(next) {
      Object.assign(virtual, next, { active: true });
    },
    clearVirtual() {
      virtual.tx = 0; virtual.ty = 0; virtual.fire = false; virtual.warp = false;
      virtual.aimX = null; virtual.aimY = null; virtual.active = false;
    },
    get virtualAim() {
      return virtual.aimX === null ? null : { x: virtual.aimX, y: virtual.aimY };
    },
  };
}
