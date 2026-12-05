// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between five screens: title, play, paused, game over and win.
//
// ?seed=N fixes the world layout. ?shot=start|play|vault|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.

import { BEST_KEY, PLANETS, SETTINGS_KEY, STEP } from './config.js';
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

// Settings live in localStorage next to the best score (same try/catch pattern as
// readBest/saveBest). The game has sound effects only — no music track — so there is
// a single "Sound" switch, never a fake music toggle.
function readSettings() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { sound: true };
    return { sound: JSON.parse(raw).sound !== false };
  } catch {
    return { sound: true };
  }
}

function saveSettings(value) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(value));
  } catch {
    // Storage can be off (private windows): the setting then lasts this visit only.
  }
}

const settings = readSettings();
audio.setMuted(!settings.sound);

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
    overlay = null;
    world.begin();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Playing. Mine BTC, watch your fuel, and claim the airdrops.');
  }

  // DOM menus (title / pause / settings / how to play / game over / win) and the
  // touch action bar. The canvas keeps drawing the world behind them.
  const isTouch = typeof window !== 'undefined'
    && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
  if (isTouch) document.body.classList.add('touch');
  const menuTitle = document.getElementById('menu-title');
  const menuPause = document.getElementById('menu-pause');
  const menuSettings = document.getElementById('menu-settings');
  const menuHowto = document.getElementById('menu-howto');
  const menuOver = document.getElementById('menu-over');
  const menuWin = document.getElementById('menu-win');
  const actionBar = document.getElementById('action-bar');
  const btnPause = document.getElementById('btn-pause');
  const btnWarp = document.getElementById('btn-warp');
  const btnVault = document.getElementById('btn-vault');
  const toggleSound = document.getElementById('toggle-sound');
  const settingsBest = document.getElementById('settings-best');
  const btnResetBest = document.getElementById('btn-reset-best');
  let newBest = false;
  let shownMenu = null;
  // Which DOM menu is on top. `screen` still owns the simulation (title / play /
  // paused / over / win); `overlay` only tracks the settings / how-to submenus that
  // sit above the title or pause screen, so BACK knows where to return.
  let overlay = 'title';
  let settingsReturn = 'title';

  function fmt(n) { return n.toLocaleString('en-US'); }

  function fillPauseMenu() {
    const el = document.getElementById('pause-stats');
    if (!el) return;
    const st = world.state;
    const p = PLANETS[st.planetIndex];
    el.innerHTML = `SCORE <b>${fmt(st.score)}</b> · <b>${st.btc.toFixed(1)} BTC</b> · ${p.name} (${st.planetIndex + 1}/5 worlds)`;
  }

  function syncSettingsUI() {
    if (toggleSound) {
      toggleSound.classList.toggle('on', settings.sound);
      toggleSound.setAttribute('aria-checked', String(settings.sound));
    }
    if (settingsBest) settingsBest.textContent = fmt(best);
  }

  function syncMenus() {
    // The visible menu follows the screen, unless a submenu is open on top of it.
    let want = null;
    if (screen === SCREEN_TITLE) want = (overlay === 'settings' || overlay === 'howto') ? overlay : 'title';
    else if (screen === SCREEN_PAUSED) want = overlay === 'settings' ? 'settings' : 'pause';
    else if (screen === SCREEN_OVER) want = 'over';
    else if (screen === SCREEN_WIN) want = 'win';
    if (want !== shownMenu) {
      shownMenu = want;
      const map = { title: menuTitle, pause: menuPause, settings: menuSettings, howto: menuHowto, over: menuOver, win: menuWin };
      for (const [name, m] of Object.entries(map)) {
        if (m) m.classList.toggle('on', name === want);
      }
      if (want === 'title') {
        const tb = document.getElementById('title-best');
        if (tb) tb.innerHTML = best > 0 ? `BEST <b>${fmt(best)}</b>` : 'NO RUNS YET — BE THE FIRST';
      } else if (want === 'pause') {
        fillPauseMenu();
      } else if (want === 'settings') {
        syncSettingsUI();
      } else if (want === 'over') {
        fillEndMenu(document.getElementById('over-score'), document.getElementById('over-best'), document.getElementById('over-badge'), document.getElementById('over-stats'), false);
      } else if (want === 'win') {
        fillEndMenu(document.getElementById('win-score'), document.getElementById('win-best'), document.getElementById('win-badge'), document.getElementById('win-stats'), true);
      }
    }
    // HUD buttons only while actually playing; menus never cover them mid-run.
    if (btnPause) btnPause.style.display = screen === SCREEN_PLAY ? 'flex' : 'none';
    if (actionBar) actionBar.style.display = (screen === SCREEN_PLAY && isTouch) ? 'flex' : 'none';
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

  // Pause / resume / restart / quit. Resume returns the run exactly as it was:
  // the world is never stepped while paused, and the frame accumulator is zeroed
  // on the paused frames, so no time jumps on resume.
  function pauseGame() {
    if (screen !== SCREEN_PLAY) return;
    screen = SCREEN_PAUSED;
    overlay = 'pause';
    input.setTouchWarp(false);
    announce('Paused.');
  }

  function resumeGame() {
    if (screen !== SCREEN_PAUSED) return;
    screen = SCREEN_PLAY;
    overlay = null;
    announce('Playing.');
  }

  function quitToMenu() {
    world.begin();
    newBest = false;
    screen = SCREEN_TITLE;
    overlay = 'title';
    announce('Airdrop Odyssey. Press Space or click to launch.');
  }

  // A tap anywhere on a title / game-over / win menu starts a run — except on a
  // button, which does its own job (settings, how to play, play again).
  for (const menu of [menuTitle, menuOver, menuWin]) {
    if (menu) {
      menu.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN) startGame();
      });
    }
  }
  const playButtons = document.querySelectorAll('#menu-title .btn-play, #menu-over .btn-play, #menu-win .btn-play');
  for (const button of playButtons) button.addEventListener('click', () => startGame());

  function openSettings(from) {
    settingsReturn = from;
    overlay = 'settings';
    syncSettingsUI();
  }

  const btnHowto = document.getElementById('btn-howto');
  if (btnHowto) btnHowto.addEventListener('click', () => { overlay = 'howto'; });
  const btnTitleSettings = document.getElementById('btn-title-settings');
  if (btnTitleSettings) btnTitleSettings.addEventListener('click', () => openSettings('title'));
  const btnResume = document.getElementById('btn-resume');
  if (btnResume) btnResume.addEventListener('click', () => resumeGame());
  const btnRestart = document.getElementById('btn-restart');
  if (btnRestart) btnRestart.addEventListener('click', () => { overlay = null; startGame(); });
  const btnPauseSettings = document.getElementById('btn-pause-settings');
  if (btnPauseSettings) btnPauseSettings.addEventListener('click', () => openSettings('pause'));
  const btnQuit = document.getElementById('btn-quit');
  if (btnQuit) btnQuit.addEventListener('click', () => quitToMenu());
  const btnSettingsBack = document.getElementById('btn-settings-back');
  if (btnSettingsBack) btnSettingsBack.addEventListener('click', () => { overlay = settingsReturn; });
  const btnHowtoBack = document.getElementById('btn-howto-back');
  if (btnHowtoBack) btnHowtoBack.addEventListener('click', () => { overlay = 'title'; });
  if (btnPause) btnPause.addEventListener('click', () => pauseGame());

  if (toggleSound) {
    toggleSound.addEventListener('click', () => {
      settings.sound = !settings.sound;
      audio.setMuted(!settings.sound);
      saveSettings(settings);
      syncSettingsUI();
      announce(settings.sound ? 'Sound on.' : 'Sound muted.');
    });
  }

  // Resetting the best score asks first: first tap arms the button for 3 seconds,
  // a second tap inside that window actually wipes it. No undo, so no silent wipe.
  let resetArmed = false;
  let resetTimer = null;
  if (btnResetBest) {
    btnResetBest.addEventListener('click', () => {
      if (!resetArmed) {
        resetArmed = true;
        btnResetBest.textContent = 'SURE? TAP AGAIN';
        btnResetBest.classList.add('armed');
        resetTimer = window.setTimeout(() => {
          resetArmed = false;
          btnResetBest.textContent = 'RESET';
          btnResetBest.classList.remove('armed');
        }, 3000);
        return;
      }
      window.clearTimeout(resetTimer);
      resetArmed = false;
      best = 0;
      saveBest(0);
      btnResetBest.textContent = 'BEST SCORE RESET';
      btnResetBest.classList.remove('armed');
      syncSettingsUI();
      window.setTimeout(() => { btnResetBest.textContent = 'RESET'; }, 2000);
    });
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
      settings.sound = !muted;
      saveSettings(settings);
      syncSettingsUI();
      announce(muted ? 'Sound muted.' : 'Sound on.');
    }
    if (actions & ACTION_INTERACT) pendingInteract = true;
    // Esc / P first closes whatever submenu is open (back to its parent menu),
    // and only then pauses or resumes the run itself.
    if (actions & ACTION_PAUSE) {
      if (overlay === 'settings') overlay = settingsReturn;
      else if (overlay === 'howto') overlay = 'title';
      else if (screen === SCREEN_PLAY) pauseGame();
      else if (screen === SCREEN_PAUSED) resumeGame();
    }
    // Space / Enter / tap starts or resumes — never from inside a submenu, where
    // the same key belongs to the menu (e.g. flipping the sound switch).
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE && overlay === 'title') startGame();
      else if ((screen === SCREEN_OVER || screen === SCREEN_WIN)
        && (overlay === 'over' || overlay === 'win')) startGame();
      else if (screen === SCREEN_PAUSED && overlay === 'pause') resumeGame();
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
      pauseGame();
    }
  });

  // A handle for play-tests and the screenshot autopilot: read the live state, drive the
  // virtual stick, start the game and query the screen without touching the DOM.
  window.__ao = {
    state: world.state,
    world,
    input,
    screen() { return screen; },
    overlay() { return overlay; },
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
