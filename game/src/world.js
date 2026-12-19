// world.js — the sunset archipelago: island heightfield, golden rings,
// floating sky lanterns, the lighthouse and the home runway.
// Everything is a pure function of position, so the world is the same
// every flight and needs no stored map.

export const WORLD = {
  seaLevel: 0,
  ringCount: 8,
  runway: { x: 0, z: 0, heading: 0, length: 520, width: 46, elev: 14 },
  lighthouse: { x: -620, z: 1150 },
};

// Island bumps: centre, radius, peak height, and a tint seed so each
// island reads as its own place (green hills, a rust-red mesa, pale dunes).
const ISLANDS = [
  { x: 0,     z: 0,     r: 780,  h: 46,  kind: 'home' },
  { x: -1500, z: 900,   r: 900,  h: 210, kind: 'green' },
  { x: 1400,  z: 1500,  r: 820,  h: 150, kind: 'green' },
  { x: -700,  z: 2900,  r: 1050, h: 320, kind: 'mesa' },
  { x: 1700,  z: 3400,  r: 900,  h: 190, kind: 'green' },
  { x: 100,   z: 4600,  r: 1150, h: 380, kind: 'peak' },
  { x: -2100, z: 4700,  r: 850,  h: 160, kind: 'dune' },
  { x: 2300,  z: 5600,  r: 1000, h: 260, kind: 'mesa' },
  { x: -400,  z: 6600,  r: 950,  h: 220, kind: 'green' },
  { x: 1200,  z: 7600,  r: 1100, h: 340, kind: 'peak' },
  { x: -2600, z: 2400,  r: 700,  h: 120, kind: 'dune' },
  { x: 3000,  z: 800,   r: 760,  h: 140, kind: 'green' },
  { x: -1200, z: -1600, r: 900,  h: 180, kind: 'green' },
  { x: 1800,  z: -1900, r: 850,  h: 150, kind: 'dune' },
];

// Small deterministic wobble so coastlines are not perfect circles.
function wobble(x, z) {
  return Math.sin(x * 0.0041 + z * 0.0027) * 0.5
       + Math.sin(x * 0.011 - z * 0.0073) * 0.3
       + Math.sin((x + z) * 0.021) * 0.2;
}

export function terrainHeight(x, z) {
  let h = -26; // seabed
  for (const isle of ISLANDS) {
    const dx = x - isle.x, dz = z - isle.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const edge = isle.r * (1 + 0.16 * wobble(isle.x + dx * 0.4, isle.z + dz * 0.4));
    if (d >= edge) continue;
    const t = 1 - d / edge;
    // Smooth dome, flatter near the shore, with a ridge of noise inland.
    let lift = isle.h * Math.pow(t, 1.55);
    lift += Math.max(0, t - 0.25) * 34 * wobble(x, z);
    if (isle.kind === 'mesa') lift = Math.min(lift, isle.h * 0.82 + 18 * wobble(x * 2, z * 2));
    h = Math.max(h, lift - 14);
  }
  // Flatten the home field so the runway sits on a level apron.
  const rw = WORLD.runway;
  const along = Math.abs(z - rw.z), across = Math.abs(x - rw.x);
  if (along < rw.length * 0.72 && across < 150) {
    const k = Math.max(0, 1 - Math.max(along / (rw.length * 0.72), across / 150));
    h = h * (1 - k) + rw.elev * k;
  }
  return h;
}

export function islandKindAt(x, z) {
  let best = null, bestD = Infinity;
  for (const isle of ISLANDS) {
    const d = Math.hypot(x - isle.x, z - isle.z) / isle.r;
    if (d < bestD) { bestD = d; best = isle; }
  }
  return best ? best.kind : 'green';
}

// The ring course: a gentle slalom north over the bay, each ring a little
// higher and tighter than the last, ending lined up for home.
export function makeRings() {
  const path = [
    { x: 0,    z: 950,  y: 150, r: 62 },
    { x: -520, z: 1750, y: 205, r: 58 },
    { x: 420,  z: 2550, y: 250, r: 54 },
    { x: -380, z: 3400, y: 310, r: 50 },
    { x: 650,  z: 4250, y: 350, r: 47 },
    { x: -150, z: 5100, y: 405, r: 44 },
    { x: 520,  z: 5950, y: 380, r: 42 },
    { x: 0,    z: 6850, y: 330, r: 40 },
  ];
  return path.map((p, i) => ({ ...p, index: i, taken: false, pulse: i * 0.7 }));
}

// Sky lanterns drift above the water; collecting one tops up fuel and
// score, which turns a low-fuel return into a route-planning choice.
export function makeLanterns(seed = 7) {
  const out = [];
  let s = seed * 2654435761 >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 42; i++) {
    const z = 500 + rnd() * 6800;
    const x = (rnd() - 0.5) * 2600 + Math.sin(z * 0.0011) * 420;
    const y = 95 + rnd() * 330;
    out.push({ x, y, z, taken: false, bob: rnd() * Math.PI * 2, hue: rnd() });
  }
  return out;
}

export function makeClouds(seed = 11) {
  const out = [];
  let s = seed * 2246822519 >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 46; i++) {
    out.push({
      x: (rnd() - 0.5) * 9000,
      y: 520 + rnd() * 520,
      z: -800 + rnd() * 9500,
      scale: 130 + rnd() * 260,
      drift: 2 + rnd() * 5,
    });
  }
  return out;
}

// Trees and harbour houses sprinkled on the green islands, placed once
// from the heightfield so they always sit on land.
export function makeProps() {
  const out = [];
  let s = 987654321;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 900 && out.length < 340; i++) {
    const isle = ISLANDS[1 + Math.floor(rnd() * (ISLANDS.length - 1))];
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * isle.r * 0.82;
    const x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 240) continue;
    out.push({ x, z, y: h, kind: rnd() < 0.78 ? 'pine' : 'house', size: 13 + rnd() * 15, spin: rnd() * 6.28 });
  }
  // A little harbour row beside the home runway.
  for (let i = 0; i < 9; i++) {
    const x = 120 + (i % 3) * 64, z = -190 + Math.floor(i / 3) * 120;
    out.push({ x, z, y: terrainHeight(x, z), kind: 'house', size: 17 + (i % 4) * 3, spin: 0.4 });
  }
  return out;
}

export function distanceToRunwayThreshold(plane) {
  const rw = WORLD.runway;
  return Math.hypot(plane.x - rw.x, plane.z - (rw.z - rw.length / 2));
}

export function onRunway(plane) {
  const rw = WORLD.runway;
  return Math.abs(plane.x - rw.x) < rw.width / 2
      && Math.abs(plane.z - rw.z) < rw.length / 2;
}
