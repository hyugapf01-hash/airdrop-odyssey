// The game's rules and state, with no drawing and no browser in it: the ship, the five
// chain-worlds, ore fields, quantum hackers, drifting quantum storms, key fragments and
// vaults, warp gates, mining, airdrops, fuel, shields and hull. step() advances one fixed
// step and returns what happened as bit flags, so the caller can react (sound, announcements)
// without the world knowing about screens or sound. The starfield and nebulae are laid out
// once from the seeded random, so the same seed always builds the same map.

import {
  FIELD, FUEL, HACKER, HULL, ORE, PLANETS, SHARD, SHIP, SHIELD, STORMS,
} from './config.js';
import { ringPoint } from './random.js';

export const EVENT_MINE = 1;
export const EVENT_PICKUP = 2;
export const EVENT_KILL = 4;
export const EVENT_HIT = 8;
export const EVENT_AIRDROP = 16;
export const EVENT_VAULT = 32;
export const EVENT_WARP = 64;
export const EVENT_STORM = 128;
export const EVENT_FRAGMENT = 256;
export const EVENT_OVER = 512;
export const EVENT_WIN = 1024;

const MAX_PARTICLES = 420;
const HACKERS_PER_PLANET = [0, 2, 1, 4, 2];
const ORES_PER_PLANET = [6, 7, 7, 8, 8];
const VAULT_BTC = 3;

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createWorld(random) {
  // The map's fixed decoration: stars in three parallax layers and soft nebula blobs.
  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = 260 - layer * 70;
    for (let index = 0; index < count; index += 1) {
      stars.push({
        x: random() * FIELD.width, y: random() * FIELD.height,
        layer, size: 0.6 + random() * (1.6 - layer * 0.4), twinkle: random() * Math.PI * 2,
      });
    }
  }
  const nebulae = [];
  const nebulaColors = ['#1b2a55', '#3a1b55', '#0f3a3a', '#55222e', '#2a1b4d'];
  for (let index = 0; index < 9; index += 1) {
    nebulae.push({
      x: random() * FIELD.width, y: random() * FIELD.height,
      r: 260 + random() * 420, color: nebulaColors[index % nebulaColors.length],
    });
  }

  const ship = { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false, invulnerable: 0, fireCd: 0 };
  const camera = { x: 0, y: 0, shake: 0 };
  const state = {
    stars, nebulae, ship, camera,
    time: 0, elapsed: 0, score: 0, btc: 0, fuel: FUEL.max, shield: SHIELD.max, hull: HULL.max,
    planetIndex: 0, mission: null, gate: { x: 0, y: 0, armed: false },
    vault: null, fragments: [], ores: [], shards: [], hackers: [], enemyBullets: [], bullets: [],
    particles: [], floaters: [], log: [], banners: [],
    storms: STORMS.map((s) => ({ ...s })),
    warp: { progress: 0, flash: 0 },
    inStorm: false, scrambleAngle: 0, scrambleTimer: 0, lastDamage: -99, fuelWarned: false,
    hackerTimer: 20, won: false, over: false,
    stats: { kills: 0, mined: 0, warps: 0, airdrops: 0 },
  };

  function addLog(text, color) {
    state.log.push({ text, color: color || '#93a0b8', t: state.time });
    if (state.log.length > 7) state.log.shift();
  }

  function banner(title, sub, dur) {
    state.banners = [{ title, sub: sub || '', t: 0, dur: dur || 2.6 }];
  }

  function spawnParticles(x, y, color, count, speed) {
    for (let index = 0; index < count; index += 1) {
      if (state.particles.length >= MAX_PARTICLES) return;
      const angle = random() * Math.PI * 2;
      const v = (0.3 + random() * 0.7) * speed;
      state.particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v,
        life: 0.4 + random() * 0.5, max: 0.9, color, size: 1.5 + random() * 2.5,
      });
    }
  }

  function floater(x, y, text, color) {
    state.floaters.push({ x, y, text, color, life: 1.1 });
  }

  function planet() {
    return PLANETS[state.planetIndex];
  }

  function spawnOres(count) {
    const p = planet();
    for (let index = 0; index < count; index += 1) {
      const at = ringPoint(random, p.x, p.y, p.r + 210, p.r + 560);
      state.ores.push({
        x: at.x, y: at.y, r: ORE.radius * (0.85 + random() * 0.4), hp: ORE.hp,
        rot: random() * Math.PI * 2, vr: (random() - 0.5) * 0.6,
        verts: Array.from({ length: 9 }, () => 0.75 + random() * 0.45),
      });
    }
  }

  function spawnHackers(count) {
    const p = planet();
    for (let index = 0; index < count; index += 1) {
      const at = ringPoint(random, p.x, p.y, p.r + 380, p.r + 700);
      state.hackers.push({
        x: at.x, y: at.y, vx: 0, vy: 0, angle: 0, hp: HACKER.hp,
        fireCd: 1 + random() * 1.5, wobble: random() * Math.PI * 2,
      });
    }
  }

  function spawnFragments(count) {
    const p = planet();
    for (let index = 0; index < count; index += 1) {
      const at = ringPoint(random, p.x, p.y, p.r + 230, p.r + 500);
      state.fragments.push({ x: at.x, y: at.y, taken: false, phase: random() * Math.PI * 2 });
    }
  }

  function placeGate() {
    const p = planet();
    state.gate.x = Math.min(FIELD.width - 80, p.x + p.r + 300);
    state.gate.y = Math.max(80, p.y - 150);
    state.gate.armed = false;
  }

  function placeVault() {
    const p = planet();
    state.vault = { x: p.x - p.r - 260, y: p.y + 120, open: false, primed: false };
  }

  function setupPlanet(index) {
    state.planetIndex = index;
    const p = PLANETS[index];
    const m = p.mission;
    state.mission = {
      label: m.label, mine: m.mine, mineGot: 0, kill: m.kill, killGot: 0,
      fragments: m.fragments, fragGot: 0, vault: Boolean(m.vault), vaultDone: false, done: false,
    };
    state.ores = [];
    state.hackers = [];
    state.fragments = [];
    state.shards = [];
    state.enemyBullets = [];
    state.vault = null;
    state.hackerTimer = 22;
    spawnOres(ORES_PER_PLANET[index]);
    spawnHackers(HACKERS_PER_PLANET[index]);
    if (m.fragments > 0) spawnFragments(m.fragments);
    if (m.vault) placeVault();
    placeGate();
    ship.x = p.x + p.r + 130;
    ship.y = p.y + 60;
    ship.vx = 0;
    ship.vy = 0;
    state.warp.progress = 0;
  }

  function missionDone() {
    const m = state.mission;
    if (m === null || m.done) return false;
    if (m.mineGot < m.mine) return false;
    if (m.killGot < m.kill) return false;
    if (m.fragGot < m.fragments) return false;
    if (m.vault && !m.vaultDone) return false;
    return true;
  }

  function grantAirdrop() {
    const p = planet();
    state.mission.done = true;
    state.score += p.airdrop;
    state.btc += 1;
    state.fuel = FUEL.max;
    state.hull = Math.min(HULL.max, state.hull + 25);
    state.stats.airdrops += 1;
    state.gate.armed = true;
    spawnParticles(ship.x, ship.y, '#f2c94c', 40, 260);
    banner('AIRDROP CLAIMED', `+${p.airdrop.toLocaleString('en-US')} PTS  ·  +1.0 BTC  ·  fuel refilled`, 3.2);
    addLog(`AIRDROP claimed: +${p.airdrop} pts, +1.0 BTC`, '#f2c94c');
    if (state.planetIndex < PLANETS.length - 1) {
      addLog(`Warp gate armed — hold Q at the gate to jump to ${PLANETS[state.planetIndex + 1].name}`, '#5ee6a8');
    }
    return EVENT_AIRDROP;
  }

  function checkMission() {
    if (missionDone()) return grantAirdrop();
    return 0;
  }

  function damageShip(amount, fromX, fromY) {
    if (ship.invulnerable > 0 || state.over || state.won) return 0;
    let left = amount;
    if (state.shield > 0) {
      const absorbed = Math.min(state.shield, left);
      state.shield -= absorbed;
      left -= absorbed;
    }
    if (left > 0) state.hull -= left;
    state.lastDamage = state.time;
    ship.invulnerable = 0.4;
    camera.shake = 9;
    const dx = ship.x - fromX;
    const dy = ship.y - fromY;
    const d = Math.hypot(dx, dy) || 1;
    ship.vx += (dx / d) * 160;
    ship.vy += (dy / d) * 160;
    spawnParticles(ship.x, ship.y, '#ff5a5a', 10, 200);
    if (state.hull <= 0) {
      state.hull = 0;
      state.over = true;
      spawnParticles(ship.x, ship.y, '#ff8a5c', 60, 380);
      spawnParticles(ship.x, ship.y, '#eef1f5', 30, 220);
      addLog('SHIP DESTROYED — hull breached', '#ff5a5a');
      return EVENT_HIT | EVENT_OVER;
    }
    return EVENT_HIT;
  }

  function breakOre(ore) {
    ore.hp = 0;
    spawnParticles(ore.x, ore.y, '#8a7a5a', 14, 180);
    spawnParticles(ore.x, ore.y, '#f2a900', 10, 240);
    for (let index = 0; index < ORE.shards; index += 1) {
      const angle = random() * Math.PI * 2;
      state.shards.push({
        x: ore.x, y: ore.y, vx: Math.cos(angle) * 90, vy: Math.sin(angle) * 90,
        kind: 'btc', value: SHARD.value, life: 25,
      });
    }
    if (random() < 0.3) {
      const angle = random() * Math.PI * 2;
      state.shards.push({
        x: ore.x, y: ore.y, vx: Math.cos(angle) * 70, vy: Math.sin(angle) * 70,
        kind: 'fuel', value: FUEL.cellValue, life: 25,
      });
    }
  }

  function collectShard(shard) {
    if (shard.kind === 'btc') {
      state.btc += shard.value;
      state.stats.mined += shard.value;
      state.score += 25;
      if (state.mission !== null) state.mission.mineGot += shard.value;
      floater(ship.x, ship.y - 28, `+${shard.value.toFixed(1)} BTC`, '#f2c94c');
      addLog(`Mined +${shard.value.toFixed(1)} BTC`, '#f2c94c');
      return EVENT_MINE;
    }
    state.fuel = Math.min(FUEL.max, state.fuel + shard.value);
    floater(ship.x, ship.y - 28, `+${shard.value} FUEL`, '#7ee787');
    addLog(`Fuel cell collected (+${shard.value})`, '#7ee787');
    return EVENT_PICKUP;
  }

  function killHacker(hacker, index) {
    state.hackers.splice(index, 1);
    state.stats.kills += 1;
    state.score += 50;
    if (state.mission !== null) state.mission.killGot += 1;
    spawnParticles(hacker.x, hacker.y, '#ff5a5a', 26, 300);
    spawnParticles(hacker.x, hacker.y, '#c07bff', 14, 180);
    camera.shake = Math.max(camera.shake, 4);
    floater(hacker.x, hacker.y, '+50 PTS', '#ff8a9a');
    addLog('Quantum hacker destroyed (+50 pts)', '#ff8a9a');
    state.shards.push({
      x: hacker.x, y: hacker.y, vx: (random() - 0.5) * 80, vy: (random() - 0.5) * 80,
      kind: 'btc', value: SHARD.value, life: 25,
    });
    if (random() < 0.35) {
      state.shards.push({
        x: hacker.x, y: hacker.y, vx: (random() - 0.5) * 80, vy: (random() - 0.5) * 80,
        kind: 'fuel', value: FUEL.cellValue, life: 25,
      });
    }
    return EVENT_KILL;
  }

  function unlockVault() {
    const v = state.vault;
    if (v === null || !v.primed || v.open) return 0;
    v.open = true;
    state.btc += VAULT_BTC;
    state.score += 300;
    if (state.mission !== null) state.mission.vaultDone = true;
    spawnParticles(v.x, v.y, '#f2c94c', 50, 320);
    banner('VAULT UNLOCKED', `+${VAULT_BTC}.0 BTC secured  ·  +300 PTS`, 3);
    addLog(`Quantum vault unlocked: +${VAULT_BTC}.0 BTC`, '#f2c94c');
    let events = EVENT_VAULT;
    if (state.planetIndex === PLANETS.length - 1) {
      state.won = true;
      const bonus = 2000 + Math.round(state.fuel) * 5;
      state.score += bonus;
      banner('ODYSSEY COMPLETE', `Grand Vault secured  ·  final bonus +${bonus.toLocaleString('en-US')} PTS`, 4);
      addLog(`ODYSSEY COMPLETE — final score ${state.score.toLocaleString('en-US')}`, '#5ee6a8');
      events |= EVENT_WIN | checkMission();
    } else {
      events |= checkMission();
    }
    return events;
  }

  function warpToNext() {
    if (state.planetIndex >= PLANETS.length - 1) return 0;
    state.stats.warps += 1;
    state.fuel = Math.max(0, state.fuel - FUEL.warpCost);
    state.warp.flash = 1;
    const from = planet().name;
    setupPlanet(state.planetIndex + 1);
    const p = planet();
    banner(`WARP COMPLETE — ${p.name}`, `${p.chain}  ·  ${p.mission.label}`, 3);
    addLog(`Warped from ${from} to ${p.name}`, '#4fc3f7');
    addLog(`Mission: ${p.mission.label}`, '#93a0b8');
    return EVENT_WARP;
  }

  function reset() {
    ship.x = PLANETS[0].x + PLANETS[0].r + 130;
    ship.y = PLANETS[0].y + 60;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.invulnerable = 0;
    ship.fireCd = 0;
    state.time = 0;
    state.elapsed = 0;
    state.score = 0;
    state.btc = 0;
    state.fuel = FUEL.max;
    state.shield = SHIELD.max;
    state.hull = HULL.max;
    state.planetIndex = 0;
    state.mission = null;
    state.ores = [];
    state.shards = [];
    state.hackers = [];
    state.enemyBullets = [];
    state.bullets = [];
    state.particles = [];
    state.floaters = [];
    state.log = [];
    state.banners = [];
    state.fragments = [];
    state.vault = null;
    state.storms = STORMS.map((s) => ({ ...s }));
    state.warp = { progress: 0, flash: 0 };
    state.inStorm = false;
    state.scrambleAngle = 0;
    state.scrambleTimer = 0;
    state.lastDamage = -99;
    state.fuelWarned = false;
    state.hackerTimer = 22;
    state.won = false;
    state.over = false;
    state.stats = { kills: 0, mined: 0, warps: 0, airdrops: 0 };
    camera.x = 0;
    camera.y = 0;
    camera.shake = 0;
  }

  function begin() {
    reset();
    setupPlanet(0);
    addLog('Launched from GENESIS — mine 3.0 BTC', '#eef1f5');
    addLog('WASD / arrows to thrust · mouse to aim · click to shoot', '#93a0b8');
  }

  /** One fixed step. `input` is {tx, ty, fire, aimX, aimY, warpHeld, interact}. */
  function step(dt, input, harmless) {
    let events = 0;
    state.time += dt;

    // Storms always drift, even on the title screen.
    for (const storm of state.storms) {
      storm.x += storm.vx * dt;
      storm.y += storm.vy * dt;
      if (storm.x < -400) storm.x = FIELD.width + 400;
      if (storm.x > FIELD.width + 400) storm.x = -400;
      if (storm.y < -300) storm.y = FIELD.height + 300;
      if (storm.y > FIELD.height + 300) storm.y = -300;
    }

    if (harmless) {
      // Title backdrop: the ship cruises a slow orbit around Genesis.
      const p = PLANETS[0];
      const a = state.time * 0.12;
      ship.x = p.x + Math.cos(a) * (p.r + 260);
      ship.y = p.y + Math.sin(a) * (p.r + 260);
      ship.angle = a + Math.PI / 2;
      ship.thrusting = true;
      updateCamera(dt);
      updateParticles(dt);
      return 0;
    }

    if (state.over || state.won) {
      updateCamera(dt);
      updateParticles(dt);
      return 0;
    }

    state.elapsed += dt;
    const p = planet();

    // --- storm check: inside an ellipse? ---
    let insideStorm = false;
    for (const storm of state.storms) {
      const nx = (ship.x - storm.x) / storm.rx;
      const ny = (ship.y - storm.y) / storm.ry;
      if (nx * nx + ny * ny < 1) { insideStorm = true; break; }
    }
    if (insideStorm && !state.inStorm) {
      addLog('QUANTUM STORM — shields draining, controls scrambling', '#c07bff');
      events |= EVENT_STORM;
    }
    state.inStorm = insideStorm;
    if (insideStorm) {
      state.shield = Math.max(0, state.shield - SHIELD.stormDrain * dt);
      state.lastDamage = state.time;
      state.scrambleTimer -= dt;
      if (state.scrambleTimer <= 0) {
        state.scrambleAngle = (random() - 0.5) * 2.4;
        state.scrambleTimer = 0.4;
      }
      if (random() < dt * 6) {
        spawnParticles(ship.x + (random() - 0.5) * 60, ship.y + (random() - 0.5) * 60, '#a55cff', 1, 40);
      }
    } else {
      state.scrambleAngle = 0;
    }

    // --- thrust, with the storm's scramble rotating the input ---
    let tx = input.tx || 0;
    let ty = input.ty || 0;
    const mag = Math.hypot(tx, ty);
    if (mag > 1) { tx /= mag; ty /= mag; }
    if (state.inStorm && mag > 0) {
      const c = Math.cos(state.scrambleAngle);
      const s = Math.sin(state.scrambleAngle);
      const rx = tx * c - ty * s;
      const ry = tx * s + ty * c;
      tx = rx; ty = ry;
    }
    const canThrust = state.fuel > 0 && mag > 0;
    ship.thrusting = canThrust;
    if (canThrust) {
      ship.vx += tx * SHIP.accel * dt;
      ship.vy += ty * SHIP.accel * dt;
      state.fuel = Math.max(0, state.fuel - FUEL.thrustDrain * dt);
      if (random() < dt * 30) {
        const bx = ship.x - Math.cos(ship.angle) * 18;
        const by = ship.y - Math.sin(ship.angle) * 18;
        spawnParticles(bx, by, '#ffb35c', 1, 60);
      }
    }
    if (state.fuel <= 0 && !state.fuelWarned) {
      state.fuelWarned = true;
      addLog('FUEL EMPTY — drift to a planet or grab a green cell', '#ff8a5c');
    }
    if (state.fuel > 5) state.fuelWarned = false;

    // Drag and speed cap.
    const drag = Math.exp(-SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    ship.x = Math.max(20, Math.min(FIELD.width - 20, ship.x));
    ship.y = Math.max(20, Math.min(FIELD.height - 20, ship.y));

    // Aim follows the mouse (world coordinates).
    if (input.aimX !== undefined) {
      ship.angle = Math.atan2(input.aimY - ship.y, input.aimX - ship.x);
    }
    if (ship.invulnerable > 0) ship.invulnerable -= dt;

    // Planet refuel + soft bounce off the planet's surface.
    const pd = Math.hypot(ship.x - p.x, ship.y - p.y);
    if (pd < p.r + 150) state.fuel = Math.min(FUEL.max, state.fuel + FUEL.planetRegen * dt);
    if (pd < p.r + SHIP.radius) {
      const nx = (ship.x - p.x) / (pd || 1);
      const ny = (ship.y - p.y) / (pd || 1);
      ship.x = p.x + nx * (p.r + SHIP.radius);
      ship.y = p.y + ny * (p.r + SHIP.radius);
      const dot = ship.vx * nx + ship.vy * ny;
      if (dot < 0) {
        ship.vx -= dot * nx * 1.6;
        ship.vy -= dot * ny * 1.6;
      }
    }

    // Shield regen after a quiet spell.
    if (state.time - state.lastDamage > SHIELD.regenDelay && state.shield < SHIELD.max) {
      state.shield = Math.min(SHIELD.max, state.shield + SHIELD.regen * dt);
    }

    // --- shooting ---
    ship.fireCd -= dt;
    if (input.fire && ship.fireCd <= 0) {
      ship.fireCd = SHIP.fireInterval;
      const nx = Math.cos(ship.angle);
      const ny = Math.sin(ship.angle);
      state.bullets.push({
        x: ship.x + nx * 22, y: ship.y + ny * 22,
        vx: nx * SHIP.bulletSpeed + ship.vx * 0.4, vy: ny * SHIP.bulletSpeed + ship.vy * 0.4,
        life: SHIP.bulletLife,
      });
      spawnParticles(ship.x + nx * 26, ship.y + ny * 26, '#ffe08a', 2, 90);
      events |= 0; // sound is keyed off the fire flag by the caller via input.fire
    }

    // --- player bullets ---
    for (let i = state.bullets.length - 1; i >= 0; i -= 1) {
      const b = state.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      let dead = b.life <= 0 || b.x < 0 || b.x > FIELD.width || b.y < 0 || b.y > FIELD.height;
      if (!dead) {
        for (const ore of state.ores) {
          if (ore.hp > 0 && dist2(b.x, b.y, ore.x, ore.y) < (ore.r + 5) * (ore.r + 5)) {
            ore.hp -= 1;
            dead = true;
            spawnParticles(b.x, b.y, '#f2c94c', 4, 140);
            if (ore.hp <= 0) breakOre(ore);
            break;
          }
        }
      }
      if (!dead) {
        for (let h = state.hackers.length - 1; h >= 0; h -= 1) {
          const hk = state.hackers[h];
          if (dist2(b.x, b.y, hk.x, hk.y) < (HACKER.radius + 6) * (HACKER.radius + 6)) {
            hk.hp -= 1;
            dead = true;
            spawnParticles(b.x, b.y, '#ff8a9a', 5, 160);
            if (hk.hp <= 0) events |= killHacker(hk, h);
            break;
          }
        }
      }
      if (dead) state.bullets.splice(i, 1);
    }
    state.ores = state.ores.filter((ore) => ore.hp > 0);

    // --- hackers: chase, keep range, shoot ---
    for (const hk of state.hackers) {
      const dx = ship.x - hk.x;
      const dy = ship.y - hk.y;
      const d = Math.hypot(dx, dy) || 1;
      hk.wobble += dt * 2;
      if (d < HACKER.chaseRadius) {
        const want = d > 300 ? 1 : -0.6;
        hk.vx += (dx / d) * HACKER.accel * want * dt + Math.cos(hk.wobble) * 40 * dt;
        hk.vy += (dy / d) * HACKER.accel * want * dt + Math.sin(hk.wobble) * 40 * dt;
      }
      const hs = Math.hypot(hk.vx, hk.vy);
      if (hs > HACKER.maxSpeed) {
        hk.vx = (hk.vx / hs) * HACKER.maxSpeed;
        hk.vy = (hk.vy / hs) * HACKER.maxSpeed;
      }
      hk.x += hk.vx * dt;
      hk.y += hk.vy * dt;
      hk.angle = Math.atan2(dy, dx);
      hk.fireCd -= dt;
      if (d < HACKER.fireRadius && hk.fireCd <= 0) {
        hk.fireCd = HACKER.fireInterval * (0.85 + random() * 0.4);
        const spread = (random() - 0.5) * 0.22;
        const a = Math.atan2(dy, dx) + spread;
        state.enemyBullets.push({
          x: hk.x + Math.cos(a) * 20, y: hk.y + Math.sin(a) * 20,
          vx: Math.cos(a) * HACKER.bulletSpeed, vy: Math.sin(a) * HACKER.bulletSpeed, life: 2.2,
        });
        events |= 0;
      }
    }

    // Hacker trickle: keep the pressure up while the mission runs.
    state.hackerTimer -= dt;
    if (state.hackerTimer <= 0) {
      state.hackerTimer = 24;
      const desired = HACKERS_PER_PLANET[state.planetIndex];
      if (state.hackers.length < desired + 1 && state.planetIndex > 0) spawnHackers(1);
      else if (state.planetIndex === 0 && state.elapsed > 45 && state.hackers.length < 1) spawnHackers(1);
    }

    // --- enemy bullets vs the ship ---
    for (let i = state.enemyBullets.length - 1; i >= 0; i -= 1) {
      const b = state.enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      let dead = b.life <= 0;
      if (!dead && dist2(b.x, b.y, ship.x, ship.y) < (SHIP.radius + 5) * (SHIP.radius + 5)) {
        dead = true;
        events |= damageShip(HACKER.damage, b.x - b.vx * 0.01, b.y - b.vy * 0.01);
      }
      if (dead) state.enemyBullets.splice(i, 1);
    }

    // --- ore drift / spin, shards magnet + collect, fragments collect ---
    for (const ore of state.ores) ore.rot += ore.vr * dt;
    for (let i = state.shards.length - 1; i >= 0; i -= 1) {
      const s = state.shards[i];
      s.life -= dt;
      const d = Math.hypot(ship.x - s.x, ship.y - s.y);
      if (d < SHARD.magnetRadius) {
        const pull = 900 * (1 - d / SHARD.magnetRadius) + 200;
        s.vx += ((ship.x - s.x) / (d || 1)) * pull * dt;
        s.vy += ((ship.y - s.y) / (d || 1)) * pull * dt;
      }
      s.vx *= Math.exp(-1.2 * dt);
      s.vy *= Math.exp(-1.2 * dt);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (d < SHARD.collectRadius) {
        events |= collectShard(s);
        state.shards.splice(i, 1);
        continue;
      }
      if (s.life <= 0) state.shards.splice(i, 1);
    }
    for (const frag of state.fragments) {
      if (frag.taken) continue;
      if (dist2(ship.x, ship.y, frag.x, frag.y) < 38 * 38) {
        frag.taken = true;
        state.mission.fragGot += 1;
        state.score += 100;
        spawnParticles(frag.x, frag.y, '#5ee6a8', 18, 220);
        floater(ship.x, ship.y - 28, 'KEY FRAGMENT', '#5ee6a8');
        addLog(`Key fragment ${state.mission.fragGot}/${state.mission.fragments} recovered`, '#5ee6a8');
        events |= EVENT_FRAGMENT;
        if (state.mission.fragGot >= state.mission.fragments && state.vault !== null) {
          state.vault.primed = true;
          addLog('VAULT PRIMED — fly to the vault and press E', '#f2c94c');
          banner('VAULT PRIMED', 'Fly to the golden vault and press E to unlock it', 2.8);
        }
      }
    }

    // --- vault interaction ---
    if (state.vault !== null && state.vault.primed && !state.vault.open) {
      const v = state.vault;
      if (dist2(ship.x, ship.y, v.x, v.y) < 150 * 150 && input.interact) {
        events |= unlockVault();
      }
    }

    // --- warp gate: hold Q inside the ring ---
    if (state.planetIndex < PLANETS.length - 1) {
      const g = state.gate;
      const gd = Math.hypot(ship.x - g.x, ship.y - g.y);
      if (gd < 120 && g.armed && input.warpHeld) {
        state.warp.progress += dt / 1.2;
        if (random() < dt * 20) spawnParticles(ship.x, ship.y, '#4fc3f7', 2, 120);
        if (state.warp.progress >= 1) {
          state.warp.progress = 0;
          events |= warpToNext();
        }
      } else if (gd < 120 && !g.armed && input.warpHeld && state.mission !== null && !state.mission.done) {
        if (Math.floor(state.time * 2) !== Math.floor((state.time - dt) * 2)) {
          addLog('Warp gate locked — finish the mission first', '#ff8a5c');
        }
        state.warp.progress = 0;
      } else {
        state.warp.progress = Math.max(0, state.warp.progress - dt * 2);
      }
    }

    // Mission may have completed from mining/kills/fragments alone.
    events |= checkMission();

    // --- respawn ore so the field never runs dry while a mine mission is open ---
    if (state.mission !== null && !state.mission.done && state.mission.mineGot < state.mission.mine) {
      const needed = Math.ceil((state.mission.mine - state.mission.mineGot) / (ORE.shards * SHARD.value));
      if (state.ores.length < needed) spawnOres(needed - state.ores.length + 1);
    }

    if (state.warp.flash > 0) state.warp.flash = Math.max(0, state.warp.flash - dt * 1.5);
    for (const b of state.banners) b.t += dt;
    state.banners = state.banners.filter((b) => b.t < b.dur);
    updateCamera(dt);
    updateParticles(dt);
    for (let i = state.floaters.length - 1; i >= 0; i -= 1) {
      const f = state.floaters[i];
      f.life -= dt;
      f.y -= 34 * dt;
      if (f.life <= 0) state.floaters.splice(i, 1);
    }
    if (camera.shake > 0) camera.shake = Math.max(0, camera.shake - dt * 30);
    return events;
  }

  function updateCamera(dt) {
    const tx = Math.max(0, Math.min(FIELD.width - 1280, ship.x - 640));
    const ty = Math.max(0, Math.min(FIELD.height - 720, ship.y - 360));
    const k = 1 - Math.exp(-6 * dt);
    camera.x += (tx - camera.x) * k;
    camera.y += (ty - camera.y) * k;
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const pt = state.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.exp(-2 * dt);
      pt.vy *= Math.exp(-2 * dt);
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  /** Stage a finished run for the end screenshot: last planet, vault open, odyssey won. */
  function forceWin() {
    reset();
    setupPlanet(PLANETS.length - 1);
    state.btc = 24.5;
    state.score = 8450;
    state.stats = { kills: 11, mined: 24.5, warps: 4, airdrops: 4 };
    state.fragments.forEach((f) => { f.taken = true; });
    if (state.mission !== null) {
      state.mission.fragGot = state.mission.fragments;
      state.mission.vaultDone = true;
      state.mission.done = true;
    }
    if (state.vault !== null) { state.vault.open = true; state.vault.primed = true; }
    state.won = true;
    state.score += 5000 + 2000 + Math.round(state.fuel) * 5;
    ship.x = PLANETS[4].x + 60;
    ship.y = PLANETS[4].y + 320;
    addLog('Key fragment 3/3 recovered', '#5ee6a8');
    addLog('Quantum vault unlocked: +3.0 BTC', '#f2c94c');
    addLog('AIRDROP claimed: +5000 pts, +1.0 BTC', '#f2c94c');
    addLog('ODYSSEY COMPLETE — final score 15,950', '#5ee6a8');
    banner('ODYSSEY COMPLETE', 'Grand Vault secured  ·  all five chain-worlds explored', 4);
    spawnParticles(ship.x, ship.y, '#f2c94c', 40, 260);
    updateCamera(1);
  }

  reset();
  return { state, reset, begin, step, setupPlanet, unlockVault, forceWin, addLog, banner };
}
