// Draws the two WebGL layers. The table canvas sits under the page and shows the cloth.
// The glass canvas sits over the receipt and shows everything made of glass or liquid.
// It only draws what it is told: the app works out where things are, every frame.
import { bindTexture, createProgram, createSquare, createTarget, createTexture, getContext } from './gl.js';
import { BOX_VERTEX, GLOW_FRAGMENT, LIGHT_FRAGMENT, TABLE_FRAGMENT } from './cloth.js';
import { BLUR_FRAGMENT, COPY_FRAGMENT, DROP_FRAGMENT, DROP_VERTEX, PANEL_FRAGMENT, RIBBON_FRAGMENT, RIBBON_VERTEX, SCENE_FRAGMENT, TUMBLER_FRAGMENT } from './shaders.js';

const LIGHT = 0;
const PAPER = 1;
const SOFT = 2;
const PANELS = 3;
const IMAGE = 4;
const MAX_BANDS = 14;
const POINT_SIZE = 7;
const DROP_SIZE = 10;

const bandList = (bands) => {
  const list = new Float32Array(MAX_BANDS * 4);
  bands.slice(0, MAX_BANDS).forEach((band, i) => list.set([...band.colour, band.end ?? 1], i * 4));
  return list;
};

// What the two layers share: size, and the light that falls on the cloth.
class Layer {
  constructor(canvas, alpha) {
    this.canvas = canvas;
    this.gl = getContext(canvas, alpha);
    if (!this.gl) throw new Error('WebGL 2 is not available');
    const { gl } = this;
    this.square = createSquare(gl);
    this.light = createTarget(gl);
    this.lightProgram = createProgram(gl, BOX_VERTEX, LIGHT_FRAGMENT);
    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  resize(width, height, ratio) {
    this.view = [width, height];
    this.full = [0, 0, width, height];
    this.ratio = ratio;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.light.resize(width * 0.5, height * 0.5);
  }

  drawLight({ time, night }) {
    this.light.bind();
    this.gl.disable(this.gl.BLEND);
    this.lightProgram.use();
    this.lightProgram.set({ uQuad: this.full, uView: this.view, uTime: time, uNight: night });
    this.square();
    bindTexture(this.gl, LIGHT, this.light.texture);
  }

  toScreen() {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }
}

export class TableLayer extends Layer {
  constructor(canvas) {
    super(canvas, false);
    this.table = createProgram(this.gl, BOX_VERTEX, TABLE_FRAGMENT);
    this.glow = createProgram(this.gl, BOX_VERTEX, GLOW_FRAGMENT);
  }

  draw(scene) {
    const { gl } = this;
    this.drawLight(scene);
    this.toScreen();
    this.table.use();
    this.table.set({
      uQuad: this.full, uView: this.view, uNight: scene.night, uSharp: this.ratio, uLight: LIGHT,
      uPaperBox: scene.paper ? scene.paper.box : this.full, uPaperOn: scene.paper ? scene.paper.alpha * (scene.paper.shadow ?? 1) : 0,
    });
    this.square();
    if (scene.glows.length) {
      gl.enable(gl.BLEND);
      this.glow.use();
      this.glow.set({ uView: this.view, uSharp: this.ratio, uLight: LIGHT });
      scene.glows.forEach((glow) => {
        this.glow.set({ uQuad: glow.box, uDrink: glow.colour, uStrength: glow.strength });
        this.square();
      });
    }
  }
}

export class GlassLayer extends Layer {
  constructor(canvas) {
    super(canvas, true);
    const { gl } = this;
    this.scene = createTarget(gl);
    this.blurred = createTarget(gl);
    this.panels = createTarget(gl);
    this.paper = createTexture(gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.programs = {
      scene: createProgram(gl, BOX_VERTEX, SCENE_FRAGMENT),
      blur: createProgram(gl, BOX_VERTEX, BLUR_FRAGMENT),
      copy: createProgram(gl, BOX_VERTEX, COPY_FRAGMENT),
      panel: createProgram(gl, BOX_VERTEX, PANEL_FRAGMENT),
      tumbler: createProgram(gl, BOX_VERTEX, TUMBLER_FRAGMENT),
      ribbon: createProgram(gl, RIBBON_VERTEX, RIBBON_FRAGMENT),
      drop: createProgram(gl, DROP_VERTEX, DROP_FRAGMENT),
    };
    this.ribbonArray = gl.createVertexArray();
    this.ribbonBuffer = gl.createBuffer();
    gl.bindVertexArray(this.ribbonArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, POINT_SIZE * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, POINT_SIZE * 4, 16);

    this.dropArray = gl.createVertexArray();
    this.dropBuffer = gl.createBuffer();
    gl.bindVertexArray(this.dropArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dropBuffer);
    [[1, 4, 0], [2, 4, 16], [3, 2, 32]].forEach(([place, size, offset]) => {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, size, gl.FLOAT, false, DROP_SIZE * 4, offset);
      gl.vertexAttribDivisor(place, 1);
    });
    gl.bindVertexArray(null);
  }

