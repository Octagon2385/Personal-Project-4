// The logo: a drinking straw bent into the name, with its end in the third glass. It can be strummed.
import { ribbonMesh } from '../glass/stage.js';
import { toColour } from '../glass/world.js';
import { buzz, pluck } from '../feel.js';

const SAMPLES = 360;
const TAIL = 40;
const DRINKS = ['#EE3F70', '#FFB000', '#76B41C', '#4450E0', '#EE3F70'].map((colour) => ({ colour: toColour(colour) }));
const REACH = 20; // how near a finger has to be, in pixels

export class Straw {
  constructor(world, svg, glass) {
    this.world = world;
    this.svg = svg;
    this.glass = glass;
    const path = svg.querySelector('path');
    const length = path.getTotalLength();
    this.shape = Array.from({ length: SAMPLES }, (_, i) => {
      const { x, y } = path.getPointAtLength((length * i) / (SAMPLES - 1));
      return [x, y];
    });
    this.points = [];
    this.plucks = [];
    this.lastPluck = -99;
    this.flow = 0;
    this.alpha = 0;
    this.shown = false;
    this.dot = { y: 0, speed: 0 };
    this.step = this.step.bind(this);
  }

  show(filled) {
    this.shown = true;
    if (filled) this.flow = 1;
    this.world.onFrame.add(this.step);
  }

  hide() { this.shown = false; }

  // Where the finger is. Crossing the straw plucks it.
  touch(x, y) {
    if (!this.shown || !this.points.length) return;
    let near = -1;
    let least = REACH;
    for (let i = 0; i < this.points.length; i += 2) {
      const away = Math.hypot(this.points[i][0] - x, this.points[i][1] - y);
      if (away < least) { least = away; near = i; }
    }
    if (near < 0) { this.lastPluck = -99; return; }
    if (Math.abs(near - this.lastPluck) < 22) return;
    this.lastPluck = near;
    this.plucks.push({ at: near, age: 0, way: Math.random() < 0.5 ? -1 : 1 });
    if (this.plucks.length > 5) this.plucks.shift();
    pluck(Math.floor((near / this.points.length) * 13));
    buzz();
    this.world.wake(1.6);
  }

  bump() { this.dot.speed = -260; }

  step(elapsed) {
    const { world, svg } = this;
    this.alpha += ((this.shown ? 1 : 0) - this.alpha) * Math.min(1, elapsed * (this.shown ? 7 : 11));
    if (!this.shown && this.alpha < 0.02) {
      world.ribbons = [];
      world.beads = [];
      world.onFrame.delete(this.step);
      return;
    }
    if (this.shown) this.flow = world.calm ? 1 : Math.min(1, this.flow + elapsed / 1.9);
    this.plucks.forEach((one) => { one.age += elapsed; });
    this.plucks = this.plucks.filter((one) => one.age < 1.2);

    const box = svg.getBoundingClientRect();
    const scale = box.width / 1000;
    const points = this.shape.map(([x, y]) => [box.left + x * scale, box.top + y * scale]);
    const [endX, endY] = points[SAMPLES - 1];
    const [baseX, baseY, half, height] = this.glass.place();
    // From the last letter, over the rim, down to the bottom of the glass.
    const over = [baseX + half * 0.5, baseY - height - half * 0.3];
    const into = [baseX - half * 0.28, baseY - height * 0.14];
    for (let i = 1; i <= TAIL; i += 1) {
      const u = i / TAIL;
      const v = 1 - u;
      const bend = [endX + 20 * scale, endY + 60 * scale];
      points.push([0, 1].map((axis) => v ** 3 * [endX, endY][axis] + 3 * v * v * u * bend[axis] + 3 * v * u * u * over[axis] + u ** 3 * into[axis]));
    }
    // Plucked places swing from side to side and die away.
    this.plucks.forEach(({ at, age, way }) => {
      const swing = 9 * way * Math.sin(age * 42) * Math.exp(-age * 5.2);
      for (let i = Math.max(1, at - 26); i < Math.min(points.length - 1, at + 26); i += 1) {
        const [ax, ay] = points[i - 1];
        const [bx, by] = points[i + 1];
        const reach = Math.hypot(bx - ax, by - ay) || 1;
        const part = swing * Math.exp(-(((i - at) / 11) ** 2));
        points[i] = [points[i][0] - ((by - ay) / reach) * part, points[i][1] + ((bx - ax) / reach) * part];
      }
    });
    this.points = points;

    const wide = 22.5 * scale;
    const straw = ribbonMesh(points, wide);
    const shade = ribbonMesh(points.slice(0, SAMPLES + 14).map(([x, y]) => [x + 6, y + 10]), wide * 2);
    const flow = 1 - (1 - this.flow) ** 2;
    const alpha = Math.min(1, this.alpha * 1.05);
    world.ribbons = [
      { mesh: shade.mesh, length: shade.length, head: 1, alpha, under: true, shadow: 0.32, bands: DRINKS },
      { mesh: straw.mesh, length: straw.length, head: straw.length * flow, tail: 0, wall: 0.24, alpha, under: true, bands: DRINKS, bandLength: straw.length / 5 },
    ];
    this.dot.speed += (-this.dot.y * 420 - this.dot.speed * 13) * elapsed;
    this.dot.y += this.dot.speed * elapsed;
    const drop = Math.min(1, Math.max(0, (flow - 0.35) * 5));
    world.beads = [{ x: box.left + 478 * scale, y: box.top + 112 * scale + this.dot.y, radius: 27 * scale * drop, stretch: 1 + Math.min(0.3, Math.abs(this.dot.speed) / 900), colour: DRINKS[2].colour, alpha, way: [0, 1] }];
  }

  get filled() { return this.flow >= 1; }
}
