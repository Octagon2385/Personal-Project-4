// Shaders for the tablecloth and the light that falls on it. Both canvases use them,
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
// Red is sun and leaf shade, green is the bright web that water throws, blue is folds in the cloth.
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

void main() {
  float t = uTime;
  vec2 p = vPx;
  // Leaves between the table and the sun.
  vec2 sway = vec2(sin(t * 0.23), cos(t * 0.19)) * 14.0;
  float leaves = noise((p + sway) * 0.0085) * 0.62 + noise((p * mat2(0.8, 0.6, -0.6, 0.8) - sway * 1.6) * 0.019) * 0.38;
  float sun = smoothstep(0.30, 0.62, leaves);
  // Candle light at dinner: warm in the middle, with a slow flicker.
  float flicker = 0.94 + 0.06 * noise(vec2(t * 2.1, 3.0)) - 0.03 * noise(vec2(t * 5.3, 9.0));
  float candle = exp(-pow(length((p - vec2(uView.x * 0.5, uView.y * 0.42)) / vec2(uView.x * 0.52 + 60.0, uView.y * 0.36)), 1.7)) * 0.86 * flicker;
  float web = ripples(p * 0.021, t * 0.8);
  float fold = noise(vec2(p.x * 0.0042 + p.y * 0.0026, p.y * 0.0011 - p.x * 0.0007) * 2.4 + 7.0);
  fold = mix(fold, noise(vec2(p.x * 0.0021 - p.y * 0.0062, p.x * 0.0013) * 2.0 + 21.0), 0.45);
  color = vec4(mix(sun, clamp(candle, 0.0, 1.0), uNight), web * 0.7, fold, 1.0);
}`;

// Gives clothAt(px): the finished cloth colour at a point.
export const CLOTH = `
uniform sampler2D uLight;
uniform vec2 uView;
uniform float uNight;
uniform float uSharp; // screen pixels per CSS pixel

const float CHECK = 72.0;

vec3 clothAt(vec2 px) {
  vec3 light = texture(uLight, vec2(px.x, uView.y - px.y) / uView).rgb;
  // Folds push the pattern around a little, so the checks are never ruler-straight.
  vec2 p = px - vec2(uView.x * 0.5, 0.0);
  p += (light.b - 0.5) * vec2(9.0, 6.0);
  vec2 band = abs(fract(p / CHECK) - 0.5);
  float edge = 0.75 / CHECK / uSharp + 0.004;
  vec2 dyed = smoothstep(0.25 - edge, 0.25 + edge, band);
  float depth = (dyed.x + dyed.y) * 0.5;
  // Threads show most where dyed and plain ones cross.
  float threads = sin((p.x + p.y) * 1.9) * 0.5 + sin(p.x * 3.1) * 0.25 + sin(p.y * 3.1) * 0.25;
  depth += threads * 0.045 * (0.35 + abs(dyed.x - dyed.y));
  float shade = (light.b - 0.5) * 0.34;

  vec3 day = mix(vec3(0.975, 0.985, 1.0), vec3(0.500, 0.665, 0.965), depth * 0.94);
  day *= mix(vec3(0.835, 0.890, 0.985), vec3(1.030, 1.018, 0.990), light.r);
  day += light.g * vec3(0.15, 0.15, 0.125) * (0.35 + 0.65 * light.r);
  day *= 1.0 + shade;

  vec3 dusk = mix(vec3(0.115, 0.175, 0.400), vec3(0.028, 0.052, 0.175), depth);
  dusk *= 0.62 + light.r * vec3(1.55, 0.95, 0.42);
  dusk += light.r * light.r * mix(vec3(0.52, 0.27, 0.07), vec3(0.23, 0.10, 0.02), depth);
  dusk += light.g * light.r * vec3(0.26, 0.15, 0.05);
  dusk *= 1.0 + shade;

  return mix(day, dusk, uNight);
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
