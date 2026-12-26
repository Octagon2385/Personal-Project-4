// One glass and the drink in it: where it stands, how it flies between places, and how the drink sloshes.
import { Spring } from './spring.js';

const COLUMNS = 17;
const FALL = 5200; // pixels per second squared
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export class Tumbler {
  constructor(id, colour) {
    this.id = id;
    this.colour = [...colour];
    this.wanted = colour;
    this.seed = Math.random();
    this.ice = 3;
    this.seat = null;      // the element that marks where the glass stands
    this.rect = null;
    this.level = new Spring(0, 62, 11);
    this.alpha = new Spring(0, 160, 25);
    this.chosen = new Spring(0, 210, 22);
    this.straw = new Spring(0, 90, 12);
    this.clear = new Spring(0, 190, 26);
    this.lean = new Spring(0, 150, 8.5);
    // How far the glass still is from its seat, and its size against the seat's size.
    this.x = new Spring(0, 130, 18);
    this.y = new Spring(0, 130, 18);
    this.size = new Spring(1, 150, 19);
    this.tilt = 0;
    this.tiltSpeed = 0;
    this.wave = new Float32Array(COLUMNS);
    this.waveSpeed = new Float32Array(COLUMNS);
    this.pull = 0;
    this.lastX = null;
    this.lastSpeed = 0;
    this.falling = null;
    this.carried = false;
    this.low = false;      // true when bars and trays pass over it
    this.fade = 1;
  }

  // Moves the glass to another place on the page. It flies there from wherever it is now.
  sit(seat, { hop = 0, instant = false } = {}) {
    const before = this.rect && this.place();
    this.seat = seat;
    this.measure();
    if (!before || !this.rect || instant) {
      this.x.jump(0);
      this.y.jump(0);
      this.size.jump(1);
      this.lastX = null;
      return;
    }
    this.size.value = before[2] / (this.rect.width / 2);
    this.x.value = before[0] - (this.rect.left + this.rect.width / 2);
    this.y.value = before[1] - this.rect.bottom;
    [this.x, this.y, this.size].forEach((spring) => { spring.target = spring === this.size ? 1 : 0; });
    if (hop) this.y.speed = -hop;
  }

  // Lets the glass fall on to its seat from above the screen.
  drop(delay, landed) {
    this.x.jump(0);
    this.size.jump(1);
    this.falling = { delay, landed, bounces: 0 };
    this.y.jump(-(this.rect ? this.rect.bottom : 600) - 60);
    this.lastX = null;
  }

  measure() {
    if (!this.seat || !this.seat.isConnected) return;
    const rect = this.seat.getBoundingClientRect();
    if (rect.width) this.rect = rect;
  }

  // Middle of the base, half the width of the rim, and height.
  place() {
    const { rect } = this;
    if (!rect) return [-400, -400, 20, 50];
    const size = this.size.value;
    return [rect.left + rect.width / 2 + this.x.value, rect.bottom + this.y.value, (rect.width / 2) * size, rect.height * size];
  }

  // Where the top of the drink is on the screen.
  surface() {
    const [x, y, half, height] = this.place();
    const low = 0.25 * half;
    return [x, y - (low + (height - 0.2 * half - low) * clamp(this.level.value, 0, 1)), half];
  }

  mouth() {
    const [x, y, half, height] = this.place();
    return [x, y - height, half];
  }

  // Pushes the drink down at one point, from -1 at the left to 1 at the right.
  disturb(at, force) {
    let sum = 0;
    for (let i = 0; i < COLUMNS; i += 1) {
      const away = (i / (COLUMNS - 1)) * 2 - 1 - at;
      const push = -force * Math.exp(-away * away * 14);
      this.waveSpeed[i] += push;
      sum += push;
    }
    // Nothing is lost: what goes down in one place comes up in the others.
    for (let i = 0; i < COLUMNS; i += 1) this.waveSpeed[i] -= sum / COLUMNS;
  }

  knock(force) {
    this.lean.speed += force;
    this.tiltSpeed -= force * 1.6;
    this.disturb(Math.sign(force) * 0.7, Math.abs(force) * 0.35);
  }

  step(dt, slope) {
    const { falling } = this;
    if (falling) {
      falling.delay -= dt;
      if (falling.delay <= 0) {
        this.y.speed += FALL * dt;
        this.y.value += this.y.speed * dt;
        if (this.y.value >= 0) {
          this.y.value = 0;
          const speed = this.y.speed;
          this.y.speed = -speed * 0.2;
          falling.bounces += 1;
          this.disturb((Math.random() - 0.5) * 1.4, speed / 900);
          this.lean.speed += (Math.random() - 0.5) * 1.6;
          if (falling.bounces === 1 && falling.landed) falling.landed(this);
          if (falling.bounces > 2 || speed < 160) { this.y.jump(0); this.falling = null; }
        }
      }
    } else this.y.step(dt);
    this.x.step(dt);
    this.size.step(dt);
    [this.level, this.alpha, this.chosen, this.straw, this.clear, this.lean].forEach((spring) => spring.step(dt));
    for (let i = 0; i < 3; i += 1) this.colour[i] += (this.wanted[i] - this.colour[i]) * Math.min(1, dt * 7);

    // When the glass speeds up sideways, the drink is left behind.
    const speed = this.x.speed;
    const pull = clamp((speed - this.lastSpeed) / dt, -9000, 9000);
    this.lastSpeed = speed;
    this.pull += (pull - this.pull) * 0.35;
    this.tiltSpeed += (-165 * (this.tilt - slope * 1.6) - 2.7 * this.tiltSpeed - this.pull * 0.013) * dt;
    this.tilt = clamp(this.tilt + this.tiltSpeed * dt, -1.1, 1.1);
    if (this.carried) this.lean.target = clamp(-this.x.speed * 0.00016, -0.3, 0.3);

    const { wave, waveSpeed } = this;
    let mean = 0;
    for (let i = 0; i < COLUMNS; i += 1) {
      const left = wave[Math.max(0, i - 1)];
      const right = wave[Math.min(COLUMNS - 1, i + 1)];
      waveSpeed[i] += ((left + right - 2 * wave[i]) * 2600 - waveSpeed[i] * 3.4 - wave[i] * 30) * dt;
    }
    for (let i = 0; i < COLUMNS; i += 1) {
      wave[i] = clamp(wave[i] + waveSpeed[i] * dt, -0.55, 0.55);
      mean += wave[i] / COLUMNS;
    }
    for (let i = 0; i < COLUMNS; i += 1) wave[i] -= mean;
  }

  // Skips to where every movement would end, for people who prefer less motion.
  settle() {
    if (this.falling) { const { landed } = this.falling; this.falling = null; if (landed) landed(this); }
    [this.x, this.y].forEach((spring) => spring.jump(this.carried ? spring.target : 0));
    [this.level, this.alpha, this.chosen, this.straw, this.clear, this.size].forEach((spring) => spring.jump(spring.target));
    this.lean.jump(0);
    this.colour = [...this.wanted];
    this.tilt = 0;
    this.tiltSpeed = 0;
    this.wave.fill(0);
    this.waveSpeed.fill(0);
  }

  get still() {
    return !this.falling && !this.carried && Math.abs(this.tiltSpeed) < 0.02 && this.x.resting(0.1) && this.y.resting(0.1)
      && [this.level, this.alpha, this.chosen, this.straw, this.clear, this.lean, this.size].every((spring) => spring.resting());
  }

  shape() {
    // The drink sits high enough to see even in a tiny share, and never quite reaches the rim.
    return {
      place: this.place(), colour: this.colour, level: clamp(this.level.value, 0, 1), tilt: this.tilt, lean: this.lean.value, wave: this.wave,
      ice: this.ice, seed: this.seed, low: this.low, alpha: clamp(this.alpha.value, 0, 1) * this.fade, chosen: clamp(this.chosen.value, 0, 1.2), straw: clamp(this.straw.value, 0, 1.1), clear: clamp(this.clear.value, 0, 1),
    };
  }
}
