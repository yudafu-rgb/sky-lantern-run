// main.js — Sky Lantern Run. Fly the sunset ring course over the
// archipelago, gather sky lanterns for fuel, then bring the little
// biplane home to the island strip before the light (and fuel) runs out.
//
// Screens: title (mission + difficulty) -> flight -> results, with pause.
// Shot mode (?shot=flight|cockpit|title|end) poses the game for the
// maker's screenshots; it is the real game state, frozen mid-sortie.

import { makeRings, makeLanterns, makeClouds, makeProps, WORLD } from './world.js';
import { newPlane, stepFlight, DIFFICULTY } from './flight.js';
import { Renderer } from './render.js';
import { drawHud } from './hud.js';
import { Input } from './input.js';
import { SkyAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const audio = new SkyAudio();
const W = 1280, H = 720;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 7);

const state = {
  screen: 'title',           // title | fly | pause | end
  phase: 'rings',            // rings | return
  camera: 'chase',
  difficulty: 'sunset',
  plane: newPlane(),
  rings: makeRings(),
  lanterns: makeLanterns(seed),
  clouds: makeClouds(seed + 4),
  props: makeProps(),
  particles: [],
  popups: [],
  buttons: [],
  score: 0, ringsTaken: 0, lanternsTaken: 0,
  combo: 0, comboTimer: 0,
  elapsed: 0, clock: 0,
  banner: null,
  ending: null,              // { title, lines, grade }
  best: Number(localStorage.getItem('sky-lantern-best') || 0),
};
state.nextRing = state.rings[0];

function banner(text, seconds = 3.2) {
  state.banner = { text, life: seconds, maxLife: seconds };
}
function popup(text, x, y, colour = '#ffd24d', size = 34) {
  state.popups.push({ text, x, y, colour, size, life: 1.5, maxLife: 1.5 });
}
function burst(x, y, z, colour, count = 26, speed = 26) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.5) * Math.PI;
    state.particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(b) * speed * (0.4 + Math.random()),
      vy: Math.sin(b) * speed * 0.7 + 6,
      vz: Math.sin(a) * Math.cos(b) * speed * (0.4 + Math.random()),
      life: 0.9 + Math.random() * 0.7, maxLife: 1.5,
      size: 2.6 + Math.random() * 3.4, colour,
    });
  }
}

function startSortie() {
  const diff = DIFFICULTY[state.difficulty];
  state.plane = newPlane();
  state.plane.fuel = diff.fuel;
  state.rings = makeRings();
  state.lanterns = makeLanterns(seed);
  state.nextRing = state.rings[0];
  state.phase = 'rings';
  state.score = 0; state.ringsTaken = 0; state.lanternsTaken = 0;
  state.combo = 0; state.comboTimer = 0;
  state.elapsed = 0; state.particles = []; state.popups = [];
  state.ending = null;
  state.screen = 'fly';
  state.camera = 'chase';
  renderer.cam.heading = 0; renderer.cam.pitch = 0; renderer.cam.roll = 0;
  audio.ensure();
  banner('Thread the golden rings — then land at home!', 4);
}

function finishSortie(kind) {
  const diff = DIFFICULTY[state.difficulty];
  let title, lines = [];
  const ringLine = `Rings ${state.ringsTaken}/${state.rings.length} · Lanterns ${state.lanternsTaken}`;
  const timeLine = `Sortie time ${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')} · ${diff.label}`;
  if (kind === 'home') {
    const fuelBonus = Math.round(state.plane.fuel) * 12;
    const hullBonus = Math.round(state.plane.hull) * 8;
    state.score += fuelBonus + hullBonus;
    title = '🏮 HOME BEFORE DARK';
    lines = [ringLine, `Fuel bonus +${fuelBonus} · Hull bonus +${hullBonus}`, timeLine,
      'The harbour lights come on as you taxi in.'];
    audio.fanfare();
  } else if (kind === 'ditched') {
    title = '🌊 A GENTLE DITCHING';
    lines = [ringLine, timeLine, 'The fishing boats will tow her in by lantern light.'];
    audio.crash();
  } else {
    title = '💥 DOWN IN THE DUSK';
    lines = [ringLine, timeLine, 'She will fly again — the islanders are already mending the wing.'];
    audio.crash();
  }
  const grade = state.score >= 9000 ? 'S — Lantern Ace'
    : state.score >= 6500 ? 'A — Sunset Pilot'
    : state.score >= 4200 ? 'B — Harbour Flyer'
    : state.score >= 2200 ? 'C — Dusk Cadet' : 'D — Still Learning the Coast';
  state.ending = { title, lines, grade };
  if (state.score > state.best) {
    state.best = state.score;
    try { localStorage.setItem('sky-lantern-best', String(state.best)); } catch { /* private mode */ }
  }
  state.screen = 'end';
}

