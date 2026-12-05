// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// logical view is a camera window over the 5200x3600 star map, scaled to fit the browser
// window. Everything is drawn in canvas code — stars, nebulae, planets, the ship, the HUD,
// the discovery log and the minimap — no image files, no network.

import { FIELD, FONT, PALETTE, PLANETS, VIEW } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

const TAU = Math.PI * 2;

/** True on phones/tablets: hints then describe touch controls instead of mouse+keys. */
const IS_TOUCH = typeof window !== 'undefined'
  && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  const fonts = new Map();
  function font(size, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, weight) {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function circle(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, TAU);
    context.fill();
  }

  function bar(x, y, w, h, frac, color, bg) {
    context.fillStyle = bg || 'rgba(255,255,255,0.12)';
    context.fillRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
  }

  function drawStars(state, cam) {
    for (const star of state.stars) {
      const factor = 0.3 + star.layer * 0.25;
      const sx = (((star.x % VIEW.width) - cam.x * factor) % VIEW.width + VIEW.width) % VIEW.width;
      const sy = (((star.y % VIEW.height) - cam.y * factor) % VIEW.height + VIEW.height) % VIEW.height;
      const tw = 0.55 + 0.45 * Math.sin(state.time * 1.5 + star.twinkle);
      context.globalAlpha = tw * (1 - star.layer * 0.25);
      circle(sx, sy, star.size, '#dfe8ff');
    }
    context.globalAlpha = 1;
  }

  function drawNebulae(state, cam) {
    for (const n of state.nebulae) {
      const x = n.x - cam.x;
      const y = n.y - cam.y;
      if (x < -n.r || x > VIEW.width + n.r || y < -n.r || y > VIEW.height + n.r) continue;
      const grad = context.createRadialGradient(x, y, 0, x, y, n.r);
      grad.addColorStop(0, n.color);
      grad.addColorStop(1, 'rgba(5,6,15,0)');
      context.fillStyle = grad;
      context.beginPath();
      context.arc(x, y, n.r, 0, TAU);
      context.fill();
    }
  }

  function drawStorms(state, cam) {
    for (const storm of state.storms) {
      const x = storm.x - cam.x;
      const y = storm.y - cam.y;
      if (x < -storm.rx - 40 || x > VIEW.width + storm.rx + 40 || y < -storm.ry - 40 || y > VIEW.height + storm.ry + 40) continue;
      context.save();
      context.translate(x, y);
      context.globalAlpha = 0.16;
      context.fillStyle = PALETTE.storm;
      context.beginPath();
      context.ellipse(0, 0, storm.rx, storm.ry, 0, 0, TAU);
      context.fill();
      context.globalAlpha = 0.5;
      context.strokeStyle = PALETTE.storm;
      context.lineWidth = 2;
      for (let arc = 0; arc < 3; arc += 1) {
        const a0 = state.time * 0.7 + (arc * TAU) / 3;
        context.beginPath();
        context.ellipse(0, 0, storm.rx * (0.55 + arc * 0.18), storm.ry * (0.55 + arc * 0.18), 0, a0, a0 + 1.6);
        context.stroke();
      }
      context.restore();
      context.globalAlpha = 1;
      const labelY = y - storm.ry - 10;
      const labelX = Math.max(100, Math.min(VIEW.width - 100, x));
      text('QUANTUM STORM', labelX, labelY < 70 ? y + storm.ry + 24 : labelY, 15, PALETTE.purple, 'center', '700');
    }
  }

  function drawPlanets(state, cam) {
    for (let index = 0; index < PLANETS.length; index += 1) {
      const p = PLANETS[index];
      const x = p.x - cam.x;
      const y = p.y - cam.y;
      if (x < -p.r - 260 || x > VIEW.width + p.r + 260 || y < -p.r - 120 || y > VIEW.height + p.r + 120) continue;
      const isCurrent = index === state.planetIndex;
      // Atmosphere glow.
      const glow = context.createRadialGradient(x, y, p.r * 0.7, x, y, p.r * 1.5);
      glow.addColorStop(0, p.glow + '33');
      glow.addColorStop(1, 'rgba(5,6,15,0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(x, y, p.r * 1.5, 0, TAU);
      context.fill();
      // Body: lit from the top-left, dark limb at the bottom-right.
      const body = context.createRadialGradient(x - p.r * 0.35, y - p.r * 0.4, p.r * 0.1, x, y, p.r);
      body.addColorStop(0, p.glow);
      body.addColorStop(0.55, p.color);
      body.addColorStop(1, '#0a0d1a');
      context.fillStyle = body;
      context.beginPath();
      context.arc(x, y, p.r, 0, TAU);
      context.fill();
      // Surface bands for a lived-in look.
      context.save();
      context.beginPath();
      context.arc(x, y, p.r, 0, TAU);
      context.clip();
      context.globalAlpha = 0.18;
      context.fillStyle = '#ffffff';
      context.fillRect(x - p.r, y - p.r * 0.25, p.r * 2, p.r * 0.16);
      context.fillRect(x - p.r, y + p.r * 0.3, p.r * 2, p.r * 0.1);
      context.globalAlpha = 0.25;
      context.fillStyle = '#000000';
      context.beginPath();
      context.ellipse(x + p.r * 0.2, y + p.r * 0.55, p.r * 0.5, p.r * 0.22, -0.4, 0, TAU);
      context.fill();
      context.restore();
      if (p.ring) {
        context.save();
        context.translate(x, y);
        context.rotate(-0.35);
        context.strokeStyle = p.glow;
        context.globalAlpha = 0.55;
        context.lineWidth = 7;
        context.beginPath();
        context.ellipse(0, 0, p.r * 1.55, p.r * 0.34, 0, 0.15, Math.PI - 0.15);
        context.stroke();
        context.beginPath();
        context.ellipse(0, 0, p.r * 1.55, p.r * 0.34, 0, Math.PI + 0.15, TAU - 0.15);
        context.stroke();
        context.restore();
        context.globalAlpha = 1;
      }
      // Name + chain tag.
      text(p.name, x, y - p.r - 34, 22, PALETTE.text, 'center', '800');
      text(p.chain, x, y - p.r - 12, 13, p.glow, 'center', '700');
      if (isCurrent) {
        // Pulsing mission diamond above the current world.
        const pulse = 1 + 0.18 * Math.sin(state.time * 4);
        const my = y - p.r - 62;
        context.save();
        context.translate(x, my);
        context.scale(pulse, pulse);
        context.rotate(Math.PI / 4);
        context.fillStyle = PALETTE.gold;
        context.fillRect(-7, -7, 14, 14);
        context.restore();
      }
    }
  }

  function drawGate(state, cam) {
    if (state.planetIndex >= PLANETS.length - 1) return;
    const g = state.gate;
    const x = g.x - cam.x;
    const y = g.y - cam.y;
    if (x < -120 || x > VIEW.width + 120 || y < -120 || y > VIEW.height + 120) return;
    const armed = g.armed;
    const color = armed ? PALETTE.green : '#ffb35c';
    context.save();
    context.translate(x, y);
    context.rotate(state.time * 0.8);
    context.strokeStyle = color;
    context.lineWidth = 4;
    context.setLineDash([14, 10]);
    context.beginPath();
    context.arc(0, 0, 62, 0, TAU);
    context.stroke();
    context.setLineDash([]);
    context.rotate(-state.time * 1.6);
    context.beginPath();
    context.arc(0, 0, 46, 0, TAU);
    context.stroke();
    context.restore();
    circle(x, y, 8, color);
    text(armed ? 'WARP GATE — ARMED' : 'WARP GATE — LOCKED', x, y - 82, 14, color, 'center', '700');
    const d = Math.hypot(state.ship.x - g.x, state.ship.y - g.y);
    if (d < 220) {
      text(armed ? 'Hold Q to warp' : 'Finish the mission to arm the gate', x, y + 92, 15, armed ? PALETTE.green : '#ffb35c', 'center', '700');
      if (armed && state.warp.progress > 0) {
        context.strokeStyle = PALETTE.green;
        context.lineWidth = 5;
        context.beginPath();
        context.arc(x, y, 74, -Math.PI / 2, -Math.PI / 2 + TAU * state.warp.progress);
        context.stroke();
      }
    }
  }

  function drawVault(state, cam) {
    const v = state.vault;
    if (v === null) return;
    const x = v.x - cam.x;
    const y = v.y - cam.y;
    if (x < -120 || x > VIEW.width + 120 || y < -120 || y > VIEW.height + 120) return;
    const pulse = v.open ? 1 : 1 + 0.12 * Math.sin(state.time * 3);
    context.save();
    context.translate(x, y);
    context.scale(pulse, pulse);
    context.rotate(state.time * 0.25);
    context.fillStyle = v.open ? '#3a2f10' : '#8a6d1f';
    context.strokeStyle = v.primed && !v.open ? PALETTE.gold : '#6b5518';
    context.lineWidth = 4;
    context.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i * TAU) / 6;
      const px = Math.cos(a) * 44;
      const py = Math.sin(a) * 44;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
    context.fillStyle = v.open ? PALETTE.green : PALETTE.gold;
    context.font = font(26, '800');
    context.textAlign = 'center';
    context.fillText(v.open ? '✓' : '₿', x, y + 9);
    text(v.open ? 'VAULT OPEN' : v.primed ? 'VAULT — PRESS E' : 'QUANTUM VAULT', x, y - 62, 14, v.primed ? PALETTE.gold : PALETTE.muted, 'center', '700');
    if (state.mission !== null && state.mission.fragments > 0 && !v.open) {
      text(`KEY FRAGMENTS ${state.mission.fragGot}/${state.mission.fragments}`, x, y + 74, 13, '#5ee6a8', 'center', '700');
    }
  }

  function drawOres(state, cam) {
    for (const ore of state.ores) {
      const x = ore.x - cam.x;
      const y = ore.y - cam.y;
      if (x < -60 || x > VIEW.width + 60 || y < -60 || y > VIEW.height + 60) continue;
      context.save();
      context.translate(x, y);
      context.rotate(ore.rot);
      context.fillStyle = '#6e6252';
      context.strokeStyle = '#4a4238';
      context.lineWidth = 2;
      context.beginPath();
      for (let i = 0; i < ore.verts.length; i += 1) {
        const a = (i * TAU) / ore.verts.length;
        const r = ore.r * ore.verts[i];
        if (i === 0) context.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else context.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      context.closePath();
      context.fill();
      context.stroke();
      // Gold core shrinks as the ore takes hits.
      circle(0, 0, ore.r * 0.42 * (ore.hp / 3), PALETTE.btc);
      context.fillStyle = '#fff3b0';
      context.font = font(15, '800');
      context.textAlign = 'center';
      context.fillText('₿', 0, 5);
      context.restore();
    }
  }

  function drawShards(state, cam) {
    for (const s of state.shards) {
      const x = s.x - cam.x;
      const y = s.y - cam.y;
      if (x < -30 || x > VIEW.width + 30 || y < -30 || y > VIEW.height + 30) continue;
      const bob = Math.sin(state.time * 5 + s.x) * 2;
      if (s.kind === 'btc') {
        circle(x, y + bob, 11, PALETTE.btc);
        context.fillStyle = '#fff3b0';
        context.font = font(13, '800');
        context.textAlign = 'center';
        context.fillText('₿', x, y + bob + 4.5);
      } else {
        context.fillStyle = '#1d5c33';
        context.strokeStyle = PALETTE.fuel;
        context.lineWidth = 2;
        context.beginPath();
        context.roundRect(x - 9, y + bob - 9, 18, 18, 4);
        context.fill();
        context.stroke();
        context.fillStyle = PALETTE.fuel;
        context.font = font(12, '800');
        context.textAlign = 'center';
        context.fillText('F', x, y + bob + 4);
      }
    }
  }

  function drawFragments(state, cam) {
    for (const frag of state.fragments) {
      if (frag.taken) continue;
      const x = frag.x - cam.x;
      const y = frag.y - cam.y + Math.sin(state.time * 3 + frag.phase) * 5;
      if (x < -30 || x > VIEW.width + 30 || y < -30 || y > VIEW.height + 30) continue;
      context.save();
      context.translate(x, y);
      context.rotate(state.time * 1.5 + frag.phase);
      context.fillStyle = '#5ee6a8';
      context.shadowColor = '#5ee6a8';
      context.shadowBlur = 14;
      context.fillRect(-4, -12, 8, 24);
      context.fillRect(-12, -4, 24, 8);
      context.restore();
      context.shadowBlur = 0;
      text('KEY', x, y - 22, 11, '#5ee6a8', 'center', '700');
    }
  }

  function drawHackers(state, cam) {
    for (const hk of state.hackers) {
      const x = hk.x - cam.x;
      const y = hk.y - cam.y;
      if (x < -50 || x > VIEW.width + 50 || y < -50 || y > VIEW.height + 50) continue;
      context.save();
      context.translate(x, y);
      context.rotate(hk.angle);
      context.fillStyle = '#3a0d16';
      context.strokeStyle = '#ff5a5a';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(20, 0);
      context.lineTo(-14, -13);
      context.lineTo(-7, 0);
      context.lineTo(-14, 13);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = '#ff5a5a';
      context.beginPath();
      context.arc(2, 0, 4, 0, TAU);
      context.fill();
      context.restore();
      // HP pips.
      for (let i = 0; i < 3; i += 1) {
        context.fillStyle = i < hk.hp ? '#ff5a5a' : 'rgba(255,255,255,0.18)';
        context.fillRect(x - 15 + i * 11, y - 32, 9, 4);
      }
      text('HACKER', x, y - 38, 11, '#ff8a9a', 'center', '700');
    }
  }

  function drawShip(state, cam) {
    const ship = state.ship;
    const x = ship.x - cam.x;
    const y = ship.y - cam.y;
    if (ship.invulnerable > 0 && Math.floor(ship.invulnerable * 12) % 2 === 0) return;
    context.save();
    context.translate(x, y);
    // Shield ring.
    if (state.shield > 0) {
      context.globalAlpha = 0.25 + 0.2 * (state.shield / 100);
      context.strokeStyle = PALETTE.shield;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(0, 0, 26, 0, TAU);
      context.stroke();
      context.globalAlpha = 1;
    }
    context.rotate(ship.angle);
    // Engine flame.
    if (ship.thrusting) {
      const len = 20 + Math.random() * 10;
      const flame = context.createLinearGradient(-14, 0, -14 - len, 0);
      flame.addColorStop(0, '#ffd54f');
      flame.addColorStop(1, 'rgba(255,90,60,0)');
      context.fillStyle = flame;
      context.beginPath();
      context.moveTo(-13, -6);
      context.lineTo(-14 - len, 0);
      context.lineTo(-13, 6);
      context.closePath();
      context.fill();
    }
    // Hull: a sleek dart with swept wings.
    const hull = context.createLinearGradient(-16, 0, 22, 0);
    hull.addColorStop(0, '#7fb3d5');
    hull.addColorStop(0.6, '#e8f4ff');
    hull.addColorStop(1, '#4fc3f7');
    context.fillStyle = hull;
    context.strokeStyle = '#0b2a3d';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(24, 0);
    context.lineTo(-10, -8);
    context.lineTo(-18, -16);
    context.lineTo(-12, -4);
    context.lineTo(-14, 0);
    context.lineTo(-12, 4);
    context.lineTo(-18, 16);
    context.lineTo(-10, 8);
    context.closePath();
    context.fill();
    context.stroke();
    circle(6, 0, 4, '#0b2a3d');
    context.restore();
    // Warp charge ring around the ship.
    if (state.warp.progress > 0) {
      context.strokeStyle = PALETTE.green;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(x, y, 34, -Math.PI / 2, -Math.PI / 2 + TAU * state.warp.progress);
      context.stroke();
    }
  }

  function drawBullets(state, cam) {
    for (const b of state.bullets) {
      const x = b.x - cam.x;
      const y = b.y - cam.y;
      context.strokeStyle = '#ffe08a';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(x - b.vx * 0.016, y - b.vy * 0.016);
      context.lineTo(x, y);
      context.stroke();
      circle(x, y, 2.5, '#fff3b0');
    }
    for (const b of state.enemyBullets) {
      const x = b.x - cam.x;
      const y = b.y - cam.y;
      context.fillStyle = '#ff5a8a';
      context.shadowColor = '#ff5a8a';
      context.shadowBlur = 8;
      circle(x, y, 4, '#ff5a8a');
      context.shadowBlur = 0;
    }
  }

  function drawParticles(state, cam) {
    for (const pt of state.particles) {
      const x = pt.x - cam.x;
      const y = pt.y - cam.y;
      context.globalAlpha = Math.max(0, pt.life / pt.max);
      circle(x, y, pt.size, pt.color);
    }
    context.globalAlpha = 1;
    for (const f of state.floaters) {
      const x = f.x - cam.x;
      const y = f.y - cam.y;
      context.globalAlpha = Math.max(0, Math.min(1, f.life));
      text(f.text, x, y, 16, f.color, 'center', '800');
    }
    context.globalAlpha = 1;
  }

  function missionText(state) {
    const m = state.mission;
    if (m === null) return '';
    const parts = [];
    if (m.mine > 0) parts.push(`BTC ${Math.min(m.mineGot, m.mine).toFixed(1)}/${m.mine.toFixed(1)}`);
    if (m.kill > 0) parts.push(`HACKERS ${Math.min(m.killGot, m.kill)}/${m.kill}`);
    if (m.fragments > 0) parts.push(`KEYS ${m.fragGot}/${m.fragments}`);
    if (m.vault) parts.push(m.vaultDone ? 'VAULT ✓' : 'VAULT —');
    return parts.join('  ·  ');
  }

  /** Fraction of the current mission done, for the thin progress bar under the HUD. */
  function missionFrac(state) {
    const m = state.mission;
    if (m === null) return 0;
    let total = 0;
    let done = 0;
    if (m.mine > 0) {
      total += 1;
      if (m.mineGot >= m.mine) done += 1;
    }
    if (m.kill > 0) {
      total += 1;
      if (m.killGot >= m.kill) done += 1;
    }
    if (m.fragments > 0) {
      total += 1;
      if (m.fragGot >= m.fragments) done += 1;
    }
    if (m.vault) {
      total += 1;
      if (m.vaultDone) done += 1;
    }
    return total === 0 ? 0 : done / total;
  }

  function drawHud(state, muted) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(0, 0, VIEW.width, 58);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, 58, VIEW.width, 2);
    // Mission progress: a thin gold bar across the bottom of the HUD.
    const frac = missionFrac(state);
    if (frac > 0) {
      context.fillStyle = 'rgba(255,255,255,0.07)';
      context.fillRect(0, 58, VIEW.width, 3);
      context.fillStyle = PALETTE.gold;
      context.fillRect(0, 58, VIEW.width * frac, 3);
    }
    // Left: BTC + score.
    text('₿', 22, 38, 26, PALETTE.btc, 'left', '800');
    text(`${state.btc.toFixed(1)} BTC`, 46, 38, 24, PALETTE.text, 'left', '800');
    text(`SCORE ${state.score.toLocaleString('en-US')}`, 46, 53, 12, PALETTE.muted, 'left', '700');
    // Centre: planet progress dots + name + mission.
    const p = PLANETS[state.planetIndex];
    const dots = '●'.repeat(state.planetIndex + 1) + '○'.repeat(PLANETS.length - state.planetIndex - 1);
    text(`${dots}  ${p.name}`, VIEW.width / 2, 26, 19, PALETTE.text, 'center', '800');
    text(state.mission !== null && state.mission.done ? 'MISSION COMPLETE — warp gate armed' : missionText(state), VIEW.width / 2, 48, 13, state.mission !== null && state.mission.done ? PALETTE.green : PALETTE.muted, 'center', '700');
    // Right: fuel / shield / hull bars. A low bar pulses red so it cannot be missed.
    const bx = VIEW.width - 236;
    const labels = [
      ['FUEL', state.fuel / 100, PALETTE.fuel],
      ['SHIELD', state.shield / 100, PALETTE.shield],
      ['HULL', state.hull / 100, PALETTE.hull],
    ];
    for (let i = 0; i < labels.length; i += 1) {
      const [label, f, color] = labels[i];
      const y = 12 + i * 15;
      const low = f < 0.25 && Math.sin(state.time * 6) > 0;
      text(label, bx, y + 10, 11, low ? PALETTE.red : PALETTE.muted, 'left', '700');
      bar(bx + 52, y, 168, 9, f, low ? PALETTE.red : color);
    }
    if (muted) text('MUTED (M)', VIEW.width - 250, 74, 11, PALETTE.muted, 'left', '700');
  }

  function drawMinimap(state) {
    const w = 190;
    const h = 132;
    const x = VIEW.width - w - 14;
    const y = 74;
    const sx = w / FIELD.width;
    const sy = h / FIELD.height;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(x, y, w, h);
    text('STAR MAP', x + 8, y + 15, 10, PALETTE.muted, 'left', '700');
    for (const storm of state.storms) {
      context.globalAlpha = 0.35;
      context.fillStyle = PALETTE.storm;
      context.beginPath();
      context.ellipse(x + storm.x * sx, y + storm.y * sy, storm.rx * sx, storm.ry * sy, 0, 0, TAU);
      context.fill();
      context.globalAlpha = 1;
    }
    for (let i = 0; i < PLANETS.length; i += 1) {
      const p = PLANETS[i];
      circle(x + p.x * sx, y + p.y * sy, i === state.planetIndex ? 5 : 3.5, i === state.planetIndex ? PALETTE.gold : p.color);
    }
    if (state.planetIndex < PLANETS.length - 1) {
      circle(x + state.gate.x * sx, y + state.gate.y * sy, 3, state.gate.armed ? PALETTE.green : '#ffb35c');
    }
    if (state.vault !== null && !state.vault.open) {
      context.fillStyle = PALETTE.gold;
      context.fillRect(x + state.vault.x * sx - 3, y + state.vault.y * sy - 3, 6, 6);
    }
    // The ship.
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(x + state.ship.x * sx, y + state.ship.y * sy, 3.5, 0, TAU);
    context.fill();
    // Camera window.
    context.strokeStyle = 'rgba(255,255,255,0.35)';
    context.strokeRect(x + state.camera.x * sx, y + state.camera.y * sy, VIEW.width * sx, VIEW.height * sy);
  }

  function drawLog(state) {
    const w = 430;
    const h = 24 + state.log.length * 19 + 8;
    const x = 14;
    const y = VIEW.height - h - 14;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(x, y, w, h);
    text('LOG', x + 12, y + 20, 12, PALETTE.gold, 'left', '800');
    for (let i = 0; i < state.log.length; i += 1) {
      const entry = state.log[i];
      text(entry.text, x + 12, y + 42 + i * 19, 13, entry.color, 'left');
    }
  }

  function drawHints() {
    text(IS_TOUCH
      ? 'Left thumb move · right thumb drag to aim, hold to fire · hold WARP at the gate to jump'
      : 'WASD thrust · mouse aim · click shoot · Q hold to warp · E vault · P pause · M mute', VIEW.width - 14, VIEW.height - 16, 12, 'rgba(147,160,184,0.8)', 'right');
  }

  function drawBanner(state) {
    if (state.banners.length === 0) return;
    const b = state.banners[0];
    const fade = Math.min(1, b.t * 4, (b.dur - b.t) * 2);
    context.globalAlpha = Math.max(0, fade);
    text(b.title, VIEW.width / 2, 150, 40, PALETTE.gold, 'center', '800');
    if (b.sub) text(b.sub, VIEW.width / 2, 182, 18, PALETTE.text, 'center', '700');
    context.globalAlpha = 1;
  }

  function drawStormWarning(state) {
    if (!state.inStorm) return;
    const flash = 0.5 + 0.5 * Math.sin(state.time * 6);
    context.globalAlpha = 0.14 + 0.08 * flash;
    const grad = context.createRadialGradient(VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.3, VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.75);
    grad.addColorStop(0, 'rgba(165,92,255,0)');
    grad.addColorStop(1, '#a55cff');
    context.fillStyle = grad;
    context.fillRect(0, 0, VIEW.width, VIEW.height);
    context.globalAlpha = 1;
    text('⚠ QUANTUM STORM — SHIELDS DRAINING ⚠', VIEW.width / 2, 92, 18, PALETTE.purple, 'center', '800');
  }

  function drawPanel(title, lines, prompt, accent) {
    const w = 820;
    const h = 150 + lines.length * 32 + 64;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    context.fillStyle = 'rgba(3,5,12,0.6)';
    context.fillRect(0, 0, VIEW.width, VIEW.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, w, h);
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, w, h);
    text(title, VIEW.width / 2, y + 72, 44, accent || PALETTE.text, 'center', '800');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 118 + i * 32, 19, i === 0 ? PALETTE.text : PALETTE.muted, 'center');
    }
    if (prompt) text(prompt, VIEW.width / 2, y + h - 32, 18, PALETTE.gold, 'center', '700');
  }

  function drawWorld(state) {
    const cam = {
      x: state.camera.x + (Math.random() - 0.5) * state.camera.shake,
      y: state.camera.y + (Math.random() - 0.5) * state.camera.shake,
    };
    context.save();
    drawStars(state, state.camera);
    drawNebulae(state, cam);
    drawStorms(state, cam);
    drawPlanets(state, cam);
    drawGate(state, cam);
    drawVault(state, cam);
    drawOres(state, cam);
    drawShards(state, cam);
    drawFragments(state, cam);
    drawHackers(state, cam);
    drawBullets(state, cam);
    drawShip(state, cam);
    drawParticles(state, cam);
    context.restore();
    if (state.warp.flash > 0) {
      context.globalAlpha = state.warp.flash * 0.85;
      context.fillStyle = '#bfe9ff';
      context.fillRect(0, 0, VIEW.width, VIEW.height);
      context.globalAlpha = 1;
    }
  }

  /**
   * Paint one frame: the world, then the HUD or a panel for the screen the game is on.
   * `panels` is false in the interactive game, where the DOM menu overlays (title,
   * game over, win) carry the panels instead; the screenshot scenes keep the canvas
   * panels so ?shot= output is unchanged.
   */
  function draw(state, screen, best, muted, panels = true) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawWorld(state);
    if (screen === SCREEN_TITLE) {
      if (panels) {
        drawPanel(
          'AIRDROP ODYSSEY',
          [
            'Pilot your ship across five chain-worlds. Mine BTC, fight quantum hackers,',
            'dodge quantum storms, crack the vaults — and claim an airdrop on every world.',
            'The further you fly, the bigger the drop.',
            `Best score ${best.toLocaleString('en-US')}`,
          ],
          'Press SPACE or click to launch',
          PALETTE.gold,
        );
        text(IS_TOUCH
          ? 'Left thumb: move · Right thumb: drag to aim, hold to fire'
          : 'WASD / arrows thrust · mouse aim · click shoot · Q hold at a warp gate · E unlock vault · P pause', VIEW.width / 2, VIEW.height - 48, 14, PALETTE.muted, 'center');
      }
      return;
    }
    drawHud(state, muted);
    drawMinimap(state);
    // On phones the log and the hint line are unreadable at this scale and sit under
    // the thumbs; the touch UI (stick, reticle, action buttons) explains itself.
    if (!IS_TOUCH) drawLog(state);
    if (!IS_TOUCH) drawHints();
    drawBanner(state);
    drawStormWarning(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The stars will wait for you.', `Score ${state.score.toLocaleString('en-US')}  ·  ${state.btc.toFixed(1)} BTC banked`], IS_TOUCH ? 'Tap to resume' : 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      if (panels) {
        drawPanel(
          'SHIP DESTROYED',
          [
            `Score ${state.score.toLocaleString('en-US')}  ·  Best ${best.toLocaleString('en-US')}`,
            `${state.btc.toFixed(1)} BTC mined  ·  ${state.stats.kills} hackers down  ·  ${state.stats.airdrops} airdrops claimed`,
            `Reached ${PLANETS[state.planetIndex].name} (${state.planetIndex + 1}/5 worlds)`,
          ],
          'Press SPACE or click to fly again',
          PALETTE.red,
        );
      }
    } else if (screen === SCREEN_WIN) {
      if (panels) {
        drawPanel(
          'ODYSSEY COMPLETE',
          [
            `Final score ${state.score.toLocaleString('en-US')}  ·  Best ${best.toLocaleString('en-US')}`,
            `${state.btc.toFixed(1)} BTC secured  ·  ${state.stats.kills} hackers down  ·  ${state.stats.warps} warps  ·  ${state.stats.airdrops} airdrops`,
            'Every chain-world explored. The Grand Vault is yours.',
          ],
          'Press SPACE or click to fly it again',
          PALETTE.gold,
        );
      }
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
