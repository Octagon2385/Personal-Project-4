// Runs the table: keeps every glass, stream, drop and panel moving, and draws them each frame.
//
// Panels are ordinary elements marked data-glass. Glasses stand on ordinary elements too, called seats.
// So layout stays in CSS, and this file only follows where things are.
import { GlassLayer, TableLayer, ribbonMesh } from './stage.js';
import { inkPaper } from './ink.js';
import { Spring } from './spring.js';
import { Tumbler } from './tumbler.js';

const SUN = [-0.62, -0.78];
const STEP = 1 / 120;
const SLEEP_AFTER = 45; // seconds without a touch before the light on the table comes to rest
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export const toColour = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// Main buttons are full of rose syrup. It runs out when they cannot be used yet.
const ROSE = [{ colour: toColour('#d3205a'), end: 1 }];

// How each kind of glass panel looks. `tint` is how milky it is.
const LOOKS = {
  button: { bevel: 8, frost: 1, clear: 0.2, bend: 0.55, shade: 0.6, tint: 0.5 },
  bar: { bevel: 8, frost: 1, clear: 0.2, bend: 0.55, shade: 0.55, tint: 0.62 },
  tray: { bevel: 11, frost: 1, clear: 0.1, bend: 0.55, shade: 0.7, tint: 0.58 },
  tube: { bevel: 4, frost: 1, clear: 0.2, bend: 0.7, shade: 0.4, tint: 0.36 },
  lens: { bevel: 22, frost: 0, clear: 1, bend: 1.5, shade: 1, tint: 0.02 },
};

export class World {
  constructor(tableCanvas, glassCanvas) {
    this.canvases = [tableCanvas, glassCanvas];
    this.tumblers = new Map();
    this.streams = [];
    this.drops = [];
    this.ribbons = [];      // extra strips, set by a screen (the straw)
    this.beads = [];        // extra drops that stay put (the dot of the i)
    this.panels = new WeakMap();
    this.night = new Spring(0, 14, 7.5);
    this.slope = 0;         // how far the phone leans, as a slope
    this.time = 40 + Math.random() * 60;
    this.pace = 1;
    this.calm = false;      // reduced motion
    this.paper = null;
    this.paperAlpha = new Spring(0, 130, 23);
    this.paperCanvas = document.createElement('canvas');
    this.inkWanted = false;
    this.last = 0;
    this.lastDrawn = 0;
    this.lastTouched = performance.now();
    this.busyUntil = 0;
    this.slow = 0;
    this.onFrame = new Set();
    this.build();
    this.canvases.forEach((canvas) => this.guard(canvas));
    window.addEventListener('resize', () => this.resize());
    const wake = () => this.wake();
    ['pointerdown', 'pointermove', 'keydown', 'input', 'transitionrun', 'animationstart', 'focusin'].forEach((type) => document.addEventListener(type, wake, { passive: true }));
    document.addEventListener('scroll', wake, { passive: true, capture: true });
    document.addEventListener('visibilitychange', wake);
    this.watchTouches();
    requestAnimationFrame((now) => this.frame(now));
  }

  build() {
    const [table, glass] = this.canvases;
    if (this.taken) return; // the other canvas is still missing
    try {
      this.layers = [new TableLayer(table), new GlassLayer(glass)];
      this.flat = false;
      this.resize();
      this.ink();
    } catch (error) {
      if (this.taken) return;
      console.warn('Drawing without WebGL:', error.message);
      this.layers = null;
      this.flat = true;
    }
    document.documentElement.classList.toggle('flat', this.flat);
  }

  // A phone short of memory may take a drawing away, usually while the app is in the background.
  get taken() { return this.canvases.some((canvas) => canvas.getContext('webgl2')?.isContextLost()); }