  resize(width, height, ratio) {
    super.resize(width, height, ratio);
    this.scene.resize(width * 0.3, height * 0.3);
    this.blurred.resize(width * 0.3, height * 0.3);
    this.panels.resize(width * ratio, height * ratio);
  }

  // The receipt as a picture, so glass that passes over it can magnify the real words.
  setPaper(image) {
    const { gl } = this;
    bindTexture(gl, PAPER, this.paper);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  }

  draw(scene) {
    const { gl, programs, view, full } = this;
    this.drawLight(scene);
    bindTexture(gl, PAPER, this.paper);
    const common = {
      uView: view, uNight: scene.night, uTime: scene.time, uSharp: this.ratio, uSun: scene.sun,
      uLight: LIGHT, uPaper: PAPER, uSoft: SOFT, uPanels: PANELS,
      uPaperBox: scene.paper ? scene.paper.box : full, uPaperOn: scene.paper ? scene.paper.alpha : 0,
      uSeePanels: 0,
    };

    // A small, blurred copy of the scene for frosted glass.
    programs.scene.use();
    programs.scene.set({ ...common, uQuad: full, uSharp: 0.6 });
    this.scene.bind();
    this.square();
    programs.blur.use();
    programs.blur.set({ uQuad: full, uView: view, uImage: IMAGE });
    for (let pass = 0; pass < 2; pass += 1) {
      const reach = pass ? 1.9 : 1;
      this.blurred.bind();
      bindTexture(gl, IMAGE, this.scene.texture);
      programs.blur.set({ uStep: [reach / this.scene.width, 0] });
      this.square();
      this.scene.bind();
      bindTexture(gl, IMAGE, this.blurred.texture);
      programs.blur.set({ uStep: [0, reach / this.scene.height] });
      this.square();
    }
    bindTexture(gl, SOFT, this.scene.texture);

    // Whatever stands behind the tumblers goes into its own picture first, so they can bend it.
    const under = scene.ribbons.filter((ribbon) => ribbon.under);
    this.panels.bind();
    bindTexture(gl, PANELS, this.blurred.texture); // a picture cannot be read while it is being drawn
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    // A strip overlaps itself where it bends. Keeping the darkest value stops its shadow piling up there.
    gl.blendEquation(gl.MAX);
    this.drawRibbons(under.filter((ribbon) => ribbon.shadow), common);
    gl.blendEquation(gl.FUNC_ADD);
    this.drawPanels(scene.panels, common);
    this.drawRibbons(under.filter((ribbon) => !ribbon.shadow), common);

    this.toScreen();
    gl.clear(gl.COLOR_BUFFER_BIT);
    // Low glasses stand on something that slides under the bars, so the bars are drawn over them.
    this.drawTumblers(scene.tumblers.filter((glass) => glass.low), common);
    bindTexture(gl, PANELS, this.panels.texture);
    programs.copy.use();
    programs.copy.set({ uQuad: full, uView: view, uImage: PANELS });
    this.square();

    common.uSeePanels = 1;
    this.drawTumblers(scene.tumblers.filter((glass) => !glass.low), common);
    this.drawRibbons(scene.ribbons.filter((ribbon) => !ribbon.under), common);
    if (scene.drops.length) this.drawDrops(scene.drops, common);
  }