function checkRingsAndLanterns() {
  const p = state.plane;
  const ring = state.nextRing;
  if (ring) {
    const d = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
    const throughPlane = Math.abs(p.z - ring.z) < 46
      && Math.hypot(p.x - ring.x, p.y - ring.y) < ring.r * 0.94;
    if (d < ring.r * 0.8 || throughPlane) {
      ring.taken = true;
      state.ringsTaken++;
      state.combo = state.comboTimer > 0 ? state.combo + 1 : 1;
      state.comboTimer = 16;
      const gained = Math.round((500 + state.combo * 120) * DIFFICULTY[state.difficulty].scoreMul);
      state.score += gained;
      burst(ring.x, ring.y, ring.z, '#ffd24d', 34, 30);
      popup(`+${gained}`, W / 2, 300, '#ffd24d', 40);
      audio.ring(state.combo);
      state.nextRing = state.rings.find((r) => !r.taken) || null;
      if (!state.nextRing) {
        state.phase = 'return';
        banner('Course complete — bring her home! 🏠', 4.5);
      } else {
        banner(`Ring ${ring.index + 1} clean! Next ring ahead ◎`, 2.2);
      }
    }
  }
  for (const lan of state.lanterns) {
    if (lan.taken) continue;
    if (Math.hypot(p.x - lan.x, p.y - lan.y, p.z - lan.z) < 34) {
      lan.taken = true;
      state.lanternsTaken++;
      p.fuel = clamp(p.fuel + 9, 0, 100);
      const gained = Math.round(150 * DIFFICULTY[state.difficulty].scoreMul);
      state.score += gained;
      burst(lan.x, lan.y, lan.z, '#ffb35c', 20, 18);
      popup(`🏮 +${gained} · FUEL +9`, W / 2, 356, '#ffb35c', 27);
      audio.lantern();
    }
  }
}

function updateFlight(dt) {
  const diff = DIFFICULTY[state.difficulty];
  state.elapsed += dt;
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) state.combo = 0;
  }
  const event = stepFlight(state.plane, input.controls(), dt, diff, state.clock);
  const p = state.plane;

  // Exhaust puffs and sea spray sell the speed.
  if (Math.random() < dt * 22 && p.throttle > 0.15 && p.fuel > 0) {
    state.particles.push({
      x: p.x - Math.sin(p.heading) * 8, y: p.y - 1, z: p.z - Math.cos(p.heading) * 8,
      vx: (Math.random() - 0.5) * 3, vy: 1.5, vz: (Math.random() - 0.5) * 3,
      life: 0.8, maxLife: 0.8, size: 2.2, colour: 'rgba(240,225,205,0.8)',
    });
  }
  if (p.y < 26 && p.speed > 55) {
    state.particles.push({
      x: p.x + (Math.random() - 0.5) * 16, y: 2, z: p.z + (Math.random() - 0.5) * 16,
      vx: 0, vy: 7 + Math.random() * 6, vz: 0,
      life: 0.7, maxLife: 0.7, size: 3, colour: 'rgba(220,240,255,0.9)',
    });
  }

  if (!p.grounded) checkRingsAndLanterns();

  if (event === 'landed') {
    if (state.phase === 'return') {
      const smoothness = clamp(1 - Math.abs(p.vy) / 8, 0.3, 1);
      const gained = Math.round(1200 * smoothness * diff.scoreMul);
      state.score += gained;
      popup(`TOUCHDOWN +${gained}`, W / 2, 300, '#8fe8a8', 38);
      finishSortie('home');
    } else {
      banner('Down safely — refuelling on the strip. Throttle up to fly on!', 4);
      audio.lantern();
    }
  } else if (event === 'scraped') {
    banner('⚠ Scraped the hillside — hull damaged!', 2.6);
    burst(p.x, p.y, p.z, '#ff9a6a', 22, 22);
    audio.scrape();
  } else if (event === 'ditched') finishSortie('ditched');
  else if (event === 'crashed') {
    burst(p.x, p.y + 4, p.z, '#ff8a5c', 46, 34);
    finishSortie('crashed');
  }

  // Refuel while parked on the home strip.
  if (p.grounded && p.speed < 6) p.fuel = clamp(p.fuel + dt * 7, 0, 100);
  audio.update(p, true);
}

