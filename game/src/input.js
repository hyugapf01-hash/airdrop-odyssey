// Keyboard and pointer input. Held keys give a thrust vector; one-shot presses (start,
// pause, warp hold, interact, mute) are queued as bit flags and taken once by the loop, so
// a press between two frames is never lost and never counted twice. The mouse aims the ship
// and holding the button fires; the loop converts the screen point to world coordinates.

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

export function createInput(target) {
  const keys = { up: false, down: false, left: false, right: false, warp: false };
  let actions = 0;
  let mouseX = 640;
  let mouseY = 300;
  let mouseDown = false;
  let spaceDown = false;

  // A virtual stick the play-test (and the screenshot autopilot) can drive instead of keys.
  const virtual = { tx: 0, ty: 0, fire: false, aimX: null, aimY: null, warp: false, active: false };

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
  });
  target.addEventListener('pointermove', (event) => {
    const rect = target.getBoundingClientRect();
    mouseX = event.clientX - rect.left;
    mouseY = event.clientY - rect.top;
  });
  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    mouseX = event.clientX - rect.left;
    mouseY = event.clientY - rect.top;
    mouseDown = true;
    actions |= ACTION_CONFIRM;
  });
  window.addEventListener('pointerup', () => { mouseDown = false; });
  target.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Thrust vector from held keys (-1..1 each axis), or the virtual stick when active. */
    thrust() {
      if (virtual.active) return { tx: virtual.tx, ty: virtual.ty };
      return {
        tx: (keys.right ? 1 : 0) - (keys.left ? 1 : 0),
        ty: (keys.down ? 1 : 0) - (keys.up ? 1 : 0),
      };
    },
    firing() {
      return virtual.active ? virtual.fire : (mouseDown || spaceDown);
    },
    warpHeld() {
      return virtual.active ? virtual.warp : keys.warp;
    },
    /** Mouse position in CSS pixels inside the canvas. */
    mouse() { return { x: mouseX, y: mouseY }; },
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
