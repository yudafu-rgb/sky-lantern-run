// hud.js — lit instruments over the sunset: a compass tape, big altitude /
// speed / heading readouts, round gauges (attitude, airspeed, altimeter,
// fuel), a minimap of the archipelago and a pointer to the next ring.

import { altitudeFeet, speedKnots, headingDegrees } from './flight.js';
import { WORLD } from './world.js';

const W = 1280, H = 720;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const FONT = '"Trebuchet MS","Segoe UI",sans-serif';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(26,20,42,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function label(ctx, text, x, y, size, colour = '#ffdf9e', align = 'center', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

export function drawHud(ctx, state) {
  const { plane } = state;
  drawCompass(ctx, plane);
  drawReadouts(ctx, state);
  drawGauges(ctx, state);
  drawMinimap(ctx, state);
  drawObjective(ctx, state);
  if (state.banner && state.banner.life > 0) drawBanner(ctx, state.banner);
  drawWarnings(ctx, state);
}

function drawCompass(ctx, plane) {
  const cx = W / 2, y = 16, wdt = 430, hgt = 44;
  panel(ctx, cx - wdt / 2, y, wdt, hgt);
  const hdg = headingDegrees(plane);
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - wdt / 2 + 6, y + 3, wdt - 12, hgt - 6); ctx.clip();
  for (let deg = Math.floor((hdg - 62) / 5) * 5; deg <= hdg + 62; deg += 5) {
    const d = deg - hdg;
    const degN = ((deg % 360) + 360) % 360;
    const x = cx + d * 3.4;
    const major = degN % 30 === 0;
    ctx.strokeStyle = major ? '#ffd98a' : 'rgba(255,220,170,0.55)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath(); ctx.moveTo(x, y + hgt - 8); ctx.lineTo(x, y + hgt - (major ? 22 : 15)); ctx.stroke();
    if (major) {
      const names = { 0: 'N', 30: '03', 60: '06', 90: 'E', 120: '12', 150: '15', 180: 'S', 210: '21', 240: '24', 270: 'W', 300: '30', 330: '33' };
      label(ctx, names[degN], x, y + 21, 17, degN % 90 === 0 ? '#ffe9b0' : '#e8cfa0');
    }
  }
  ctx.restore();
  // Lubber line and digital heading
  ctx.fillStyle = '#ff8a5c';
  ctx.beginPath();
  ctx.moveTo(cx - 8, y + 2); ctx.lineTo(cx + 8, y + 2); ctx.lineTo(cx, y + 14); ctx.closePath(); ctx.fill();
  label(ctx, `${String(hdg).padStart(3, '0')}°`, cx, y + hgt + 26, 21, '#fff3d0', 'center', 800);
}

function drawReadouts(ctx, state) {
  const plane = state.plane;
  const items = [
    { name: 'ALTITUDE', value: `${altitudeFeet(plane).toLocaleString('en-US')} FT` },
    { name: 'AIRSPEED', value: `${speedKnots(plane)} KT` },
    { name: 'HEADING', value: `${String(headingDegrees(plane)).padStart(3, '0')}°` },
  ];
  items.forEach((item, i) => {
    const x = 22, y = 92 + i * 78;
    panel(ctx, x, y, 196, 66);
    label(ctx, item.name, x + 16, y + 24, 14, '#ffbe78', 'left');
    label(ctx, item.value, x + 16, y + 54, 31, '#fff6dc', 'left', 800);
  });
  // Vertical speed arrow beside altitude
  const vs = plane.vy;
  label(ctx, vs > 1 ? '▲ CLIMB' : vs < -1 ? '▼ SINK' : '— LEVEL', 204, 118, 13,
    vs > 1 ? '#8fe8a8' : vs < -1 ? '#ffb08a' : '#e8cfa0', 'right');
}

function gaugeFace(ctx, cx, cy, r, title) {
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.2, cx, cy, r);
  g.addColorStop(0, '#3d3554'); g.addColorStop(1, '#1d1830');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.8)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,210,0.16)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, Math.PI * 2); ctx.stroke();
  label(ctx, title, cx, cy + r * 0.78, Math.max(9.5, r * 0.21), '#ffdf9e');
}

function needle(ctx, cx, cy, r, angle, colour = '#ffd24d') {
  ctx.strokeStyle = colour; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.78, cy + Math.sin(angle) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = '#fff3d0';
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
}