function updateAmbient(dt) {
  // Title / results backdrop: the biplane circles the bay on autopilot.
  const p = state.plane;
  p.heading += dt * 0.055;
  p.roll += ((-0.24) - p.roll) * dt;
  p.pitch += (0.02 - p.pitch) * dt;
  p.speed = 64; p.throttle = 0.6;
  p.x += Math.sin(p.heading) * p.speed * dt;
  p.z += Math.cos(p.heading) * p.speed * dt;
  p.y += Math.sin(state.clock * 0.4) * dt * 3;
  p.propPhase += dt * 42;
  audio.update(p, false);
}

function updateParticles(dt) {
  for (const pt of state.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= dt * 4;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  for (const pop of state.popups) pop.life -= dt;
  state.popups = state.popups.filter((pop) => pop.life > 0);
  if (state.banner) state.banner.life -= dt;
}

// ---------- screens drawn over the live scene ----------

function dim(alpha = 0.34) {
  ctx.fillStyle = `rgba(24,14,40,${alpha})`;
  ctx.fillRect(0, 0, W, H);
}
function text(str, x, y, size, colour = '#fff3d0', weight = 700, align = 'center') {
  ctx.font = `${weight} ${size}px "Trebuchet MS","Segoe UI",sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}
function button(id, x, y, w, h, labelText, opts = {}) {
  const hover = input.mouse.x >= x && input.mouse.x <= x + w
    && input.mouse.y >= y && input.mouse.y <= y + h;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14);
  ctx.fillStyle = opts.selected ? 'rgba(255,178,84,0.92)'
    : hover ? 'rgba(255,214,140,0.9)' : 'rgba(38,28,58,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.85)'; ctx.lineWidth = 2; ctx.stroke();
  text(labelText, x + w / 2, y + h / 2 + (opts.size || 21) * 0.36, opts.size || 21,
    opts.selected || hover ? '#40240f' : '#ffe9b0', 800);
  state.buttons.push({ id, x, y, w, h });
  return hover;
}

function drawTitle() {
  dim(0.44);
  // Lantern dots drifting up the title card
  for (let i = 0; i < 26; i++) {
    const x = (i * 197.3) % W;
    const y = H - ((state.clock * (16 + (i % 5) * 5) + i * 89) % (H + 60)) + 30;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 17);
    g.addColorStop(0, 'rgba(255,205,110,0.9)');
    g.addColorStop(1, 'rgba(255,160,70,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffb35c';
    ctx.beginPath(); ctx.ellipse(x, y, 5.5, 7.5, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save();
  ctx.shadowColor = 'rgba(255,150,60,0.75)'; ctx.shadowBlur = 34;
  text('SKY LANTERN RUN', W / 2, 128, 84, '#fff0c0', 900);
  ctx.restore();
  text('🏮  Thread the golden rings over a sunset archipelago, gather lanterns for fuel,  🏮', W / 2, 172, 21.5, '#ffe0ae');
  text('and bring the little biplane home before dark.', W / 2, 200, 21.5, '#ffe0ae');

  const diffs = Object.entries(DIFFICULTY);
  diffs.forEach(([key, d], i) => {
    button(`diff:${key}`, W / 2 - 330 + i * 226, 238, 206, 58,
      `${d.label}  ×${d.scoreMul}`, { selected: state.difficulty === key, size: 19 });
  });
  text('Cruise: full tank, calm air · Sunset: the intended dusk · Lantern Storm: wind, fumes, double score',
    W / 2, 326, 16.5, '#e8cfa0');

  button('start', W / 2 - 170, 352, 340, 72, '✈  TAKE OFF', { size: 30, selected: true });
  ctx.beginPath(); ctx.roundRect(W / 2 - 470, 446, 940, 168, 16);
  ctx.fillStyle = 'rgba(26,18,44,0.66)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.4)'; ctx.lineWidth = 1.4; ctx.stroke();
  text('← → / A D bank      ↑ ↓ / W S pitch (pull to climb)      SHIFT / CTRL throttle', W / 2, 478, 19, '#fff3d0');
  text('Hold mouse to steer · wheel = throttle · C cockpit/chase · P pause · M mute · R restart', W / 2, 508, 19, '#fff3d0');
  text('Too slow with the nose up and she stalls. Lanterns are fuel. The strip is home.', W / 2, 546, 18, '#ffd9a0');
  if (state.best > 0) text(`Best score ${state.best.toLocaleString('en-US')}`, W / 2, 592, 19, '#ffd24d', 800);
}

function drawEnd() {
  dim(0.42);
  const e = state.ending;
  ctx.beginPath(); ctx.roundRect(W / 2 - 360, 128, 720, 392, 22);
  ctx.fillStyle = 'rgba(30,21,50,0.88)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.8)'; ctx.lineWidth = 2.4; ctx.stroke();
  text(e.title, W / 2, 196, 44, '#fff0c0', 900);
  text(state.score.toLocaleString('en-US'), W / 2, 272, 72, '#ffd24d', 900);
  text('POINTS', W / 2, 302, 16, '#ffbe78', 800);
  e.lines.forEach((line, i) => text(line, W / 2, 346 + i * 32, 20.5, '#ffe9b0'));
  text(e.grade, W / 2, 346 + e.lines.length * 32 + 8, 24, '#8fe8a8', 800);
  button('again', W / 2 - 300, 548, 280, 64, '✈  FLY AGAIN', { size: 24, selected: true });
  button('title', W / 2 + 20, 548, 280, 64, 'TITLE SCREEN', { size: 24 });
}

function drawPause() {
  dim(0.45);
  text('⏸  PAUSED', W / 2, 300, 56, '#fff0c0', 900);
  text('P or ESC to resume · R restart sortie · M mute', W / 2, 352, 21, '#ffe9b0');
  button('resume', W / 2 - 150, 392, 300, 62, 'RESUME', { size: 25, selected: true });
}

function handleButtons() {
  if (!input.tapped('click')) return;
  const { x, y } = input.mouse;
  for (const b of state.buttons) {
    if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
    audio.ensure();
    if (b.id === 'start' || b.id === 'again') startSortie();
    else if (b.id === 'title') { state.screen = 'title'; resetBackdrop(); }
    else if (b.id === 'resume') state.screen = 'fly';
    else if (b.id.startsWith('diff:')) state.difficulty = b.id.slice(5);
    return;
  }
}

function resetBackdrop() {
  state.plane = newPlane();
  Object.assign(state.plane, { x: -1150, y: 310, z: 500, heading: 1.15, roll: -0.24, fuel: 80 });
  state.rings = makeRings();
  state.nextRing = state.rings[0];
  state.score = 0; state.ringsTaken = 0; state.lanternsTaken = 0; state.elapsed = 0;
}

// ---------- screenshot poses (real state, frozen) ----------

function poseForShot(name) {
  resetBackdrop();
  state.clock = 14.25;
  if (name === 'flight') {
    state.screen = 'fly';
    Object.assign(state.plane, {
      x: -428, y: 192, z: 1375, heading: -0.39, pitch: 0.05, roll: -0.3,
      speed: 79, throttle: 0.74, fuel: 71, hull: 100,
    });
    state.rings[0].taken = true;
    state.nextRing = state.rings[1];
    state.ringsTaken = 1; state.lanternsTaken = 3;
    state.score = 1875; state.combo = 2; state.elapsed = 74;
    banner('Ring 1 clean! Next ring ahead ◎', 3);
    burst(-470, 200, 1560, '#ffd24d', 18, 20);
  } else if (name === 'cockpit') {
    state.screen = 'fly';
    state.camera = 'cockpit';
    state.phase = 'return';
    state.rings.forEach((r) => { r.taken = true; });
    state.nextRing = null;
    state.ringsTaken = 8; state.lanternsTaken = 6;
    Object.assign(state.plane, {
      x: 16, y: 76, z: -830, heading: 0.015, pitch: -0.09, roll: 0.05,
      speed: 52, throttle: 0.34, fuel: 38, hull: 91,
    });
    state.score = 6840; state.elapsed = 352;
    banner('Bring her home to the strip! 🏠', 4);
  } else if (name === 'title') {
    state.screen = 'title';
    Object.assign(state.plane, { x: -980, y: 285, z: 820, heading: 0.85, roll: -0.26, fuel: 80 });
    state.best = 6840;
  } else if (name === 'end') {
    state.screen = 'end';
    Object.assign(state.plane, { x: -980, y: 285, z: 820, heading: 0.85, roll: -0.26, fuel: 34, hull: 91 });
    state.score = 7912; state.ringsTaken = 8; state.lanternsTaken = 6; state.elapsed = 371;
    state.ending = {
      title: '🏮 HOME BEFORE DARK',
      lines: ['Rings 8/8 · Lanterns 6', 'Fuel bonus +408 · Hull bonus +728',
        'Sortie time 6:11 · Sunset', 'The harbour lights come on as you taxi in.'],
      grade: 'A — Sunset Pilot',
    };
  }
  renderer.cam.heading = state.plane.heading;
  renderer.cam.pitch = state.plane.pitch * 0.62;
  renderer.cam.roll = -state.plane.roll * 0.42;
}

// ---------- main loop ----------

resetBackdrop();
if (shot) poseForShot(shot);

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (shot) dt = 0; // frozen pose for screenshots
  state.clock += dt;
  state.buttons = [];

  if (!shot) {
    if (input.tapped('m')) { audio.ensure(); banner(audio.toggleMute() ? '🔇 Sound off' : '🔊 Sound on', 1.6); }
    if (state.screen === 'title') {
      updateAmbient(dt);
      if (input.tapped('enter') || input.tapped(' ')) startSortie();
      if (input.tapped('1')) state.difficulty = 'cruise';
      if (input.tapped('2')) state.difficulty = 'sunset';
      if (input.tapped('3')) state.difficulty = 'storm';
    } else if (state.screen === 'fly') {
      if (input.tapped('p') || input.tapped('escape')) state.screen = 'pause';
      else if (input.tapped('c')) {
        state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
        banner(state.camera === 'cockpit' ? '🛩 Cockpit view' : '🛩 Chase view', 1.6);
      } else if (input.tapped('r')) startSortie();
      else updateFlight(dt);
    } else if (state.screen === 'pause') {
      if (input.tapped('p') || input.tapped('escape') || input.tapped('enter')) state.screen = 'fly';
      if (input.tapped('r')) startSortie();
    } else if (state.screen === 'end') {
      updateAmbient(dt);
      if (input.tapped('enter') || input.tapped('r')) startSortie();
    }
    updateParticles(dt);
  }

  renderer.draw(state);
  if (state.screen === 'fly' || state.screen === 'pause') drawHud(ctx, state);
  if (state.screen === 'title') drawTitle();
  if (state.screen === 'end') drawEnd();
  if (state.screen === 'pause') drawPause();
  if (!shot) handleButtons();
  input.endFrame();
}
requestAnimationFrame(frame);
void WORLD;