  drawPanels(panels, common) {
    const { panel: program } = this.programs;
    if (!panels.length) return;
    program.use();
    program.set(common);
    panels.forEach((panel) => {
      if (panel.alpha <= 0.004) return;
      const [x, y, w, h] = panel.box;
      const other = panel.other || [x, y, 0, 0];
      const pad = 40;
      const left = Math.min(x, panel.other ? other[0] : x) - pad;
      const top = Math.min(y, panel.other ? other[1] : y) - pad;
      const right = Math.max(x + w, panel.other ? other[0] + other[2] : x + w) + pad;
      const bottom = Math.max(y + h, panel.other ? other[1] + other[3] : y + h) + pad;
      program.set({
        uQuad: [left, top, right - left, bottom - top],
        uBox: [x + w / 2, y + h / 2, w / 2, h / 2],
        uRadius: Math.min(panel.radius, w / 2, h / 2),
        uBox2: [other[0] + other[2] / 2, other[1] + other[3] / 2, other[2] / 2, other[3] / 2],
        uRadius2: Math.min(other[2], other[3]) / 2,
        uMelt: panel.other ? panel.melt || 24 : 0,
        uAlpha: panel.alpha, uTint: panel.tint, uFrost: panel.frost, uClear: panel.clear ?? 0.3,
        uBevel: Math.min(panel.bevel, Math.min(w, h) / 2), uBend: panel.bend, uShade: panel.shade,
        uTouch: panel.touch || [0, 0, 0],
        uFill: panel.fill || 0, uSlosh: panel.slosh || 0,
        uBandCount: panel.bands ? Math.min(panel.bands.length, MAX_BANDS) : 0,
      });
      if (panel.bands && panel.bands.length) program.set({ uBands: bandList(panel.bands) });
      this.square();
    });
  }

  drawTumblers(tumblers, common) {
    const { tumbler: program } = this.programs;
    if (!tumblers.length) return;
    program.use();
    program.set(common);
    tumblers.forEach((glass) => {
      if (glass.alpha <= 0.004) return;
      const [x, y, half, height] = glass.place;
      const sway = Math.abs(Math.sin(glass.lean || 0)) * height;
      program.set({
        uQuad: [x - half * 1.7 - sway, y - height - half, half * 3.9 + sway * 2, height + half * 1.6],
        uGlass: glass.place, uDrink: glass.colour, uLevel: glass.level, uTilt: glass.tilt, uLean: glass.lean || 0, uWave: glass.wave,
        uIce: glass.ice, uSeed: glass.seed, uAlpha: glass.alpha, uChosen: glass.chosen, uStraw: glass.straw || 0, uClear: glass.clear || 0,
      });
      this.square();
    });
  }

  drawRibbons(ribbons, common) {
    const { gl } = this;
    const { ribbon: program } = this.programs;
    if (!ribbons.length) return;
    program.use();
    program.set(common);
    gl.bindVertexArray(this.ribbonArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonBuffer);
    ribbons.forEach((ribbon) => {
      gl.bufferData(gl.ARRAY_BUFFER, ribbon.mesh, gl.DYNAMIC_DRAW);
      program.set({
        uHead: ribbon.head, uTail: ribbon.tail || 0, uLength: ribbon.length, uWall: ribbon.wall || 0, uAlpha: ribbon.alpha,
        uBands: bandList(ribbon.bands), uBandCount: Math.min(ribbon.bands.length, MAX_BANDS), uBandLength: ribbon.bandLength || 1e6, uDrift: ribbon.drift || 0, uShadow: ribbon.shadow || 0,
      });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, ribbon.mesh.length / POINT_SIZE);
    });
  }

  drawDrops(drops, common) {
    const { gl } = this;
    const { drop: program } = this.programs;
    const data = new Float32Array(drops.length * DROP_SIZE);
    drops.forEach((drop, i) => data.set([drop.x, drop.y, drop.radius, drop.stretch, ...drop.colour, drop.alpha, ...drop.way], i * DROP_SIZE));
    program.use();
    program.set(common);
    gl.bindVertexArray(this.dropArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dropBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drops.length);
  }
}

// Turns a line of points into a strip of the given half width. `widths` may vary it point by point.
export function ribbonMesh(points, half, widths) {
  const { length } = points;
  const mesh = new Float32Array((length + 2) * 2 * POINT_SIZE);
  let along = 0;
  let at = 0;
  const push = (x, y, nx, ny, distance, width) => {
    const spread = 1 + 1.2 / width;
    for (const side of [-1, 1]) {
      mesh.set([x + nx * side * width * spread, y + ny * side * width * spread, side * spread, distance, nx, ny, width], at);
      at += POINT_SIZE;
    }
  };
  for (let i = 0; i < length; i += 1) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(length - 1, i + 1)];
    const reach = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / reach;
    const ny = (b[0] - a[0]) / reach;
    const width = widths ? widths[i] : half;
    const [x, y] = points[i];
    if (i) along += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]);
    // A little extra strip past each end leaves room for the round caps.
    if (i === 0) push(x - ny * width * 1.2, y + nx * width * 1.2, nx, ny, -width * 1.2, width);
    push(x, y, nx, ny, along, width);
    if (i === length - 1) push(x + ny * width * 1.2, y - nx * width * 1.2, nx, ny, along + width * 1.2, width);
  }
  return { mesh, length: along };
}
