// Shaders for the marble table top and the light that falls on it. Both canvases use them,
// so what shows through the glass always matches what lies behind it.
//
// All positions are in CSS pixels with y pointing down.

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

// Stretches the unit square over a box given in CSS pixels.
export const BOX_VERTEX = `${HEAD}
layout(location = 0) in vec2 aCorner;
uniform vec4 uQuad;
uniform vec2 uView;
out vec2 vPx;
void main() {
  vPx = uQuad.xy + aCorner * uQuad.zw;
  vec2 clip = vPx / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const NOISE = `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

// Slow-changing light, worked out once at low resolution.
// Red is sun through shutters, green is the bright web that water throws, blue is clouding in the
// stone and alpha its veins.
export const LIGHT_FRAGMENT = `${HEAD}
in vec2 vPx;
uniform float uTime;
uniform float uNight;
uniform vec2 uView;
out vec4 color;
${NOISE}

// Light bent by ripples piles up where neighbouring rays cross.
// For ripples made of sine waves the crossing can be worked out exactly.
float ripples(vec2 p, float t) {
  vec3 bend = vec3(0.0);
  vec2 way = vec2(1.0, 0.0);
  float reach = 1.0;
  float weight = 1.0;
  p += 0.6 * vec2(sin(p.y * 0.7 + t * 0.4), cos(p.x * 0.6 - t * 0.3));
  for (int i = 0; i < 6; i++) {
    float phase = dot(p, way) * reach + t * (0.7 + 0.16 * float(i)) + float(i) * 1.7;
    bend += weight * sin(phase) * vec3(way.x * way.x, way.y * way.y, way.x * way.y);
    way = mat2(0.54, 0.84, -0.84, 0.54) * way;
    reach *= 1.24;
    weight *= 0.92;
  }
  bend *= 0.56;
  float cross = (1.0 + bend.x) * (1.0 + bend.y) - bend.z * bend.z;
  return clamp(0.16 / (abs(cross) + 0.09) - 0.12, 0.0, 1.4);
}

float cloud(vec2 p) {
  float sum = 0.0;
  float weight = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += weight * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1;
    weight *= 0.5;
  }
  return sum;
}
// Veins run across the stone on a slant, bent by the clouding around them.
float veins(vec2 p) {
  vec2 q = p * 0.0024;
  vec2 warp = vec2(cloud(q * 1.7), cloud(q * 1.7 + 5.2));
  float flow = cloud(q * 1.3 + warp * 1.6);
  float wide = pow(1.0 - abs(sin((q.x * 0.9 + q.y * 0.55 + flow * 2.6) * 3.1)), 11.0);
  float fine = pow(1.0 - abs(sin((q.x * 0.4 - q.y * 1.1 + warp.x * 3.4) * 5.3)), 30.0);
  return clamp(wide * smoothstep(0.22, 0.62, warp.y) + fine * 0.5 * smoothstep(0.35, 0.7, warp.x), 0.0, 1.0);
}

void main() {
  float t = uTime;
  vec2 p = vPx;
  // A shuttered window: broad slanting bars of sun that drift very slowly.
  float slant = dot(p, vec2(0.46, 0.89)) + sin(t * 0.11) * 26.0 + noise(p * 0.006 + t * 0.03) * 22.0;
  float bars = smoothstep(-0.35, 0.55, sin(slant * 0.031));
  float window = 1.0 - smoothstep(0.25, 0.85, length((p - vec2(uView.x * 0.2, uView.y * 0.22)) / (uView * vec2(1.05, 0.8))));
  float sun = bars * window;
  // Candle light at dinner: warm in the middle, with a slow flicker.
  float flicker = 0.94 + 0.06 * noise(vec2(t * 2.1, 3.0)) - 0.03 * noise(vec2(t * 5.3, 9.0));
  float candle = exp(-pow(length((p - vec2(uView.x * 0.5, uView.y * 0.42)) / vec2(uView.x * 0.52 + 60.0, uView.y * 0.36)), 1.7)) * 0.86 * flicker;
  float web = ripples(p * 0.021, t * 0.8);
  float fold = cloud(p * 0.0062 + 7.0);
  color = vec4(mix(sun, clamp(candle, 0.0, 1.0), uNight), web * 0.7, fold, veins(p));
}`;

// Gives clothAt(px): the finished colour of the table top at a point.
export const CLOTH = `
uniform sampler2D uLight;
uniform vec2 uView;
uniform float uNight;
uniform float uSharp; // screen pixels per CSS pixel

vec3 clothAt(vec2 px) {
  vec4 light = texture(uLight, vec2(px.x, uView.y - px.y) / uView);
  float vein = light.a;
  float mottle = light.b - 0.5;
  // A fine speckle, so the stone does not look like plastic.
  float grain = fract(sin(dot(floor(px * uSharp * 0.5), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;

  // Lunch: pale marble with blue-grey veins, warm where the sun falls.
  vec3 day = vec3(0.885, 0.890, 0.900) + mottle * 0.15;
  day = mix(day, vec3(0.455, 0.510, 0.620), vein * 0.9);
  day *= mix(vec3(0.925, 0.940, 0.985), vec3(1.085, 1.060, 1.005), light.r);
  day += light.g * light.r * vec3(0.10, 0.09, 0.06);

  // Dinner: dark stone veined with brass, lit by a candle.
  vec3 dusk = vec3(0.040, 0.058, 0.105) + mottle * 0.055;
  dusk *= 0.75 + light.r * vec3(1.20, 0.85, 0.55);
  dusk = mix(dusk, vec3(0.62, 0.45, 0.22) * (0.30 + 0.85 * light.r), vein * 0.66);
  dusk += light.g * light.r * vec3(0.16, 0.09, 0.03);

  return mix(day, dusk, uNight) + grain * mix(0.022, 0.014, uNight);
}`;

// What the bottom canvas shows: the cloth, plus the shadow under the receipt.
export const TABLE_FRAGMENT = `${HEAD}
in vec2 vPx;
uniform vec4 uPaperBox;
uniform float uPaperOn;
out vec4 color;
${CLOTH}
float boxDistance(vec2 p, vec4 box) {
  vec2 q = abs(p - box.xy - box.zw * 0.5) - box.zw * 0.5;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
void main() {
  vec3 cloth = clothAt(vPx);
  if (uPaperOn > 0.0) {
    float near = boxDistance(vPx - vec2(1.0, 3.0), uPaperBox);
    float far = boxDistance(vPx - vec2(7.0, 20.0), uPaperBox);
    float shadow = 0.20 * exp(-max(near, 0.0) * 0.22) + 0.24 * smoothstep(44.0, -14.0, far);
    cloth *= 1.0 - uPaperOn * shadow * mix(vec3(1.0, 0.86, 0.58), vec3(1.0), uNight);
  }
  color = vec4(cloth, 1.0);
}`;

// Coloured light that a drink throws on the cloth beside it.
export const GLOW_FRAGMENT = `${HEAD}
in vec2 vPx;
uniform vec4 uQuad;
uniform vec3 uDrink;
uniform float uStrength;
uniform float uSharp;
uniform vec2 uView;
uniform sampler2D uLight;
out vec4 color;
void main() {
  vec2 p = (vPx - uQuad.xy) / uQuad.zw * 2.0 - 1.0;
  float pool = exp(-dot(p, p) * 3.2);
  float web = texture(uLight, vec2(vPx.x, uView.y - vPx.y) / uView * 0.8 + 0.07).g;
  color = vec4(uDrink * uStrength * pool * (0.45 + 1.6 * web), 0.0);
}`;
