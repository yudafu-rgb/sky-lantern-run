// render.js — a hand-rolled 3D projection on Canvas 2D. The archipelago
// is a heightfield mesh shaded for sunset, the sea catches the sun, and
// the little red biplane is drawn as a detailed chase-view sprite with a
// spinning prop and blinking nav lights. A cockpit view swaps the sprite
// for a dashboard frame over the same world.

import { terrainHeight, islandKindAt, WORLD } from './world.js';

const W = 1280, H = 720, FOCAL = 780;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function mix(c1, c2, t) {
  return [Math.round(lerp(c1[0], c2[0], t)), Math.round(lerp(c1[1], c2[1], t)), Math.round(lerp(c1[2], c2[2], t))];
}
function css(c, a = 1) { return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

export class Renderer {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 };
  }

  // World point -> screen point, or null when behind the camera.
  project(x, y, z) {
    const c = this.cam;
    const dx = x - c.x, dy = y - c.y, dz = z - c.z;
    const sinH = Math.sin(c.heading), cosH = Math.cos(c.heading);
    const right = dx * cosH - dz * sinH;
    const fwd = dx * sinH + dz * cosH;
    if (fwd < 4) return null;
    const sinP = Math.sin(c.pitch), cosP = Math.cos(c.pitch);
    const up = dy * cosP - fwd * sinP;
    const depth = dy * sinP + fwd * cosP;
    if (depth < 4) return null;
    let sx = W / 2 + (right / depth) * FOCAL;
    let sy = H / 2 - (up / depth) * FOCAL;
    // Camera roll tilts the whole world around the screen centre.
    if (c.roll) {
      const rx = sx - W / 2, ry = sy - H / 2;
      const cosR = Math.cos(c.roll), sinR = Math.sin(c.roll);
      sx = W / 2 + rx * cosR - ry * sinR;
      sy = H / 2 + rx * sinR + ry * cosR;
    }
    return { x: sx, y: sy, depth, scale: FOCAL / depth };
  }

  draw(state) {
    const { plane, clock, camera } = state;
    const ctx = this.ctx;
    const chase = camera === 'chase';
    const back = chase ? 30 : 2, rise = chase ? 10.5 : 3.4;
    const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
    // The camera trails with a little lag in heading so turns feel flown.
    this.cam.heading += angDiff(plane.heading, this.cam.heading) * 0.16;
    this.cam.pitch += (plane.pitch * 0.62 - this.cam.pitch) * 0.14;
    this.cam.roll += (-plane.roll * 0.42 - this.cam.roll) * 0.12;
    this.cam.x = plane.x - fx * back;
    this.cam.y = plane.y + rise;
    this.cam.z = plane.z - fz * back;

    this.drawSky(state);
    this.drawTerrain(state);
    this.drawRunway(state);
    this.drawProps(state);
    this.drawLighthouse(state);
    this.drawRings(state);
    this.drawLanterns(state);
    this.drawClouds(state);
    this.drawParticles(state);
    if (chase) this.drawPlane(state); else this.drawCockpit(state);
    this.drawPopups(state);
    // Warm vignette to seat the sunset.
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(40,10,40,0)');
    vg.addColorStop(1, 'rgba(30,8,38,0.34)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    void clock;
  }

  drawSky(state) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#2c1e5e');
    grad.addColorStop(0.34, '#6d2a6e');
    grad.addColorStop(0.52, '#c94f5e');
    grad.addColorStop(0.63, '#f28a4b');
    grad.addColorStop(0.7, '#ffc46b');
    grad.addColorStop(1, '#7a3a56');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

    // The sun sits low in the west-northwest; its screen place follows
    // the heading so turning away really turns away from the light.
    const sunAz = -0.72; // radians relative to north
    const rel = angDiff(sunAz, this.cam.heading);
    const horizonY = H / 2 + Math.tan(this.cam.pitch) * FOCAL * 0.9 + this.cam.y * 0.012;
    if (Math.abs(rel) < 1.25) {
      const sx = W / 2 + Math.tan(rel) * FOCAL;
      const sy = horizonY - 46;
      const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 330);
      glow.addColorStop(0, 'rgba(255,214,140,0.95)');
      glow.addColorStop(0.18, 'rgba(255,160,90,0.55)');
      glow.addColorStop(1, 'rgba(255,120,90,0)');
      ctx.fillStyle = glow; ctx.fillRect(sx - 340, sy - 340, 680, 680);
      ctx.fillStyle = '#ffe9b0';
      ctx.beginPath(); ctx.arc(sx, sy, 40, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff6d8';
      ctx.beginPath(); ctx.arc(sx, sy, 31, 0, Math.PI * 2); ctx.fill();
      this.sunScreen = { x: sx, y: sy };
    } else this.sunScreen = null;

    // Early stars up high, and a few birds heading home.
    ctx.fillStyle = 'rgba(255,240,220,0.75)';
    for (let i = 0; i < 70; i++) {
      const sx = ((i * 173.3 + this.cam.heading * -420) % W + W) % W;
      const sy = (i * 61.7) % 190;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(state.clock * 0.7 + i));
      ctx.globalAlpha = tw * (1 - sy / 230);
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(43,20,52,0.8)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const bx = ((i * 211 + state.clock * (14 + i * 2)) % (W + 160)) - 80;
      const by = 120 + (i % 3) * 34 + Math.sin(state.clock * 1.3 + i * 2) * 6;
      const flap = Math.sin(state.clock * 7 + i * 1.7) * 5;
      ctx.beginPath();
      ctx.moveTo(bx - 11, by - flap); ctx.quadraticCurveTo(bx - 4, by + 3, bx, by);
      ctx.quadraticCurveTo(bx + 4, by + 3, bx + 11, by - flap);
      ctx.stroke();
    }
  }

  terrainColour(x, z, h, slope) {
    const kind = islandKindAt(x, z);
    let c;
    if (h < 2.4) {
      // Sea: deep violet-blue far out, molten near the sun path.
      const depthT = clamp(-h / 26, 0, 1);
      c = mix([64, 92, 140], [38, 48, 96], depthT);
      const sparkle = Math.sin(x * 0.35 + z * 0.21 + this.clockNow * 2.2) * Math.sin(z * 0.5 - x * 0.13);
      if (sparkle > 0.93) c = mix(c, [255, 190, 110], 0.38);
    } else if (h < 5.5) c = [238, 199, 143];                    // pale sand shore
    else if (kind === 'mesa') c = mix([196, 110, 72], [232, 160, 104], clamp(h / 260, 0, 1));
    else if (kind === 'dune') c = mix([232, 188, 128], [248, 220, 168], clamp(h / 160, 0, 1));
    else if (kind === 'peak' && h > 250) c = mix([122, 96, 128], [246, 226, 214], clamp((h - 250) / 150, 0, 1));
    else c = mix([74, 138, 82], [46, 96, 66], clamp(h / 230, 0, 1)); // green hills
    // Sunset raking light: slopes facing the west glow, east slopes cool.
    const shade = clamp(0.82 + slope * 1.5, 0.55, 1.22);
    return [clamp(c[0] * shade * 1.06, 0, 255), clamp(c[1] * shade, 0, 255), clamp(c[2] * shade * 0.92, 0, 255)];
  }

  drawTerrain(state) {
    const ctx = this.ctx;
    this.clockNow = state.clock;
    const plane = state.plane;
    const step = 54, span = 1620;
    const cx = Math.round(plane.x / step) * step;
    const cz = Math.round(plane.z / step) * step;
    const quads = [];
    for (let gx = -span; gx < span; gx += step) {
      for (let gz = -span; gz < span; gz += step) {
        const x = cx + gx, z = cz + gz;
        const corners = [
          [x, z], [x + step, z], [x + step, z + step], [x, z + step],
        ].map(([px, pz]) => {
          const h = terrainHeight(px, pz);
          return { px, pz, h, s: this.project(px, Math.max(h, -1.5), pz) };
        });
        if (corners.some((c) => !c.s)) continue;
        const depth = corners.reduce((a, c) => a + c.s.depth, 0) / 4;
        if (depth > 2600) continue;
        // Cheap off-screen cull.
        if (corners.every((c) => c.s.x < -80 || c.s.x > W + 80 || c.s.y < -80 || c.s.y > H + 80)) continue;
        const hMid = corners.reduce((a, c) => a + c.h, 0) / 4;
        const slope = (corners[1].h + corners[2].h - corners[0].h - corners[3].h) / (step * 2);
        quads.push({ corners, depth, hMid, x: x + step / 2, z: z + step / 2, slope });
      }
    }
    quads.sort((a, b) => b.depth - a.depth);
    for (const q of quads) {
      // Distance haze melts the far islands into the sunset.
      const haze = clamp((q.depth - 700) / 1900, 0, 0.72);
      let col = this.terrainColour(q.x, q.z, q.hMid, q.slope);
      const jitter = 0.965 + 0.055 * Math.abs(Math.sin(q.x * 12.9898 + q.z * 78.233));
      col = col.map((v) => clamp(v * jitter, 0, 255));
      col = mix(col, [214, 130, 110], haze);
      ctx.fillStyle = css(col);
      ctx.beginPath();
      q.corners.forEach((c, i) => i ? ctx.lineTo(c.s.x, c.s.y) : ctx.moveTo(c.s.x, c.s.y));
      ctx.closePath(); ctx.fill();
    }
  }

  drawRunway(state) {
    const ctx = this.ctx, rw = WORLD.runway;
    const hw = rw.width / 2, hl = rw.length / 2;
    const quad = (pts, fill) => {
      const ps = pts.map(([x, z]) => this.project(x, rw.elev + 0.6, z));
      if (ps.some((p) => !p)) return;
      ctx.fillStyle = fill; ctx.beginPath();
      ps.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath(); ctx.fill();
    };
    quad([[rw.x - hw - 9, rw.z - hl - 14], [rw.x + hw + 9, rw.z - hl - 14],
          [rw.x + hw + 9, rw.z + hl + 14], [rw.x - hw - 9, rw.z + hl + 14]], '#8a6a58');
    quad([[rw.x - hw, rw.z - hl], [rw.x + hw, rw.z - hl],
          [rw.x + hw, rw.z + hl], [rw.x - hw, rw.z + hl]], '#3d3a4a');
    // Centreline dashes and threshold piano keys.
    for (let z = -hl + 36; z < hl - 30; z += 52) {
      quad([[rw.x - 1.6, rw.z + z], [rw.x + 1.6, rw.z + z],
            [rw.x + 1.6, rw.z + z + 26], [rw.x - 1.6, rw.z + z + 26]], '#f4ead2');
    }
    for (let i = -2; i <= 2; i++) {
      quad([[rw.x + i * 8 - 2.4, rw.z - hl + 6], [rw.x + i * 8 + 2.4, rw.z - hl + 6],
            [rw.x + i * 8 + 2.4, rw.z - hl + 34], [rw.x + i * 8 - 2.4, rw.z - hl + 34]], '#f4ead2');
    }
    // Edge lights, lit amber for the dusk arrival.
    for (let z = -hl; z <= hl; z += 58) {
      for (const side of [-1, 1]) {
        const p = this.project(rw.x + side * (hw + 5), rw.elev + 2.2, rw.z + z);
        if (!p || p.depth > 2400) continue;
        const r = clamp(2.6 * p.scale, 1.4, 7);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.2);
        g.addColorStop(0, 'rgba(255,214,130,0.95)');
        g.addColorStop(1, 'rgba(255,170,70,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    void state;
  }

  drawProps(state) {
    const ctx = this.ctx;
    const items = [];
    for (const prop of state.props) {
      const p = this.project(prop.x, prop.y, prop.z);
      if (!p || p.depth > 1750 || p.x < -60 || p.x > W + 60 || p.y < -60 || p.y > H + 60) continue;
      items.push({ prop, p });
    }
    items.sort((a, b) => b.p.depth - a.p.depth);
    for (const { prop, p } of items) {
      const s = prop.size * p.scale;
      if (s < 2.2) continue;
      if (prop.kind === 'pine') {
        ctx.fillStyle = '#4a3226';
        ctx.fillRect(p.x - s * 0.05, p.y - s * 0.32, s * 0.1, s * 0.32);
        for (let tier = 0; tier < 3; tier++) {
          const wdt = s * (0.62 - tier * 0.16), base = p.y - s * (0.24 + tier * 0.3);
          ctx.fillStyle = tier % 2 ? '#2e6b4a' : '#357a52';
          ctx.beginPath();
          ctx.moveTo(p.x - wdt / 2, base); ctx.lineTo(p.x + wdt / 2, base);
          ctx.lineTo(p.x, base - s * 0.52); ctx.closePath(); ctx.fill();
        }
      } else {
        const wdt = s * 1.15, hgt = s * 0.72;
        ctx.fillStyle = '#f2e3c8';
        ctx.fillRect(p.x - wdt / 2, p.y - hgt, wdt, hgt);
        ctx.fillStyle = '#b6503f';
        ctx.beginPath();
        ctx.moveTo(p.x - wdt * 0.62, p.y - hgt); ctx.lineTo(p.x + wdt * 0.62, p.y - hgt);
        ctx.lineTo(p.x, p.y - hgt - s * 0.5); ctx.closePath(); ctx.fill();
        // Windows already lit for the evening.
        ctx.fillStyle = '#ffd98a';
        const ww = Math.max(1.6, s * 0.14);
        ctx.fillRect(p.x - wdt * 0.3, p.y - hgt * 0.66, ww, ww * 1.25);
        ctx.fillRect(p.x + wdt * 0.16, p.y - hgt * 0.66, ww, ww * 1.25);
      }
    }
  }

  drawLighthouse(state) {
    const ctx = this.ctx, lh = WORLD.lighthouse;
    const baseY = Math.max(terrainHeight(lh.x, lh.z), 2);
    const base = this.project(lh.x, baseY, lh.z);
    if (!base || base.depth > 3000) return;
    const top = this.project(lh.x, baseY + 74, lh.z);
    if (!top) return;
    const wdt = clamp(9 * base.scale, 3, 46);
    // Rotating beam first, so the tower stands in front of it.
    const ang = state.clock * 0.55;
    const tip = this.project(lh.x + Math.sin(ang) * 620, baseY + 66, lh.z + Math.cos(ang) * 620);
    if (tip) {
      const grad = ctx.createLinearGradient(top.x, top.y, tip.x, tip.y);
      grad.addColorStop(0, 'rgba(255,232,160,0.5)');
      grad.addColorStop(1, 'rgba(255,232,160,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(tip.x, tip.y - 26 * tip.scale);
      ctx.lineTo(tip.x, tip.y + 26 * tip.scale);
      ctx.closePath(); ctx.fill();
    }
    for (let i = 0; i < 5; i++) {
      const y0 = lerp(base.y, top.y, i / 5), y1 = lerp(base.y, top.y, (i + 1) / 5);
      const w0 = wdt * (1 - i * 0.09), w1 = wdt * (1 - (i + 1) * 0.09);
      ctx.fillStyle = i % 2 ? '#f6ead6' : '#c94f4f';
      ctx.beginPath();
      ctx.moveTo(base.x - w0 / 2, y0); ctx.lineTo(base.x + w0 / 2, y0);
      ctx.lineTo(base.x + w1 / 2, y1); ctx.lineTo(base.x - w1 / 2, y1);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#33304a';
    ctx.fillRect(top.x - wdt * 0.34, top.y - wdt * 0.3, wdt * 0.68, wdt * 0.34);
    const lampR = clamp(5.5 * base.scale, 2, 15);
    const glow = ctx.createRadialGradient(top.x, top.y - wdt * 0.12, 0, top.x, top.y - wdt * 0.12, lampR * 4);
    glow.addColorStop(0, 'rgba(255,240,190,1)');
    glow.addColorStop(0.3, 'rgba(255,205,110,0.65)');
    glow.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(top.x, top.y - wdt * 0.12, lampR * 4, 0, Math.PI * 2); ctx.fill();
  }

  drawRings(state) {
    const ctx = this.ctx;
    const sorted = [...state.rings].sort((a, b) =>
      Math.hypot(b.x - state.plane.x, b.z - state.plane.z) -
      Math.hypot(a.x - state.plane.x, a.z - state.plane.z));
    for (const ring of sorted) {
      const isNext = state.nextRing === ring;
      const pulse = 1 + Math.sin(state.clock * 3 + ring.pulse) * (isNext ? 0.045 : 0.015);
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const p = this.project(
          ring.x + Math.cos(a) * ring.r * pulse,
          ring.y + Math.sin(a) * ring.r * pulse,
          ring.z);
        if (!p) { pts.length = 0; break; }
        pts.push(p);
      }
      if (!pts.length) continue;
      const centre = this.project(ring.x, ring.y, ring.z);
      const depth = centre ? centre.depth : 9999;
      if (depth > 3400) continue;
      // A pillar of light marks the next ring from far away.
      if (isNext && centre) {
        const foot = this.project(ring.x, Math.max(terrainHeight(ring.x, ring.z), 0), ring.z);
        if (foot) {
          const grad = ctx.createLinearGradient(0, centre.y, 0, foot.y);
          grad.addColorStop(0, 'rgba(255,205,90,0.34)');
          grad.addColorStop(1, 'rgba(255,205,90,0)');
          ctx.fillStyle = grad;
          const wdt = clamp(ring.r * centre.scale * 0.5, 3, 90);
          ctx.fillRect(centre.x - wdt / 2, centre.y, wdt, foot.y - centre.y);
        }
      }
      const width = clamp(3.4 * (centre ? centre.scale : 1), 1.6, 17);
      const trace = () => {
        ctx.beginPath();
        pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
        ctx.closePath();
      };
      ctx.lineJoin = 'round';
      if (!ring.taken) {
        ctx.strokeStyle = isNext ? 'rgba(255,190,70,0.4)' : 'rgba(255,190,70,0.18)';
        ctx.lineWidth = width * 3.1; trace(); ctx.stroke();
      }
      ctx.strokeStyle = ring.taken ? 'rgba(150,220,190,0.55)'
        : isNext ? '#ffd24d' : 'rgba(255,196,92,0.82)';
      ctx.lineWidth = width; trace(); ctx.stroke();
      // Lanterns studded around the rim.
      if (!ring.taken && depth < 1500) {
        for (let i = 0; i < 12; i++) {
          const p = pts[Math.floor(i * 40 / 12)];
          const r = clamp(2.2 * p.scale, 1.2, 8);
          ctx.fillStyle = '#fff0bc';
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
        }
      }
      if (isNext && centre && depth < 2600) {
        ctx.fillStyle = 'rgba(255,240,200,0.95)';
        ctx.font = `700 ${clamp(15 * centre.scale, 12, 30)}px "Trebuchet MS",sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(`RING ${ring.index + 1}`, centre.x, centre.y - ring.r * centre.scale - 14);
      }
    }
  }

  drawLanterns(state) {
    const ctx = this.ctx;
    for (const lan of state.lanterns) {
      if (lan.taken) continue;
      const bobY = lan.y + Math.sin(state.clock * 0.9 + lan.bob) * 4;
      const p = this.project(lan.x, bobY, lan.z);
      if (!p || p.depth > 2200 || p.x < -40 || p.x > W + 40 || p.y < -40 || p.y > H + 40) continue;
      const s = clamp(7.5 * p.scale, 2, 30);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, s * 3.4);
      glow.addColorStop(0, 'rgba(255,196,96,0.75)');
      glow.addColorStop(1, 'rgba(255,160,70,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(p.x, p.y, s * 3.4, 0, Math.PI * 2); ctx.fill();
      // Paper shade: a warm rounded lantern with a darker cap.
      const body = ctx.createLinearGradient(p.x, p.y - s, p.x, p.y + s);
      body.addColorStop(0, '#ffe6ae'); body.addColorStop(0.55, '#ffb35c'); body.addColorStop(1, '#f07f3e');
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, s * 0.72, s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(150,70,30,0.5)'; ctx.lineWidth = Math.max(1, s * 0.07);
      for (const k of [-0.42, 0, 0.42]) {
        ctx.beginPath(); ctx.ellipse(p.x, p.y, s * Math.abs(k) + s * 0.12, s * 0.97, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = '#8a4a26';
      ctx.fillRect(p.x - s * 0.3, p.y - s * 1.14, s * 0.6, s * 0.2);
    }
  }

  drawClouds(state) {
    const ctx = this.ctx;
    const items = [];
    for (const cloud of state.clouds) {
      const x = cloud.x + Math.sin(state.clock * 0.02 + cloud.z) * 30 + state.clock * cloud.drift % 400;
      const p = this.project(x, cloud.y, cloud.z);
      if (!p || p.depth > 5200) continue;
      items.push({ cloud, p });
    }
    items.sort((a, b) => b.p.depth - a.p.depth);
    for (const { cloud, p } of items) {
      const s = cloud.scale * p.scale;
      if (s < 14) continue;
      const puffs = [[0, 0, 1], [-0.55, 0.14, 0.72], [0.55, 0.12, 0.78], [-0.25, -0.2, 0.66], [0.3, -0.16, 0.6]];
      for (const [ox, oy, k] of puffs) {
        const cxp = p.x + ox * s, cyp = p.y + oy * s * 0.4;
        const g = ctx.createRadialGradient(cxp, cyp - s * 0.1, 2, cxp, cyp, s * 0.52 * k);
        g.addColorStop(0, 'rgba(255,214,196,0.6)');
        g.addColorStop(0.65, 'rgba(238,150,160,0.34)');
        g.addColorStop(1, 'rgba(200,110,150,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(cxp, cyp, s * 0.52 * k, s * 0.3 * k, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  drawParticles(state) {
    const ctx = this.ctx;
    for (const pt of state.particles) {
      const p = this.project(pt.x, pt.y, pt.z);
      if (!p) continue;
      const r = clamp(pt.size * p.scale, 1, 22) * (pt.life / pt.maxLife);
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1) * 0.9;
      ctx.fillStyle = pt.colour;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.8, r), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // The biplane, seen from behind and above: cream wings with red tips,
  // a teal fuselage, spinning prop disc and lit nav lights.
  drawPlane(state) {
    const ctx = this.ctx, plane = state.plane;
    const bob = Math.sin(state.clock * 2.1) * 3;
    const cx = W / 2, cy = H * 0.62 + bob - plane.pitch * 46;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(plane.roll * 0.88);
    const S = 1.55; // sprite scale: big and readable in a thumbnail
    ctx.scale(S, S);

    // Soft shadow blob is skipped in the air; instead a warm rim light.
    // Lower wing
    wing(ctx, 0, 26, 196, 26, '#e8d9b8', '#c94f4f');
    // Fuselage
    const body = ctx.createLinearGradient(0, -58, 0, 74);
    body.addColorStop(0, '#2e8b8b'); body.addColorStop(0.5, '#1f6f74'); body.addColorStop(1, '#174f57');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -62);
    ctx.bezierCurveTo(17, -48, 19, -8, 13, 34);
    ctx.bezierCurveTo(9, 58, 5, 72, 0, 76);
    ctx.bezierCurveTo(-5, 72, -9, 58, -13, 34);
    ctx.bezierCurveTo(-19, -8, -17, -48, 0, -62);
    ctx.fill();
    // Cream cheatline and roundel
    ctx.fillStyle = '#f4e6c4';
    ctx.fillRect(-13.5, 6, 27, 7);
    ctx.fillStyle = '#ffd24d';
    ctx.beginPath(); ctx.arc(0, 30, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c94f4f';
    ctx.beginPath(); ctx.arc(0, 30, 4.6, 0, Math.PI * 2); ctx.fill();
    // Tailplane and fin
    wing(ctx, 0, 66, 92, 17, '#e8d9b8', '#c94f4f');
    ctx.fillStyle = '#c94f4f';
    ctx.beginPath();
    ctx.moveTo(0, 38); ctx.lineTo(4.5, 74); ctx.lineTo(-4.5, 74); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd24d';
    ctx.beginPath(); ctx.arc(0, 60, 4.4, 0, Math.PI * 2); ctx.fill();
    // Upper wing on struts, ahead of the cockpit
    ctx.strokeStyle = 'rgba(70,44,30,0.85)'; ctx.lineWidth = 3;
    for (const sx of [-58, -20, 20, 58]) {
      ctx.beginPath(); ctx.moveTo(sx * 0.82, 24); ctx.lineTo(sx, -16); ctx.stroke();
    }
    wing(ctx, 0, -24, 224, 30, '#f2e3c0', '#c94f4f');
    // Cockpit with a pilot scarf streaming
    ctx.fillStyle = '#26304a';
    ctx.beginPath(); ctx.ellipse(0, 2, 12.5, 19, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8fd0dd';
    ctx.beginPath(); ctx.ellipse(-3.5, -6, 5, 9, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8b48c';
    ctx.beginPath(); ctx.arc(0, 10, 7.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a4a2a';
    ctx.beginPath(); ctx.arc(0, 7.5, 7.4, Math.PI, Math.PI * 2); ctx.fill();
    const scarfWave = Math.sin(state.clock * 9) * 5;
    ctx.strokeStyle = '#ffd24d'; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(4, 15);
    ctx.quadraticCurveTo(16, 30 + scarfWave, 10, 48 + scarfWave * 1.6);
    ctx.stroke();
    // Engine cowling and prop disc
    ctx.fillStyle = '#8a3b34';
    ctx.beginPath(); ctx.ellipse(0, -56, 15, 12, 0, 0, Math.PI * 2); ctx.fill();
    const propR = 47;
    const disc = ctx.createRadialGradient(0, -62, 4, 0, -62, propR);
    disc.addColorStop(0, 'rgba(240,230,210,0.05)');
    disc.addColorStop(0.82, 'rgba(240,230,210,0.13)');
    disc.addColorStop(0.97, 'rgba(255,240,210,0.16)');
    disc.addColorStop(1, 'rgba(255,240,210,0)');
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.ellipse(0, -62, propR, propR * 0.94, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,58,36,0.75)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    const pa = plane.propPhase;
    ctx.beginPath();
    ctx.moveTo(Math.cos(pa) * -propR * 0.92, -62 + Math.sin(pa) * -propR * 0.86);
    ctx.lineTo(Math.cos(pa) * propR * 0.92, -62 + Math.sin(pa) * propR * 0.86);
    ctx.stroke();
    ctx.fillStyle = '#ffd24d';
    ctx.beginPath(); ctx.arc(0, -62, 6.5, 0, Math.PI * 2); ctx.fill();
    // Nav lights: red left, green right, white tail strobe
    const blink = (state.clock % 1.2) < 0.12;
    navLight(ctx, -112, -24, '#ff5a4e', blink ? 1 : 0.55);
    navLight(ctx, 112, -24, '#57e88a', blink ? 1 : 0.55);
    navLight(ctx, 0, 76, '#ffffff', blink ? 1 : 0.25);
    // Landing gear
    ctx.strokeStyle = '#3a2c22'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-12, 34); ctx.lineTo(-26, 56); ctx.moveTo(12, 34); ctx.lineTo(26, 56); ctx.stroke();
    ctx.fillStyle = '#2c2c34';
    ctx.beginPath(); ctx.ellipse(-28, 59, 7, 10, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(28, 59, 7, 10, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawCockpit(state) {
    const ctx = this.ctx, plane = state.plane;
    // Nose and prop ahead, dashboard below, wing roots at the edges.
    ctx.fillStyle = '#1f6f74';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 66, H * 0.8); ctx.lineTo(W / 2 + 66, H * 0.8);
    ctx.lineTo(W / 2 + 26, H * 0.66); ctx.lineTo(W / 2 - 26, H * 0.66);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a3b34';
    ctx.beginPath(); ctx.ellipse(W / 2, H * 0.66, 34, 15, 0, 0, Math.PI * 2); ctx.fill();
    const pa = plane.propPhase;
    ctx.strokeStyle = 'rgba(90,58,36,0.65)'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W / 2 - Math.cos(pa) * 128, H * 0.66 - Math.sin(pa) * 118);
    ctx.lineTo(W / 2 + Math.cos(pa) * 128, H * 0.66 + Math.sin(pa) * 118);
    ctx.stroke();
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#e8d9b8';
      ctx.beginPath();
      ctx.moveTo(side < 0 ? 0 : W, H * 0.72);
      ctx.lineTo(W / 2 + side * 150, H * 0.8);
      ctx.lineTo(W / 2 + side * 150, H * 0.88);
      ctx.lineTo(side < 0 ? 0 : W, H * 0.9);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c94f4f';
      ctx.fillRect(side < 0 ? 0 : W - 120, H * 0.72, 120, H * 0.18);
    }
    // Windscreen frame
    ctx.strokeStyle = 'rgba(38,30,44,0.92)'; ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.moveTo(46, H); ctx.lineTo(150, 120); ctx.quadraticCurveTo(W / 2, 26, W - 150, 120);
    ctx.lineTo(W - 46, H); ctx.stroke();
    // Dashboard slab (gauges are drawn by the HUD on top of it)
    const dash = ctx.createLinearGradient(0, H * 0.8, 0, H);
    dash.addColorStop(0, '#3c3448'); dash.addColorStop(1, '#241e30');
    ctx.fillStyle = dash;
    ctx.beginPath();
    ctx.moveTo(90, H); ctx.lineTo(150, H * 0.815);
    ctx.quadraticCurveTo(W / 2, H * 0.755, W - 150, H * 0.815);
    ctx.lineTo(W - 90, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,120,0.5)'; ctx.lineWidth = 2.5; ctx.stroke();
  }

  drawPopups(state) {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    for (const pop of state.popups) {
      const t = pop.life / pop.maxLife;
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.font = `800 ${pop.size}px "Trebuchet MS",sans-serif`;
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(60,24,40,0.75)';
      const y = pop.y - (1 - t) * 64;
      ctx.strokeText(pop.text, pop.x, y);
      ctx.fillStyle = pop.colour;
      ctx.fillText(pop.text, pop.x, y);
    }
    ctx.globalAlpha = 1;
  }
}

function wing(ctx, cx, cy, span, chord, fill, tip) {
  const hs = span / 2;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(cx - hs, cy - chord * 0.32);
  ctx.quadraticCurveTo(cx - hs - 4, cy, cx - hs + 6, cy + chord * 0.42);
  ctx.lineTo(cx + hs - 6, cy + chord * 0.42);
  ctx.quadraticCurveTo(cx + hs + 4, cy, cx + hs, cy - chord * 0.32);
  ctx.quadraticCurveTo(cx, cy - chord * 0.62, cx - hs, cy - chord * 0.32);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = tip;
  ctx.beginPath();
  ctx.moveTo(cx - hs, cy - chord * 0.32);
  ctx.quadraticCurveTo(cx - hs - 4, cy, cx - hs + 6, cy + chord * 0.42);
  ctx.lineTo(cx - hs + span * 0.13, cy + chord * 0.42);
  ctx.lineTo(cx - hs + span * 0.13, cy - chord * 0.44);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + hs, cy - chord * 0.32);
  ctx.quadraticCurveTo(cx + hs + 4, cy, cx + hs - 6, cy + chord * 0.42);
  ctx.lineTo(cx + hs - span * 0.13, cy + chord * 0.42);
  ctx.lineTo(cx + hs - span * 0.13, cy - chord * 0.44);
  ctx.closePath(); ctx.fill();
  // Rib stitching lines
  ctx.strokeStyle = 'rgba(140,105,70,0.35)'; ctx.lineWidth = 1.4;
  for (let i = -4; i <= 4; i++) {
    if (!i) continue;
    ctx.beginPath();
    ctx.moveTo(cx + i * span * 0.1, cy - chord * 0.4);
    ctx.lineTo(cx + i * span * 0.1, cy + chord * 0.4);
    ctx.stroke();
  }
}

function navLight(ctx, x, y, colour, strength) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, 15);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = strength;
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff8e8';
  ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
}

export function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