  guard(canvas) {
    canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); this.layers = null; this.renewSoon(); });
    canvas.addEventListener('webglcontextrestored', () => this.build());
  }

  // Safari does not always give it back, so after a moment the drawing moves to fresh canvases.
  renewSoon() {
    window.clearTimeout(this.renewal);
    if (document.hidden) { document.addEventListener('visibilitychange', () => this.renewSoon(), { once: true }); return; }
    this.renewal = window.setTimeout(() => {
      if (!this.taken) return;
      this.canvases = this.canvases.map((canvas) => {
        const next = canvas.cloneNode();
        canvas.replaceWith(next);
        this.guard(next);
        return next;
      });
      this.build();
    }, 1500);
  }

  resize() {
    const [table] = this.canvases;
    this.width = table.clientWidth;
    this.height = table.clientHeight;
    this.ratio = Math.min(window.devicePixelRatio || 1, this.ratioLimit || 2);
    if (this.layers) this.layers.forEach((layer) => layer.resize(this.width, this.height, this.ratio));
    this.wake();
  }

  wake(seconds = 1.2) {
    const now = performance.now();
    this.lastTouched = now;
    this.busyUntil = Math.max(this.busyUntil, now + seconds * 1000);
  }

  /* ---------- Paper ---------- */

  // Tells the glass which paper is on the table. `picture` is used as it is; without one the page's words are copied.
  setPaper(element, { picture = null, shadow = 1 } = {}) {
    this.paper = element ? { element, picture, shadow } : null;
    this.paperAlpha.target = element ? 1 : 0;
    if (element) this.paperAlpha.jump(1);
    this.ink();
  }

  ink() {
    this.inkWanted = true;
    this.wake();
  }

  /* ---------- Glasses ---------- */

  glass(id, hex) {
    let tumbler = this.tumblers.get(id);
    if (!tumbler) {
      tumbler = new Tumbler(id, toColour(hex));
      this.tumblers.set(id, tumbler);
    }
    tumbler.wanted = toColour(hex);
    return tumbler;
  }

  remove(id) {
    const tumbler = this.tumblers.get(id);
    if (!tumbler) return;
    tumbler.alpha.target = 0;
    tumbler.leaving = true;
    this.wake();
  }

  // Bumps the two glasses into each other.
  clink(a, b, force = 1) {
    const [ax, ay, ah, height] = a.place();
    const [bx, by] = b.place();
    const way = Math.sign(bx - ax) || 1;
    a.x.speed += way * 260 * force;
    b.x.speed -= way * 260 * force;
    a.knock(way * 3.2 * force);
    b.knock(-way * 3.2 * force);
    const x = (ax + bx) / 2;
    const y = (ay + by) / 2 - height * 0.92;
    this.splash(x, y, a.colour, { count: 5 * force, speed: 260, floor: ay });
    this.splash(x, y, b.colour, { count: 5 * force, speed: 260, floor: by });
    return [x, y, ah];
  }

  /* ---------- Things that fly ---------- */

  // Drops land on whatever the glass stands on: `floor` is how low they can fall.
  splash(x, y, colour, { count = 8, speed = 320, spread = 1, floor = Infinity } = {}) {
    if (this.calm) return;
    for (let i = 0; i < count && this.drops.length < 160; i += 1) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2 * spread;
      const pace = speed * (0.35 + Math.random() * 0.85);
      this.drops.push({
        x: x + (Math.random() - 0.5) * 10, y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace,
        radius: 1.6 + Math.random() * 3.4, colour: [...colour], age: 0, life: (0.42 + Math.random() * 0.4) * Math.min(1, 0.6 + speed / 700), fall: 1500, floor: floor + Math.random() * 7,
      });
    }
    this.wake();
  }

  // Sends drink from a point into a glass, or out of the glass and back to the point.
  // `from` is a function, because the paper may be scrolling meanwhile.
  pour(from, tumbler, { width = 5, hold = 0.16, back = false, delay = 0, arrived = null } = {}) {
    if (this.calm || !this.layers) { if (arrived) arrived(); return; }
    this.streams.push({ from, tumbler, width, hold, back, age: -delay, arrived, colour: tumbler.wanted, wobble: Math.random() * 9 });
    this.wake(2);
  }

  stepStreams(dt) {
    const reach = 0.3;
    this.streams = this.streams.filter((stream) => {
      stream.age += dt;
      if (stream.age < 0) return true;
      const start = stream.from();
      const [x, surface, half] = stream.tumbler.surface();
      const end = stream.back ? [x, surface - 4] : [x + Math.sin(stream.wobble) * half * 0.3, surface + 3];
      const mouth = stream.tumbler.mouth()[1];
      // It hops up a little, then falls. The path stays above the rim until it is over the glass.
      const top = Math.min(start[1], mouth) - 26 - Math.abs(end[0] - start[0]) * 0.10;
      const points = [];
      const widths = [];
      const count = 30;
      for (let i = 0; i < count; i += 1) {
        const u = i / (count - 1);
        const side = 1 - (1 - u) ** 1.9;
        const px = mix(start[0], end[0], side);
        const py = (1 - u) ** 2 * start[1] + 2 * u * (1 - u) * (2 * top - (start[1] + end[1]) / 2) * 0.5 + 2 * u * (1 - u) * 0.5 * (start[1] + (end[1] - start[1]) * 0.3) + u ** 2 * end[1];
        const wave = Math.sin(u * 13 - stream.age * 26 + stream.wobble);
        points.push([px + wave * 0.9 * u, py]);
        widths.push(stream.width * (1 - 0.42 * u) * (1 + 0.14 * wave));
      }
      if (stream.back) { points.reverse(); widths.reverse(); }
      const { mesh, length } = ribbonMesh(points, stream.width, widths);
      const head = clamp((stream.age / reach) ** 1.25, 0, 1);
      const tail = clamp(((stream.age - stream.hold - reach * 0.55) / (reach * 1.1)) ** 1.4 || 0, 0, 1);
      stream.shape = { mesh, length, head: head * length, tail: tail * length, wall: 0, alpha: 1, under: true, bands: [{ colour: stream.colour }], drift: 0 };
      if (head >= 1 && !stream.done) {
        stream.done = true;
        if (stream.arrived) stream.arrived();
      }
      if (head >= 1 && tail < 1 && !stream.back) {
        stream.tumbler.disturb(Math.sin(stream.wobble) * 0.3, 8 * dt * 8);
        if (Math.random() < dt * 26) this.splash(end[0], surface - 2, stream.colour, { count: 1, speed: 190, spread: 0.7, floor: stream.tumbler.place()[1] });
      }
      return tail < 1;
    });
  }

  stepDrops(dt) {
    this.drops = this.drops.filter((drop) => {
      drop.age += dt;
      drop.vy += drop.fall * dt;
      drop.x += drop.vx * dt;
      drop.y += drop.vy * dt;
      if (drop.y > drop.floor && drop.fall) Object.assign(drop, { y: drop.floor, vx: 0, vy: 0, fall: 0, life: Math.min(drop.life, drop.age + 0.16) });
      return drop.age < drop.life;
    });
  }

  /* ---------- Panels ---------- */

  panel(element) {
    let state = this.panels.get(element);
    if (!state) {
      state = { touch: new Spring(0, 260, 26), at: [0, 0], fill: new Spring(0, 34, 9), slosh: new Spring(0, 120, 7), bands: null, other: null };
      this.panels.set(element, state);
    }
    return state;
  }

  watchTouches() {
    let held = null;
    const move = (event) => { if (held) held.at = [event.clientX, event.clientY]; };
    const release = () => { if (held) held.touch.target = 0; held = null; };
    document.addEventListener('pointerdown', (event) => {
      const element = event.target.closest('[data-glass]');
      if (!element) return;
      held = this.panel(element);
      held.touch.target = 1;
      held.slosh.speed += (event.clientX - element.getBoundingClientRect().left) / element.offsetWidth > 0.5 ? -9 : 9;
      move(event);
    }, { passive: true });
    document.addEventListener('pointermove', move, { passive: true });
    ['pointerup', 'pointercancel'].forEach((type) => document.addEventListener(type, release, { passive: true }));
  }

  panelShapes(dt) {
    const night = this.night.value;
    const shapes = [];
    document.querySelectorAll('[data-glass]').forEach((element) => {
      const box = element.getBoundingClientRect();
      if (!box.width || box.bottom < -60 || box.top > this.height + 60) return;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden') return;
      const look = LOOKS[element.dataset.glass] || LOOKS.button;
      // Glass that lies on other glass has nothing sharp behind it.
      const nested = element.parentElement.closest('[data-glass]');
      const state = this.panel(element);
      if (element.classList.contains('cta')) { state.bands = ROSE; state.fill.target = element.disabled ? 0 : 1; }
      [state.touch, state.fill, state.slosh].forEach((spring) => { if (this.calm) spring.jump(spring.target); else spring.step(dt); });
      let alpha = 1;
      for (let node = element; node && node !== document.body; node = node.parentElement) alpha *= Number(getComputedStyle(node).opacity);
      if (alpha < 0.01) return;
      shapes.push({
        box: [box.left, box.top, box.width, box.height],
        radius: parseFloat(style.borderTopLeftRadius) || 0,
        bevel: look.bevel, frost: look.frost, clear: nested ? 0 : look.clear, bend: look.bend, shade: look.shade, alpha,
        tint: [mix(1, 0.05, night), mix(1, 0.09, night), mix(1, 0.2, night), look.tint],
        touch: [...state.at, clamp(state.touch.value, 0, 1.2)],
        fill: clamp(state.fill.value, 0, 1.05), slosh: clamp(state.slosh.value, -1.4, 1.4), bands: state.bands,
        other: state.other, melt: state.melt,
      });
    });
    return shapes;
  }

  /* ---------- The loop ---------- */

  get busy() {
    return performance.now() < this.busyUntil || this.streams.length > 0 || this.drops.length > 0 || !this.night.resting(0.004) || Math.abs(this.slope) > 0.02
      || [...this.tumblers.values()].some((tumbler) => !tumbler.still);
  }

  frame(now) {
    requestAnimationFrame((next) => this.frame(next));
    if (document.hidden) { this.last = now; return; }
    const { busy } = this;
    // Slow light looks the same at half speed and saves the battery.
    if (!busy && now - this.lastDrawn < 30) return;
    const idle = (now - this.lastTouched) / 1000;
    this.pace = this.calm ? 0 : clamp(1 - (idle - SLEEP_AFTER) / 4, 0, 1);
    if (!busy && this.pace === 0 && !this.inkWanted && this.rested) return;
    const elapsed = Math.min(0.05, (now - this.last) / 1000 || STEP);
    if (busy && this.last) this.watchSpeed(now - this.last);
    this.last = now;
    this.lastDrawn = now;
    this.rested = !busy;
    this.advance(elapsed);
    this.draw(elapsed);
  }

  // Draws at a lower resolution when the phone cannot keep up.
  watchSpeed(took) {
    this.slow = clamp(this.slow + (took > 24 ? 1 : -0.6), 0, 60);
    if (this.slow < 45 || this.ratio <= 1) return;
    this.slow = 0;
    this.ratioLimit = Math.max(1, this.ratio - 0.25);
    this.resize();
  }

  advance(elapsed) {
    this.time += elapsed * this.pace;
    this.tumblers.forEach((tumbler) => tumbler.measure());
    const steps = Math.max(1, Math.round(elapsed / STEP));
    const dt = elapsed / steps;
    for (let i = 0; i < steps; i += 1) {
      this.night.step(dt);
      this.paperAlpha.step(dt);
      this.tumblers.forEach((tumbler) => tumbler.step(dt, this.calm ? 0 : this.slope));
      this.stepDrops(dt);
    }
    if (this.calm) {
      this.tumblers.forEach((tumbler) => tumbler.settle());
      this.night.jump(this.night.target);
    }
    this.tumblers.forEach((tumbler) => { if (tumbler.leaving && tumbler.alpha.value < 0.02) this.tumblers.delete(tumbler.id); });
    this.stepStreams(elapsed);
    this.onFrame.forEach((step) => step(elapsed));
  }

  draw(elapsed) {
    if (this.flat) { this.drawFlat(); return; }
    if (!this.layers) return;
    const [table, glass] = this.layers;
    let paper = null;
    if (this.paper && this.paper.element.isConnected) {
      if (this.inkWanted) {
        this.inkWanted = false;
        const { picture } = this.paper;
        if (picture) glass.setPaper(picture);
        else if (inkPaper(this.paper.element, this.paperCanvas, this.ratio)) glass.setPaper(this.paperCanvas);
      }
      const box = this.paper.element.getBoundingClientRect();
      if (box.width) paper = { box: [box.left, box.top, box.width, box.height], alpha: this.paperAlpha.value * Number(getComputedStyle(this.paper.element).opacity), shadow: this.paper.shadow };
    }
    const scene = {
      time: this.time, night: clamp(this.night.value, 0, 1), sun: SUN, paper, glows: [],
      panels: this.panelShapes(elapsed),
      tumblers: [...this.tumblers.values()].map((tumbler) => tumbler.shape()).sort((a, b) => a.place[1] - b.place[1]),
      ribbons: [...this.ribbons, ...this.streams.filter((stream) => stream.shape && stream.age >= 0).map((stream) => stream.shape)],
      drops: [...this.beads, ...this.drops.map((drop) => {
        const speed = Math.hypot(drop.vx, drop.vy) || 1;
        return { x: drop.x, y: drop.y, radius: drop.radius * clamp((drop.life - drop.age) * 6, 0, 1), stretch: 1 + Math.min(0.9, speed / 900), colour: drop.colour, alpha: 1, way: [drop.vx / speed, drop.vy / speed] };
      })],
    };
    table.draw(scene);
    glass.draw(scene);
  }

  // Without WebGL the page draws its own simple glasses and tubes, and only needs to know how full they are.
  drawFlat() {
    const paint = (colour) => `rgb(${colour.map((part) => Math.round(part * 255)).join(' ')})`;
    this.tumblers.forEach((tumbler) => {
      if (!tumbler.seat) return;
      tumbler.seat.style.setProperty('--level', clamp(tumbler.level.value, 0, 1).toFixed(3));
      tumbler.seat.style.setProperty('--drink', paint(tumbler.colour));
    });
    document.querySelectorAll('[data-glass="tube"]').forEach((tube) => {
      const { bands, fill } = this.panel(tube);
      if (!bands?.length) return;
      tube.style.setProperty('--bands', bands.map(({ colour, end }, i) => `${paint(colour)} ${(i ? bands[i - 1].end : 0) * 100}% ${end * 100}%`).join(', '));
      tube.style.setProperty('--fill', `${clamp(fill.target, 0, 1) * 100}%`);
    });
    this.inkWanted = false;
  }
}
