// The screenshot scenes behind ?shot=start|play|vault|end. Each one plays the real rules
// forward from a fresh world, steered by a simple autopilot (thrust toward the nearest
// ore, aim and fire at it, drift into shards to collect them), so every frame is what a
// short game really looks like — and the same seed always gives the same frame.

import { STEP } from './config.js';
import { EVENT_OVER, EVENT_WIN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 24;
const VAULT_SECONDS = 30;
const END_LIMIT_SECONDS = 240;

/** Thrust toward the target, braking as it gets close, and aim the nose at it. */
function autopilot(state, target) {
  const ship = state.ship;
  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const d = Math.hypot(dx, dy) || 1;
  const want = d > 260 ? 1 : d / 260;
  return {
    tx: (dx / d) * want,
    ty: (dy / d) * want,
    fire: d < 460,
    aimX: target.x,
    aimY: target.y,
    warpHeld: false,
    interact: false,
  };
}

/** The nearest thing worth flying to: a loose shard close by first, then the nearest ore. */
function nearestTarget(state) {
  const ship = state.ship;
  let shard = null;
  let shardD = Infinity;
  for (const s of state.shards) {
    const d = Math.hypot(s.x - ship.x, s.y - ship.y);
    if (d < shardD) { shardD = d; shard = s; }
  }
  if (shard !== null && shardD < 340) return shard;
  let best = null;
  let bestD = Infinity;
  for (const ore of state.ores) {
    const d = Math.hypot(ore.x - ship.x, ore.y - ship.y);
    if (d < bestD) { bestD = d; best = ore; }
  }
  return best || shard;
}

/**
 * Set `world` to the named scene (start, play, vault or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  if (name !== 'play' && name !== 'vault' && name !== 'end') {
    world.reset();
    world.setupPlanet(0);
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { tx: 0, ty: 0, fire: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }

  if (name === 'vault') {
    // Halving Hollow: two of three key fragments recovered, the vault primed, the ship
    // closing in on it with a quantum storm brushing the edge of the frame.
    world.reset();
    world.setupPlanet(2);
    const state = world.state;
    state.btc = 8.5;
    state.score = 2140;
    state.mission.mineGot = 4;
    state.fragments[0].taken = true;
    state.fragments[1].taken = true;
    state.mission.fragGot = 2;
    state.vault.primed = true;
    state.ship.x = state.vault.x - 420;
    state.ship.y = state.vault.y + 260;
    state.storms[0].x = state.vault.x + 560;
    state.storms[0].y = state.vault.y - 260;
    world.addLog('Mined +0.5 BTC', '#f2c94c');
    world.addLog('Key fragment 2/3 recovered', '#5ee6a8');
    world.addLog('VAULT PRIMED — fly to the vault and press E', '#f2c94c');
    for (let index = 0; index < VAULT_SECONDS / STEP; index += 1) {
      // First the last key fragment, then close in on the vault itself.
      const target = state.mission.fragGot < state.mission.fragments ? state.fragments[2] : state.vault;
      const events = world.step(STEP, autopilot(state, target), false);
      if (events & EVENT_WIN || events & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, best: state.score };
  }

  if (name === 'end') {
    // The Grand Vault on Moon Citadel, cracked open: the winning frame.
    world.forceWin();
    for (let index = 0; index < 2 / STEP; index += 1) {
      world.step(STEP, { tx: 0, ty: 0, fire: false }, false);
    }
    return { screen: SCREEN_WIN, best: world.state.score };
  }

  // play: a real mid-game on Genesis — the autopilot mines ore for ~24 seconds.
  // One hacker is dropped in for the frame, so the shot shows the enemy too.
  world.reset();
  world.begin();
  const state = world.state;
  state.hackers.push({
    x: state.ship.x + 420, y: state.ship.y - 260, vx: 0, vy: 0, angle: 0, hp: 3,
    fireCd: 1.5, wobble: 0,
  });
  for (let index = 0; index < PLAY_SECONDS / STEP; index += 1) {
    // Mine until the mission is done, then fly for the warp gate so the final frame
    // shows the ship, the planet and the armed gate together.
    const target = state.mission.done ? state.gate : nearestTarget(state);
    if (target === null) break;
    const events = world.step(STEP, autopilot(state, target), false);
    if (events & EVENT_OVER) break;
  }
  if (state.mission.done) {
    // Re-raise the airdrop banner so the frame catches it at full strength.
    world.banner('AIRDROP CLAIMED', '+250 PTS  ·  +1.0 BTC  ·  fuel refilled', 3.2);
  }
  return { screen: state.over ? SCREEN_OVER : SCREEN_PLAY, best: state.score };
}