function drawGauges(ctx, state) {
  const plane = state.plane;
  const baseY = H - 86, r = 56;
  const xs = [W / 2 - 268, W / 2 - 134, W / 2, W / 2 + 134, W / 2 + 268];

  // Attitude indicator
  gaugeFace(ctx, xs[0], baseY, r, 'ATTITUDE');
  ctx.save();
  ctx.beginPath(); ctx.arc(xs[0], baseY, r - 6, 0, Math.PI * 2); ctx.clip();
  ctx.translate(xs[0], baseY);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch * 90, -34, 34);
  ctx.fillStyle = '#5a7fc4'; ctx.fillRect(-r, -r + pitchPx, r * 2, r);
  ctx.fillStyle = '#8a5a3c'; ctx.fillRect(-r, pitchPx, r * 2, r);
  ctx.fillStyle = '#fff3d0'; ctx.fillRect(-r, pitchPx - 1.4, r * 2, 2.8);
  ctx.restore();
  ctx.strokeStyle = '#ffd24d'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(xs[0] - 30, baseY); ctx.lineTo(xs[0] - 10, baseY); ctx.lineTo(xs[0], baseY + 7);
  ctx.lineTo(xs[0] + 10, baseY); ctx.lineTo(xs[0] + 30, baseY); ctx.stroke();

  // Airspeed
  gaugeFace(ctx, xs[1], baseY, r, 'KNOTS');
  for (let kt = 0; kt <= 260; kt += 20) {
    const a = Math.PI * 0.75 + (kt / 260) * Math.PI * 1.5;
    const major = kt % 40 === 0;
    ctx.strokeStyle = kt >= 220 ? '#ff8a7a' : '#e8cfa0'; ctx.lineWidth = major ? 2.4 : 1.3;
    ctx.beginPath();
    ctx.moveTo(xs[1] + Math.cos(a) * (r - (major ? 13 : 9)), baseY + Math.sin(a) * (r - (major ? 13 : 9)));
    ctx.lineTo(xs[1] + Math.cos(a) * (r - 5), baseY + Math.sin(a) * (r - 5));
    ctx.stroke();
    if (major && kt > 0) label(ctx, String(kt), xs[1] + Math.cos(a) * (r - 23), baseY + Math.sin(a) * (r - 23) + 5, 12.5, '#f4e6c4');
  }
  needle(ctx, xs[1], baseY, r, Math.PI * 0.75 + clamp(speedKnots(plane) / 260, 0, 1) * Math.PI * 1.5);

  // Altimeter (100 ft per mark, long needle; window shows thousands)
  gaugeFace(ctx, xs[2], baseY, r, 'ALTIMETER');
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    label(ctx, String(i), xs[2] + Math.cos(a) * (r - 17), baseY + Math.sin(a) * (r - 17) + 6, 15, '#f4e6c4');
  }
  const alt = altitudeFeet(plane);
  needle(ctx, xs[2], baseY, r, -Math.PI / 2 + ((alt % 1000) / 1000) * Math.PI * 2);
  panel(ctx, xs[2] - 24, baseY - 34, 48, 22, 5);
  label(ctx, `${(alt / 1000).toFixed(1)}k`, xs[2], baseY - 18, 15, '#fff3d0', 'center', 800);

  // Fuel
  gaugeFace(ctx, xs[3], baseY, r, 'FUEL');
  const fuelT = clamp(plane.fuel / 100, 0, 1);
  ctx.strokeStyle = fuelT < 0.18 ? '#ff6a55' : '#ffb35c'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(xs[3], baseY, r - 13, Math.PI * 0.8, Math.PI * 0.8 + fuelT * Math.PI * 1.4);
  ctx.stroke();
  label(ctx, 'E', xs[3] - r + 17, baseY + 24, 14, '#ff9a8a');
  label(ctx, 'F', xs[3] + r - 17, baseY + 24, 14, '#a8e8b0');
  needle(ctx, xs[3], baseY, r, Math.PI * 0.8 + fuelT * Math.PI * 1.4, fuelT < 0.18 ? '#ff6a55' : '#ffd24d');

  // Throttle + hull as stacked bars in the last gauge
  gaugeFace(ctx, xs[4], baseY, r, 'ENGINE');
  bar(ctx, xs[4] - 38, baseY - 30, 76, 15, plane.throttle, '#ffd24d', 'THR');
  bar(ctx, xs[4] - 38, baseY - 6, 76, 15, clamp(plane.hull / 100, 0, 1),
    plane.hull < 35 ? '#ff6a55' : '#8fe8a8', 'HULL');
  label(ctx, `${Math.round(plane.throttle * 100)}%`, xs[4], baseY + 26, 15, '#fff3d0', 'center', 800);
}

function bar(ctx, x, y, w, h, t, colour, name) {
  ctx.fillStyle = 'rgba(255,240,210,0.16)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 4); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(4, w * clamp(t, 0, 1)), h, 4); ctx.fill();
  label(ctx, name, x + 4, y + h - 3.5, 10.5, '#2c2138', 'left', 800);
}

