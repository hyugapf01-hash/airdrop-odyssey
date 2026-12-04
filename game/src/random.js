// A small seeded random number generator (mulberry32): the same seed gives the same world
// layout, which is what makes the screenshot scenes repeatable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random point in a ring around (x, y), between inner and outer radius. */
export function ringPoint(random, x, y, inner, outer) {
  const angle = random() * Math.PI * 2;
  const radius = inner + random() * (outer - inner);
  return { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius };
}
