// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between five screens: title, play, paused, game over and win.
//
// ?seed=N fixes the world layout. ?shot=start|play|vault|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.

import { BEST_KEY, PLANETS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_AIRDROP, EVENT_FRAGMENT, EVENT_HIT, EVENT_KILL, EVENT_MINE, EVENT_OVER, EVENT_STORM, EVENT_VAULT, EVENT_WARP, EVENT_WIN } from './world.js';
import { ACTION_CONFIRM, ACTION_INTERACT, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, false);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // E presses are queued here by handleActions and spent by the next simulation step,
  // because takeActions() may only be called once per frame.
  let pendingInteract = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    newBest = false;
    world.begin();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Playing. Mine BTC, watch your fuel, and claim the airdrops.');
  }

  // DOM menus (title / game over / win) and the touch action bar. The canvas keeps
  // drawing the world behind them; a click anywhere on a visible menu starts a run.
  const isTouch = typeof window !== 'undefined'
    && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
  if (isTouch) document.body.classList.add('touch');
  const menuTitle = document.getElementById('menu-title');
  const menuOver = document.getElementById('menu-over');
  const menuWin = document.getElementById('menu-win');
  const actionBar = document.getElementById('action-bar');
  const btnWarp = document.getElementById('btn-warp');
  const btnVault = document.getElementById('btn-vault');
  let newBest = false;
  let shownScreen = null;

  function fmt(n) { return n.toLocaleString('en-US'); }

  function showMenu(menu) {
    for (const m of [menuTitle, menuOver, menuWin]) {
      if (m) m.classList.toggle('on', m === menu);
    }
    if (actionBar) actionBar.style.display = 'none';
  }

  function fillEndMenu(scoreEl, bestEl, badgeEl, statsEl, won) {
    const st = world.state;
    if (scoreEl) scoreEl.textContent = fmt(st.score);
    if (bestEl) bestEl.innerHTML = `BEST <b>${fmt(best)}</b>`;
    if (badgeEl) badgeEl.classList.toggle('show', newBest);
    if (statsEl) {
      const p = PLANETS[st.planetIndex];
      statsEl.innerHTML = won
        ? `<b>${st.btc.toFixed(1)} BTC</b> secured · <b>${st.stats.kills}</b> hackers down · <b>${st.stats.warps}</b> warps · <b>${st.stats.airdrops}</b> airdrops`
        : `<b>${st.btc.toFixed(1)} BTC</b> mined · <b>${st.stats.kills}</b> hackers down · <b>${st.stats.airdrops}</b> airdrops · reached <b>${p.name}</b> (${st.planetIndex + 1}/5 worlds)`;
    }
  }

  function syncMenus() {
    if (screen === shownScreen) return;
    shownScreen = screen;
    if (screen === SCREEN_TITLE) {
      const tb = document.getElementById('title-best');
      if (tb) tb.innerHTML = best > 0 ? `BEST <b>${fmt(best)}</b>` : 'NO RUNS YET — BE THE FIRST';
      showMenu(menuTitle);
    } else if (screen === SCREEN_OVER) {
      fillEndMenu(document.getElementById('over-score'), document.getElementById('over-best'), document.getElementById('over-badge'), document.getElementById('over-stats'), false);
      showMenu(menuOver);
    } else if (screen === SCREEN_WIN) {
      fillEndMenu(document.getElementById('win-score'), document.getElementById('win-best'), document.getElementById('win-badge'), document.getElementById('win-stats'), true);
      showMenu(menuWin);
    } else {
      showMenu(null);
      if (screen === SCREEN_PLAY && isTouch && actionBar) actionBar.style.display = 'flex';
    }
  }

  for (const menu of [menuTitle, menuOver, menuWin]) {
    if (menu) {
      menu.addEventListener('click', () => {
        if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN) startGame();
      });
    }
  }
  if (btnWarp) {
    const hold = (event) => {
      event.preventDefault();
      input.setTouchWarp(true);
      btnWarp.classList.add('held');
    };
    const release = () => {
      input.setTouchWarp(false);
      btnWarp.classList.remove('held');
    };
    btnWarp.addEventListener('pointerdown', hold);
    btnWarp.addEventListener('pointerup', release);
    btnWarp.addEventListener('pointercancel', release);
    btnWarp.addEventListener('pointerleave', release);
    btnWarp.addEventListener('contextmenu', (event) => event.preventDefault());
  }
  if (btnVault) {
    btnVault.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      input.queueInteract();
      btnVault.classList.add('held');
      window.setTimeout(() => btnVault.classList.remove('held'), 150);
    });
    btnVault.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  function endGame(won) {
    screen = won ? SCREEN_WIN : SCREEN_OVER;
    newBest = world.state.score > best;
    if (newBest) {
      best = world.state.score;
      saveBest(best);
    }
    announce(won
      ? `Odyssey complete. Final score ${world.state.score}. Best ${best}.`
      : `Game over. Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound muted.' : 'Sound on.');
    }
    if (actions & ACTION_INTERACT) pendingInteract = true;
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN)) {
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(interact) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { tx: 0, ty: 0, fire: false }, true);
      return;
    }
    if (screen === SCREEN_OVER || screen === SCREEN_WIN) {
      // Let the death explosion / victory gold keep sparkling behind the end menu.
      world.step(STEP, { tx: 0, ty: 0, fire: false }, false);
      return;
    }
    // The mouse aims in screen pixels; the touch aim is in VIEW coordinates, and the
    // world wants world coordinates either way.
    const mouse = input.mouse();
    const touch = input.touchAim();
    const state = world.state;
    const aim = input.virtualAim || (touch
      ? { x: touch.x + state.camera.x, y: touch.y + state.camera.y }
      : { x: mouse.x + state.camera.x, y: mouse.y + state.camera.y });
    const thrust = input.thrust();
    const events = world.step(STEP, {
      tx: thrust.tx, ty: thrust.ty,
      fire: input.firing(),
      aimX: aim.x, aimY: aim.y,
      warpHeld: input.warpHeld(),
      interact: Boolean(interact),
    }, false);
    if (events & EVENT_MINE) audio.mine();
    if (events & EVENT_KILL) audio.explosion();
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_FRAGMENT) audio.fragment();
    if (events & EVENT_VAULT) audio.vault();
    if (events & EVENT_WARP) audio.warp();
    if (events & EVENT_AIRDROP) audio.airdrop();
    if (events & EVENT_STORM) audio.storm();
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_OVER) endGame(false);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_OVER || screen === SCREEN_WIN) {
      const interact = pendingInteract;
      pendingInteract = false;
      while (accumulator >= STEP && screen !== SCREEN_PAUSED) {
        step(interact);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    syncMenus();
    // Panels off: the DOM menus carry the title / game-over / win screens.
    renderer.draw(world.state, screen, best, audio.muted, false);
  }

  // Leaving the tab pauses a running game rather than letting hackers shoot unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A handle for play-tests and the screenshot autopilot: read the live state, drive the
  // virtual stick, start the game and query the screen without touching the DOM.
  window.__ao = {
    state: world.state,
    world,
    input,
    screen() { return screen; },
    start() { if (screen !== SCREEN_PLAY) startGame(); },
    damage(amount) {
      world.state.shield = 0;
      world.state.hull = Math.max(0, world.state.hull - amount);
      if (world.state.hull <= 0 && !world.state.over) {
        world.state.over = true;
        endGame(false);
      }
    },
  };

  announce('Airdrop Odyssey. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
