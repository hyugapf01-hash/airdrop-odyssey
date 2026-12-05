// Every tuning number, colour and planet definition in one place. The world is a fixed
// 5200x3600 star map; the renderer shows a 1280x720 window of it through a camera that
// follows the ship, so no rule below depends on the screen size.

export const FIELD = { width: 5200, height: 3600 };
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SHIP = {
  radius: 16,
  accel: 620,
  maxSpeed: 430,
  drag: 0.55,
  fireInterval: 0.16,
  bulletSpeed: 760,
  bulletLife: 0.9,
  invulnerable: 1.2,
};

export const FUEL = {
  max: 100,
  thrustDrain: 3.0,
  warpCost: 10,
  planetRegen: 12,
  cellValue: 30,
};

export const SHIELD = { max: 100, regen: 5, regenDelay: 4, stormDrain: 11 };
export const HULL = { max: 100 };

export const ORE = { radius: 26, hp: 3, shards: 2, shardValue: 0.5 };
export const SHARD = { magnetRadius: 170, collectRadius: 30, value: 0.5 };

export const HACKER = {
  radius: 15,
  hp: 3,
  accel: 380,
  maxSpeed: 300,
  chaseRadius: 780,
  fireRadius: 540,
  fireInterval: 1.7,
  bulletSpeed: 330,
  damage: 9,
};

/** Quantum storms drift slowly across the map; inside one, shields drain and thrust scrambles. */
export const STORMS = [
  { x: 1500, y: 1500, rx: 320, ry: 210, vx: 9, vy: -6 },
  { x: 3400, y: 2600, rx: 380, ry: 240, vx: -7, vy: 8 },
  { x: 4400, y: 1900, rx: 260, ry: 190, vx: 6, vy: 7 },
];

/**
 * The five chain-worlds, in the order the warp gates link them. Each planet's mission is
 * what must be finished before its warp gate arms; the airdrop reward grows the further out
 * you fly, which is the whole point of the odyssey.
 */
export const PLANETS = [
  {
    name: 'GENESIS', chain: 'BITCOIN L1', x: 700, y: 1800, r: 150,
    color: '#f2a900', glow: '#ffcf5c', ring: true,
    mission: { label: 'Mine 3.0 BTC from the ore fields', mine: 3, kill: 0, fragments: 0 },
    airdrop: 250,
  },
  {
    name: 'SATOSHI PRIME', chain: 'LIGHTNING', x: 2250, y: 850, r: 170,
    color: '#4fc3f7', glow: '#9adcff', ring: true,
    mission: { label: 'Mine 5.0 BTC and destroy 2 quantum hackers', mine: 5, kill: 2, fragments: 0 },
    airdrop: 600,
  },
  {
    name: 'HALVING HOLLOW', chain: 'ORDINALIS', x: 3650, y: 2050, r: 180,
    color: '#b388ff', glow: '#d1b3ff', ring: false,
    mission: { label: 'Mine 4.0 BTC, recover 3 key fragments, unlock the vault', mine: 4, kill: 0, fragments: 3, vault: true },
    airdrop: 1200,
  },
  {
    name: 'QUANTUM REEF', chain: 'RUNES', x: 2250, y: 2950, r: 160,
    color: '#ff6e9a', glow: '#ff9dbd', ring: true,
    mission: { label: 'Destroy 4 quantum hackers and mine 4.0 BTC', mine: 4, kill: 4, fragments: 0 },
    airdrop: 2500,
  },
  {
    name: 'MOON CITADEL', chain: 'THE MOON', x: 4650, y: 950, r: 200,
    color: '#ffd54f', glow: '#fff3b0', ring: true,
    mission: { label: 'Recover 3 key fragments and unlock the Grand Vault', mine: 0, kill: 0, fragments: 3, vault: true },
    airdrop: 5000,
  },
];

export const PALETTE = {
  backdrop: '#05060f',
  panel: 'rgba(8, 12, 26, 0.82)',
  panelEdge: '#2a3a5f',
  text: '#eef1f5',
  muted: '#93a0b8',
  gold: '#f2c94c',
  btc: '#f2a900',
  cyan: '#4fc3f7',
  green: '#5ee6a8',
  red: '#ff5a5a',
  purple: '#c07bff',
  storm: '#a55cff',
  fuel: '#7ee787',
  shield: '#4fc3f7',
  hull: '#ff8a5c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'airdrop-odyssey.best';

/** Where the settings (sound on/off, …) are kept between visits (this browser only). */
export const SETTINGS_KEY = 'airdrop-odyssey.settings';
