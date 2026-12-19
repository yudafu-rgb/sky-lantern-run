// input.js — keyboard and mouse together. Arrows / WASD pitch and bank,
// Shift and Control work the throttle, and holding the mouse button steers
// toward the pointer so the game is flyable with one hand on the mouse.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 640, y: 360, down: false, seen: false };
    this.pressed = new Set(); // one-shot keys, cleared each frame by main

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    const place = (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
      this.mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
      this.mouse.seen = true;
    };
    canvas.addEventListener('mousemove', place);
    canvas.addEventListener('mousedown', (e) => { place(e); this.mouse.down = true; this.pressed.add('click'); });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.pressed.add(e.deltaY < 0 ? 'wheelup' : 'wheeldown');
    }, { passive: false });
  }

  has(...names) { return names.some((n) => this.keys.has(n)); }
  tapped(name) { return this.pressed.has(name); }
  endFrame() { this.pressed.clear(); }

  // Flight controls in [-1, 1]. Mouse steering only while the button is
  // held, so clicking a menu button never yanks the aircraft.
  controls() {
    let pitchIn = 0, rollIn = 0, throttleIn = 0;
    if (this.has('arrowup', 'w')) pitchIn -= 1;    // push: nose down, like a stick
    if (this.has('arrowdown', 's')) pitchIn += 1;  // pull: nose up
    if (this.has('arrowleft', 'a')) rollIn -= 1;
    if (this.has('arrowright', 'd')) rollIn += 1;
    if (this.has('shift')) throttleIn += 1;
    if (this.has('control', 'ctrl')) throttleIn -= 1;
    if (this.tapped('wheelup')) throttleIn += 0.6;
    if (this.tapped('wheeldown')) throttleIn -= 0.6;
    if (this.mouse.down) {
      rollIn += clamp((this.mouse.x - 640) / 330, -1, 1);
      pitchIn += clamp((this.mouse.y - 360) / 260, -1, 1) * -1;
    }
    return {
      pitchIn: clamp(pitchIn, -1, 1),
      rollIn: clamp(rollIn, -1, 1),
      throttleIn: clamp(throttleIn, -1, 1),
    };
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
