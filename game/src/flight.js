// flight.js — a forgiving arcade flight model. Throttle sets energy,
// pitch trades speed for height, banking turns the nose, and flying too
// slowly with the nose up stalls. Fuel and hull turn the sortie into
// decisions: burn fuel to climb, or glide home on lantern fumes.

import { terrainHeight, onRunway, WORLD } from './world.js';

export const DIFFICULTY = {
  cruise: { label: 'Cruise', fuel: 100, burn: 0.17, wind: 0, scoreMul: 1 },
  sunset: { label: 'Sunset', fuel: 78, burn: 0.23, wind: 3.5, scoreMul: 1.5 },
  storm:  { label: 'Lantern Storm', fuel: 62, burn: 0.3, wind: 8, scoreMul: 2.2 },
};

export function newPlane() {
  return {
    x: 0, y: 165, z: -420,
    heading: 0,          // radians, 0 = north (+z)
    pitch: 0.02,         // radians, positive = nose up
    roll: 0,             // radians, positive = banked right
    speed: 62,           // metres per second
    throttle: 0.62,
    vy: 0,
    fuel: 100, hull: 100,
    stalled: false, grounded: false,
    propPhase: 0,
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// controls: { pitchIn, rollIn, throttleIn } each in [-1, 1]
export function stepFlight(plane, controls, dt, diff, clock) {
  const p = plane;
  if (p.grounded) {
    // Rolling on the runway: throttle accelerates, gentle pitch lifts off.
    p.speed += (p.throttle * 26 - p.speed * 0.16) * dt;
    p.speed = Math.max(0, p.speed);
    p.x += Math.sin(p.heading) * p.speed * dt;
    p.z += Math.cos(p.heading) * p.speed * dt;
    p.y = WORLD.runway.elev + 3;
    p.roll *= Math.pow(0.02, dt);
    p.pitch = clamp(p.pitch + controls.pitchIn * 0.5 * dt, -0.05, 0.3);
    if (p.speed > 44 && p.pitch > 0.09) { p.grounded = false; p.vy = 4; }
    p.propPhase += dt * (6 + p.throttle * 40);
    burnFuel(p, diff, dt);
    return null;
  }

  p.throttle = clamp(p.throttle + controls.throttleIn * 0.55 * dt, 0, 1);

  // Roll answers quickly, then eases back toward level on its own.
  const targetRoll = controls.rollIn * 1.05;
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.4);
  p.pitch = clamp(p.pitch + controls.pitchIn * 0.85 * dt, -0.62, 0.58);
  if (controls.pitchIn === 0) p.pitch += (0.015 - p.pitch) * dt * 0.55;

  // Banked lift turns the aircraft; steeper bank, faster turn.
  const turnRate = Math.tan(clamp(p.roll, -1.1, 1.1)) * 9.81 / Math.max(28, p.speed);
  p.heading += turnRate * dt * 2.1;

  // Energy: engine thrust against drag and gravity along the flight path.
  const thrust = p.fuel > 0 ? p.throttle * 27 : 0;
  const drag = 0.0026 * p.speed * p.speed + Math.abs(p.roll) * 2.4;
  const gravityAlongPath = Math.sin(p.pitch) * 9.81;
  p.speed = clamp(p.speed + (thrust - drag - gravityAlongPath) * dt, 12, 138);

  // Stall: slow and nose-high, the nose drops and height bleeds away.
  p.stalled = p.speed < 34 && p.pitch > 0.12;
  if (p.stalled) p.pitch -= dt * 0.75;

  const liftSink = p.stalled ? -13 : Math.sin(p.pitch) * p.speed * 0.92 - Math.max(0, 46 - p.speed) * 0.22;
  p.vy += (liftSink - p.vy) * Math.min(1, dt * 2.6);

  const windX = diff.wind * Math.sin(clock * 0.11) ;
  p.x += (Math.sin(p.heading) * Math.cos(p.pitch) * p.speed + windX) * dt;
  p.z += Math.cos(p.heading) * Math.cos(p.pitch) * p.speed * dt;
  p.y += p.vy * dt;
  p.y = Math.min(p.y, 1250);
  p.propPhase += dt * (8 + p.throttle * 55);
  burnFuel(p, diff, dt);

  // Ground contact: a gentle arrival on the strip is a landing, anything
  // else is a scrape or a crash depending on how hard it arrives.
  const ground = Math.max(terrainHeight(p.x, p.z), 0);
  // Ground effect: the last metres over the strip cushion the descent,
  // so a flown approach settles instead of dropping in.
  if (p.y - ground < 26 && p.speed > 38 && p.vy < -3.2) {
    p.vy += (-3.2 - p.vy) * Math.min(1, dt * 2.2);
  }
  if (p.y <= ground + 3.2) {
    const gentle = p.vy > -9.5 && Math.abs(p.roll) < 0.34 && p.speed < 86;
    if (onRunway(p) && gentle && ground > 2) {
      p.y = WORLD.runway.elev + 3;
      p.grounded = true;
      p.pitch = 0;
      return 'landed';
    }
    if (ground <= 2) return p.vy > -5 && p.speed < 70 ? 'ditched' : 'crashed';
    if (p.vy > -4.5 && p.speed < 62 && Math.abs(p.roll) < 0.4) {
      p.y = ground + 3.2;
      p.vy = 2.5;
      p.hull -= 9;
      p.speed *= 0.82;
      return p.hull <= 0 ? 'crashed' : 'scraped';
    }
    return 'crashed';
  }
  return null;
}

function burnFuel(p, diff, dt) {
  if (p.fuel <= 0) { p.throttle = Math.max(0, p.throttle - dt * 0.4); return; }
  p.fuel = Math.max(0, p.fuel - diff.burn * (0.35 + p.throttle * 1.25) * dt);
}

export function headingDegrees(plane) {
  const deg = plane.heading * 180 / Math.PI;
  return ((Math.round(deg) % 360) + 360) % 360;
}

export function altitudeFeet(plane) {
  return Math.max(0, Math.round(plane.y * 3.281));
}

export function speedKnots(plane) {
  return Math.round(plane.speed * 1.944);
}