function drawMinimap(ctx, state) {
  const x = W - 218, y = 88, w = 196, h = 196;
  panel(ctx, x, y, w, h);
  label(ctx, 'ARCHIPELAGO', x + w / 2, y + 22, 13.5, '#ffbe78');
  const mapX = (wx) => x + w / 2 + wx * 0.0165;
  const mapY = (wz) => y + h - 16 - wz * 0.0165;
  // Islands as soft blobs (positions mirror world.js roughly for the map)
  const blobs = [[0, 0, 17], [-1500, 900, 19], [1400, 1500, 17], [-700, 2900, 22],
    [1700, 3400, 19], [100, 4600, 24], [-2100, 4700, 18], [2300, 5600, 21],
    [-400, 6600, 20], [1200, 7600, 23]];
  ctx.fillStyle = 'rgba(116,180,110,0.75)';
  for (const [bx, bz, br] of blobs) {
    const px = mapX(bx), py = mapY(bz);
    if (py < y + 28 || py > y + h - 6) continue;
    ctx.beginPath(); ctx.ellipse(px, py, br, br * 0.78, 0.4, 0, Math.PI * 2); ctx.fill();
  }
  // Runway tick and lighthouse star
  ctx.strokeStyle = '#fff3d0'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(mapX(0), mapY(-260)); ctx.lineTo(mapX(0), mapY(260)); ctx.stroke();
  label(ctx, '⌂', mapX(0) + 13, mapY(0) + 5, 15, '#ffe9b0');
  // Rings
  for (const ring of state.rings) {
    const px = mapX(ring.x), py = mapY(ring.z);
    if (py < y + 30) continue;
    ctx.strokeStyle = ring.taken ? 'rgba(140,230,180,0.85)'
      : ring === state.nextRing ? '#ffd24d' : 'rgba(255,196,92,0.6)';
    ctx.lineWidth = ring === state.nextRing ? 3 : 2;
    ctx.beginPath(); ctx.arc(px, py, ring === state.nextRing ? 7 : 5, 0, Math.PI * 2); ctx.stroke();
  }
  // The plane, as a heading arrow
  const px = clamp(mapX(state.plane.x), x + 10, x + w - 10);
  const py = clamp(mapY(state.plane.z), y + 34, y + h - 10);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.plane.heading);
  ctx.fillStyle = '#ff8a5c';
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6.5, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawObjective(ctx, state) {
  const x = W - 218, y = 298;
  panel(ctx, x, y, 196, 128);
  label(ctx, 'SCORE', x + 16, y + 26, 13.5, '#ffbe78', 'left');
  label(ctx, state.score.toLocaleString('en-US'), x + 180, y + 32, 30, '#fff6dc', 'right', 800);
  label(ctx, `◎ Rings  ${state.ringsTaken}/${state.rings.length}`, x + 16, y + 62, 17, '#ffe9b0', 'left');
  label(ctx, `🏮 Lanterns  ${state.lanternsTaken}`, x + 16, y + 88, 17, '#ffd9a0', 'left');
  const mins = Math.floor(state.elapsed / 60), secs = Math.floor(state.elapsed % 60);
  label(ctx, `⏱ ${mins}:${String(secs).padStart(2, '0')}`, x + 16, y + 114, 17, '#e8cfa0', 'left');
  if (state.combo > 1) label(ctx, `COMBO ×${state.combo}`, x + 180, y + 114, 16, '#ffd24d', 'right', 800);

  // Pointer to the objective, top-centre under the compass
  const target = state.nextRing || (state.phase === 'return' ? { x: WORLD.runway.x, z: WORLD.runway.z - 500 } : null);
  if (target && state.screen === 'fly') {
    const dx = target.x - state.plane.x, dz = target.z - state.plane.z;
    const dist = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz);
    let rel = bearing - state.plane.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const cx = W / 2, cy = 112;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rel);
    ctx.fillStyle = '#ffd24d';
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(10, 9); ctx.lineTo(0, 3); ctx.lineTo(-10, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    const what = state.nextRing ? `RING ${state.nextRing.index + 1}` : 'HOME RUNWAY';
    label(ctx, `${what} · ${dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'}`,
      cx, cy + 38, 16.5, '#fff3d0', 'center', 800);
  }
}

function drawBanner(ctx, banner) {
  const t = clamp(banner.life / banner.maxLife, 0, 1);
  ctx.globalAlpha = Math.min(1, t * 2.2);
  panel(ctx, W / 2 - 300, 168, 600, 62, 16);
  label(ctx, banner.text, W / 2, 208, 27, '#fff3d0', 'center', 800);
  ctx.globalAlpha = 1;
}

function drawWarnings(ctx, state) {
  const plane = state.plane;
  const notes = [];
  if (plane.stalled) notes.push(['STALL — PUSH THE NOSE DOWN', '#ff7a5c']);
  else if (plane.fuel <= 0) notes.push(['OUT OF FUEL — GLIDE FOR THE STRIP', '#ff7a5c']);
  else if (plane.fuel < 16) notes.push(['LOW FUEL — LANTERNS TOP YOU UP', '#ffb35c']);
  if (plane.hull < 35 && plane.hull > 0) notes.push(['HULL CRITICAL', '#ff7a5c']);
  notes.forEach(([text, colour], i) => {
    if (Math.floor(state.clock * 2.4) % 2 === 0 || i > 0) {
      label(ctx, text, W / 2, 268 + i * 30, 21, colour, 'center', 800);
    }
  });
  // Controls reminder, fading after the first half minute
  if (state.elapsed < 34 && state.screen === 'fly') {
    ctx.globalAlpha = clamp((34 - state.elapsed) / 8, 0, 0.92);
    panel(ctx, 22, H - 64, 430, 44);
    label(ctx, '←→ bank · ↑↓ pitch · SHIFT throttle · hold mouse to steer · C camera',
      237, H - 36, 15.5, '#f4e6c4');
    ctx.globalAlpha = 1;
  }
}
