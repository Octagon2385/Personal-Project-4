// Shaders for everything made of glass or liquid: panels, tumblers, the straw, streams and drops.
import { CLOTH, HEAD } from './cloth.js';

// What lies behind a piece of glass: the cloth, then the receipt, then any glass panel in between.
const BEHIND = `
${CLOTH}
uniform sampler2D uPaper;
uniform vec4 uPaperBox;
uniform float uPaperOn;
uniform sampler2D uSoft;
uniform sampler2D uPanels;
uniform float uSeePanels;
uniform vec2 uSun; // towards the light

vec2 toUv(vec2 px) { return vec2(px.x, uView.y - px.y) / uView; }

vec3 sceneAt(vec2 px) {
  vec3 seen = clothAt(px);
  if (uPaperOn > 0.0) {
    vec2 at = (px - uPaperBox.xy) / uPaperBox.zw;
    if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) {
      vec4 paper = texture(uPaper, at);
      seen = mix(seen, paper.rgb, paper.a * uPaperOn);
    }
  }
  return seen;
}
vec3 behind(vec2 px) {
  vec3 seen = sceneAt(px);
  if (uSeePanels > 0.0) {
    vec4 panel = texture(uPanels, toUv(px));
    seen = seen * (1.0 - panel.a) + panel.rgb;
  }
  return seen;
}
// The same drink looks deeper where the light crosses more of it.
vec3 steep(vec3 light, vec3 drink, float path) {
  return light * pow(max(drink, vec3(0.012)), vec3(path));
}
`;

// Draws the scene small, ready to be blurred for frosted glass.
export const SCENE_FRAGMENT = `${HEAD}
in vec2 vPx;
out vec4 color;
${BEHIND}
void main() { color = vec4(sceneAt(vPx), 1.0); }`;

export const BLUR_FRAGMENT = `${HEAD}
in vec2 vPx;
uniform sampler2D uImage;
uniform vec2 uView;
uniform vec2 uStep;
out vec4 color;
void main() {
  vec2 at = vec2(vPx.x, uView.y - vPx.y) / uView;
  vec3 sum = texture(uImage, at).rgb * 0.1964;
  sum += (texture(uImage, at + uStep * 1.41).rgb + texture(uImage, at - uStep * 1.41).rgb) * 0.2969;
  sum += (texture(uImage, at + uStep * 3.29).rgb + texture(uImage, at - uStep * 3.29).rgb) * 0.0945;
  sum += (texture(uImage, at + uStep * 5.18).rgb + texture(uImage, at - uStep * 5.18).rgb) * 0.0104;
  color = vec4(sum, 1.0);
}`;

export const COPY_FRAGMENT = `${HEAD}
in vec2 vPx;
uniform sampler2D uImage;
uniform vec2 uView;
out vec4 color;
void main() { color = texture(uImage, vec2(vPx.x, uView.y - vPx.y) / uView); }`;

/* ---------- Panels: bars, buttons, trays and tubes ---------- */

export const PANEL_FRAGMENT = `${HEAD}
in vec2 vPx;
uniform float uTime;
uniform vec4 uBox;      // centre and half size
uniform float uRadius;
uniform vec4 uBox2;     // an optional second shape that melts into the first
uniform float uRadius2;
uniform float uMelt;
uniform float uAlpha;
uniform vec4 uTint;
uniform float uFrost;
uniform float uClear;   // how much of the rim stays clear, 0 to 1
uniform float uBevel;
uniform float uBend;
uniform float uShade;
uniform vec3 uTouch;    // where a finger rests, and how hard
uniform float uFill;    // how far liquid has run in from the left, 0 to 1
uniform vec4 uBands[14]; // colour, and where along the tube that colour ends
uniform int uBandCount;
uniform float uSlosh;
out vec4 color;
${BEHIND}

float box(vec2 p, vec2 size, float r) {
  vec2 q = abs(p) - size + r;
  vec2 o = max(q, 0.0);
  // Slightly squarer than a circle, so straight sides ease into the corner.
  float corner = pow(pow(o.x, 2.35) + pow(o.y, 2.35), 1.0 / 2.35);
  return min(max(q.x, q.y), 0.0) + corner - r;
}
float shape(vec2 p) {
  float d = box(p - uBox.xy, uBox.zw, uRadius);
  if (uMelt > 0.0) {
    float other = box(p - uBox2.xy, uBox2.zw, uRadius2);
    float h = max(uMelt - abs(d - other), 0.0) / uMelt;
    d = min(d, other) - h * h * h * uMelt / 6.0;
  }
  return d;
}

void main() {
  float d = shape(vPx);
  vec2 e = vec2(0.8, 0.0);
  vec2 out2 = vec2(shape(vPx + e.xy) - shape(vPx - e.xy), shape(vPx + e.yx) - shape(vPx - e.yx));
  out2 /= max(length(out2), 1e-4);
  float cover = smoothstep(0.55, -0.55, d * uSharp);

  // The shadow, with a bright line where the rim focuses the sun.
  float close = shape(vPx - vec2(0.0, 1.5));
  float far = shape(vPx - vec2(0.0, 12.0) + uSun * 5.0);
  float dark = uShade * (0.13 * exp(-max(close, 0.0) * 0.30) + 0.20 * smoothstep(30.0, -12.0, far));
  vec4 outside = vec4(mix(vec3(0.05, 0.12, 0.34), vec3(0.0, 0.01, 0.04), uNight) * dark, dark);
  float focus = exp(-pow((d - 6.0) / 4.5, 2.0)) * pow(max(dot(out2, -uSun), 0.0), 3.0) * 0.4;
  outside.rgb += focus * uShade * mix(vec3(0.20, 0.20, 0.17), vec3(0.16, 0.10, 0.04), uNight);
  if (cover <= 0.0) { color = outside * uAlpha; return; }

  float inward = clamp(-d / uBevel, 0.0, 1.0);
  float rise = 1.0 - inward;
  float dome = sqrt(max(1.0 - rise * rise, 0.0));
  vec3 normal = normalize(vec3(out2 * rise / max(dome, 0.16) * uBend, 1.0));
  vec3 ray = refract(vec3(0.0, 0.0, -1.0), normal, 1.0 / 1.5);
  vec2 shift = ray.xy / max(-ray.z, 0.2) * uBevel * (dome * 0.8 + 0.75);
  // A touch swells the glass, so what is under the finger looks bigger.
  vec2 pull = vPx - uTouch.xy;
  float near = uTouch.z * exp(-dot(pull, pull) / 2600.0);
  shift -= pull * near * 0.35;

  vec3 clear;
  if (inward < 0.999) {
    clear = vec3(sceneAt(vPx + shift * 0.96).r, sceneAt(vPx + shift).g, sceneAt(vPx + shift * 1.045).b);
  } else clear = sceneAt(vPx + shift);
  vec3 soft = texture(uSoft, toUv(vPx + shift)).rgb;
  // Cloth looks lovely bent sharply around the rim. Words only smear, so over paper the rim is frosted too.
  vec2 at = (vPx + shift - uPaperBox.xy) / uPaperBox.zw;
  float words = uPaperOn * step(0.0, min(at.x, at.y)) * step(max(at.x, at.y), 1.0);
  float frosted = uFrost * max(words, uClear > 0.0 ? smoothstep(uClear * 0.4, uClear + 0.35, inward) : 1.0);
  vec3 glass = mix(clear, soft, frosted);
  // At night the glass is smoked: the brighter the thing behind it, the more it holds back.
  float bright = smoothstep(0.16, 0.80, dot(glass, vec3(0.30, 0.59, 0.11)));
  glass /= 1.0 + uNight * uTint.a * bright * mix(4.5, 8.0, inward);
  glass = mix(glass, uTint.rgb, uTint.a * mix(0.10, 1.0, smoothstep(0.15, 1.0, inward)));

  // Drink inside a tube, one colour after another.
  if (uFill > 0.001 && uBandCount > 0) {
    float wall = min(3.0, uBox.w * 0.24);
    float inner = d + wall;
    float left = uBox.x - uBox.z + wall;
    float run = uBox.z * 2.0 - wall * 2.0;
    float across = (vPx.y - uBox.y) / max(uBox.w - wall, 1.0);
    float along = (vPx.x - left) / run;
    float front = uFill + (0.18 * across * across * uBox.w + uSlosh * across * 6.0 + sin(uTime * 3.0 + across * 2.0) * 0.4) / run;
    float wet = smoothstep(0.6, -0.6, inner * uSharp) * smoothstep(0.8, -0.8, (along - front) * run * uSharp);
    vec3 drink = uBands[0].rgb;
    for (int i = 0; i < uBandCount - 1; i++) {
      float swirl = sin(vPx.y * 0.33 + uTime * 0.9 + float(i) * 2.1) * 2.2 + sin(vPx.y * 0.13 - uTime * 0.6) * 1.6;
      drink = mix(drink, uBands[i + 1].rgb, smoothstep(-4.5, 4.5, (along - uBands[i].a) * run + swirl));
    }
    float thick = sqrt(max(1.0 - across * across, 0.0));
    vec3 body = mix(steep(soft, drink, 0.5 + 0.7 * thick), drink * mix(1.05, 1.0, uNight), mix(0.55, 0.88, uNight));
    body += drink * 0.14 * smoothstep(0.1, 1.0, across) * thick;
    body = mix(body, vec3(1.0), 0.07 * smoothstep(-0.30, -0.62, across) * smoothstep(-0.98, -0.70, across));
    glass = mix(glass, body, wet);
  }

  // Light on the glass, as on iOS 27: a darkened edge all round, and crisp highlights
  // along the top and bottom from a light straight above, and the touch.
  float facing = dot(out2, uSun);
  float upright = -out2.y; // 1 on a top edge, -1 on a bottom one
  float edge = smoothstep(2.6, 0.2, -d);
  glass *= 1.0 - mix(0.20, 0.34, uNight) * edge;
  float lip = smoothstep(1.0, 0.2, abs(d + 1.25));
  float shine = 0.08 + 0.92 * pow(max(upright, 0.0), 2.0) + 0.55 * pow(max(-upright, 0.0), 2.0);
  glass += lip * shine * mix(vec3(0.85), vec3(0.62, 0.55, 0.47), uNight);
  // A soft inner shade under the edge gives the pane its depth.
  glass *= 1.0 - 0.06 * smoothstep(1.5, 3.0, -d) * smoothstep(9.0, 3.0, -d);
  vec3 halfway = normalize(vec3(uSun * 0.9, 1.0));
  glass += pow(max(dot(normal, halfway), 0.0), 46.0) * (1.0 - inward) * mix(0.16, 0.11, uNight);
  glass += smoothstep(0.0, 1.0, rise) * rise * 0.03 * max(-facing, 0.0);
  glass += near * mix(vec3(0.42), vec3(0.42, 0.34, 0.26), uNight);
  color = mix(outside, vec4(glass, 1.0), cover) * uAlpha;
}`;

/* ---------- Tumblers ---------- */

export const TUMBLER_FRAGMENT = `${HEAD}
in vec2 vPx;
uniform float uTime;
uniform vec4 uGlass;   // middle of the base, half width at the rim, height
uniform vec3 uDrink;
uniform float uLevel;  // 0 empty, 1 full
uniform float uTilt;
uniform float uLean;    // how far the whole glass leans, in radians
uniform float uWave[17];
uniform float uIce;
uniform float uSeed;
uniform float uAlpha;
uniform float uChosen;
uniform float uStraw;
uniform float uClear;  // 1 lets the receipt show through sharply while a glass is carried over it
out vec4 color;
${BEHIND}

const float WALL = 0.060;
const float SQUASH = 0.150; // how flat circles look from this angle

float wave(float x) {
  float at = clamp((x * 0.5 + 0.5) * 16.0, 0.0, 15.999);
  int i = int(at);
  return mix(uWave[i], uWave[i + 1], fract(at));
}
float ringDistance(vec2 p, vec2 radii) {
  // Close enough to the true distance for a thin ring.
  float k = length(p / radii);
  return (k - 1.0) * k / max(length(p / (radii * radii)), 1e-3);
}
float roundedBox(vec2 p, vec2 size, float r) {
  vec2 q = abs(p) - size + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

void main() {
  float R = uGlass.z;
  vec2 standing = vec2(vPx.x - uGlass.x, uGlass.y - vPx.y) / R; // up is positive, one unit is half the rim
  vec2 lean = vec2(cos(uLean), sin(uLean));
  vec2 p = vec2(lean.x * standing.x - lean.y * standing.y, lean.y * standing.x + lean.x * standing.y);
  float px = 1.0 / (R * uSharp);                          // size of a screen pixel here
  float H = uGlass.w / R;
  float along = clamp(p.y / H, 0.0, 1.0);
  float side = mix(0.80, 1.0, along);
  float baseLift = SQUASH * 0.80;
  float ex = clamp(p.x / 0.80, -1.0, 1.0);
  float base = baseLift * (1.0 - sqrt(1.0 - ex * ex));
  float rimTop = H + SQUASH * sqrt(max(1.0 - p.x * p.x, 0.0));

  // The outline.
  float d = max(abs(p.x) - side, base - p.y);
  // Ease the corner where the side meets the base.
  float corner = length(max(vec2(abs(p.x) - (side - 0.13), base + 0.13 - p.y), 0.0)) - 0.13;
  if (p.y < 0.35) d = max(d, corner);
  d = max(d, p.y - rimTop);
  float cover = smoothstep(0.6, -0.6, d / px);

  /* Shadow and coloured light on whatever the glass stands on. */
  vec2 s = (standing - vec2(0.16, 0.03)) / vec2(1.12, 0.26);
  float dark = 0.40 * exp(-dot(s, s) * 1.7);
  vec2 g = (standing - vec2(0.62, 0.05)) / vec2(1.30, 0.34);
  float pool = exp(-dot(g, g) * 1.6) * smoothstep(0.0, 0.25, uLevel);
  float web = texture(uLight, toUv(vPx) * 0.8 + 0.07).g;
  vec4 outside = vec4(vec3(0.02, 0.06, 0.20) * dark, dark);
  outside.rgb += uDrink * pool * (0.22 + 0.95 * web) * mix(0.55, 0.65, uNight);
  // A ring of light under the chosen glass.
  if (uChosen > 0.0) {
    float ring = ringDistance(standing - vec2(0.0, baseLift), vec2(1.16, 0.27));
    float halo = smoothstep(0.055, 0.0, abs(ring)) + 0.45 * exp(-abs(ring) * 7.0);
    outside.rgb += mix(uDrink, vec3(1.0), 0.25) * halo * uChosen * 0.85;
    outside.a = max(outside.a, halo * uChosen * 0.55);
  }

  /* The straw stands behind the front wall and bends where it enters the drink. */
  float floorY = 0.17 + SQUASH * 0.55;
  float surface = mix(floorY + 0.02, H - 0.20, uLevel);
  float strawIn = 0.0;
  vec3 strawColour = vec3(1.0);
  if (uStraw > 0.0) {
    vec2 a = vec2(-0.30, floorY + 0.06);
    vec2 b = vec2(0.50, H + 0.54) + vec2(0.0, (1.0 - uStraw) * 1.6);
    vec2 q = p;
    if (p.y < surface && uLevel > 0.02) q.x = p.x * 0.72 + 0.05;
    vec2 ab = b - a;
    float t = clamp(dot(q - a, ab) / dot(ab, ab), 0.0, 1.0);
    float off = length(q - a - ab * t);
    strawIn = smoothstep(0.6, -0.6, (off - 0.075) / px) * smoothstep(0.0, 0.25, uStraw);
    float lane = dot(q - a, normalize(vec2(-ab.y, ab.x))) / 0.075;
    float stripe = smoothstep(0.42, 0.58, abs(fract(t * 7.0 + lane * 0.16) - 0.5) * 2.0);
    strawColour = mix(vec3(0.99), uDrink * 0.9 + 0.08, stripe) * (1.06 - 0.42 * lane * lane);
  }
  if (cover <= 0.0) {
    color = mix(outside, vec4(strawColour, 1.0), strawIn) * uAlpha;
    return;
  }

  /* Clear glass first: the walls squeeze the view near the edges. */
  float u = clamp(p.x / side, -1.0, 1.0);
  vec2 centre = vec2(uGlass.x, vPx.y);
  float squeeze = pow(abs(u), 7.0) * sign(u);
  vec3 glass = behind(vPx - vec2(squeeze * R * 0.42, 0.0));
  glass *= mix(vec3(1.0), vec3(0.80, 0.89, 0.94), 0.25 + 0.6 * pow(abs(u), 5.0));
  glass = mix(glass, strawColour * 0.96, strawIn);

  /* The drink. */
  float inner = side - WALL;
  float hl = mix(0.80, 1.0, clamp(surface / H, 0.0, 1.0)) - WALL;
  float ux = clamp(p.x / hl, -1.0, 1.0);
  float arc = sqrt(max(1.0 - ux * ux, 0.0));
  float flat2 = SQUASH * hl;
  float ripple = wave(ux) + (uTilt * 0.55 + lean.y / lean.x * hl) * ux; // the surface stays level when the glass leans
  float back = surface + ripple * 0.72 + flat2 * arc;
  float front = surface + ripple - flat2 * arc;
  float bottom = floorY - SQUASH * 0.74 * sqrt(max(1.0 - pow(p.x / 0.745, 2.0), 0.0));
  float insideWall = smoothstep(0.8, -0.8, (abs(p.x) - inner) / px);
  float full = smoothstep(0.0, 0.03, uLevel);

  float body = insideWall * smoothstep(-0.8, 0.8, (p.y - bottom) / px) * smoothstep(0.8, -0.8, (p.y - front) / px) * full;
  if (body > 0.0) {
    float v = clamp(p.x / inner, -1.0, 1.0);
    float depth = sqrt(max(1.0 - v * v, 0.0));
    // A round glass of water is a strong lens: it shows the cloth squeezed and back to front.
    vec2 look = vec2(uGlass.x - asin(v * 0.985) * R * 1.05, vPx.y + (p.y - surface * 0.5) * R * 0.18);
    vec3 through = behind(mix(look, vPx, uClear * 0.75));
    vec3 drink = steep(through, uDrink, 0.30 + 0.85 * depth);
    float deep = clamp((front - p.y) / max(surface, 0.2), 0.0, 1.0);
    vec3 lit = uDrink * (mix(1.10, 0.78, deep) + 0.10) * mix(1.0, 1.15, uNight);
    drink = mix(drink, lit, mix(0.34, 0.68, uNight));
    // Sun comes in top left and gathers low on the right.
    float gather = exp(-pow((v - 0.50) / 0.34, 2.0) - pow((deep - 0.86) / 0.30, 2.0));
    drink += (uDrink * 0.55 + 0.14) * gather * mix(1.0, 0.7, uNight);
    drink *= 1.0 - 0.34 * pow(abs(v), 6.0);
    // Bubbles.
    vec2 cell = vec2(p.x * 5.0 + uSeed * 7.0, p.y * 5.0 - uTime * (0.34 + 0.12 * sin(uSeed * 40.0)));
    vec2 id = floor(cell);
    float dice = fract(sin(dot(id, vec2(12.99, 78.23)) + uSeed) * 43758.54);
    vec2 spot = fract(cell) - vec2(0.3 + 0.4 * dice, 0.5);
    float size = 0.05 + 0.09 * fract(dice * 9.7);
    float bead = smoothstep(size, size - 0.05, length(spot)) * step(0.72, dice);
    drink += bead * (0.16 + 0.26 * smoothstep(0.0, -size, spot.x + spot.y)) * smoothstep(0.0, 0.2, front - p.y);
    vec3 withStraw = mix(drink, strawColour * mix(uDrink, vec3(1.0), 0.25) * 0.95, strawIn * 0.72);
    glass = mix(glass, withStraw, body);
  }

  /* The top of the drink, seen from slightly above. */
  float top = insideWall * smoothstep(-0.8, 0.8, (p.y - front) / px) * smoothstep(0.8, -0.8, (p.y - back) / px) * step(abs(p.x), hl) * full;
  if (top > 0.0) {
    float t = (p.y - front) / max(back - front, 1e-3);
    vec3 skin = mix(uDrink * 0.80 + 0.06, mix(uDrink, vec3(1.0), 0.42), t * 0.85);
    skin += 0.30 * smoothstep(0.75, 1.0, sin(ux * 5.0 + t * 7.0 + uTime * 1.1 + uSeed * 9.0)) * t;
    skin *= mix(1.0, 0.72, uNight * (1.0 - t));
    glass = mix(glass, mix(skin, strawColour, strawIn * 0.95), top);
  }
  // Where the drink climbs the wall.
  float meniscus = smoothstep(1.5, 0.0, abs(p.y - front) / px / 1.3) * insideWall * step(abs(p.x), hl) * full;
  glass = mix(glass, mix(uDrink, vec3(1.0), 0.62), meniscus * 0.75);

  /* Ice. */
  for (int i = 0; i < 3; i++) {
    if (float(i) >= uIce) break;
    float k = float(i);
    float turn = 0.5 * sin(uSeed * 11.0 + k * 2.4) + uTilt * 0.8 + 0.05 * sin(uTime * (0.8 + k * 0.2) + k);
    vec2 c = vec2((k - 1.0) * 0.44 + 0.10 * sin(uSeed * 5.0 + k * 3.0), 0.0);
    c.x = clamp(c.x, -0.42, 0.42);
    float half2 = 0.235 - 0.02 * k;
    float floating = surface + wave(c.x) + (uTilt * 0.5 + lean.y / lean.x) * c.x - 0.10 - 0.05 * k;
    float resting = floorY + half2 * 0.92 + (k > 1.0 ? 0.40 : 0.0);
    c.y = max(floating, resting) + 0.012 * sin(uTime * 1.3 + k * 2.0);
    vec2 q = p - c;
    q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q;
    float cube = roundedBox(q, vec2(half2), 0.075);
    float on = smoothstep(0.8, -0.8, cube / px) * insideWall;
    if (on > 0.0) {
      vec2 toEdge = q / half2;
      vec3 seen = behind(vPx + toEdge * toEdge * toEdge * R * 0.30);
      float wetness = smoothstep(-0.02, 0.06, front - p.y) * full;
      vec3 ice = mix(seen * 0.92 + 0.09, mix(steep(seen, uDrink, 0.42), uDrink * 1.1 + 0.10, 0.36), wetness);
      float bevel = smoothstep(-0.075, 0.0, cube);
      ice += bevel * (0.32 + 0.36 * max(dot(normalize(q + 1e-4), normalize(vec2(uSun.x, -uSun.y))), 0.0));
      ice += 0.10 * smoothstep(0.02, 0.0, abs(q.x + q.y * 0.4 - 0.05)) + 0.10 * smoothstep(0.3, 1.0, toEdge.y * 0.6 - toEdge.x * 0.6);
      glass = mix(glass, ice, on * 0.82);
    }
  }

  /* The thick base throws bright and dark bands. */
  float inBase = smoothstep(0.8, -0.8, (p.y - bottom) / px);
  if (inBase > 0.0) {
    float b = clamp((p.y - base) / max(bottom - base, 0.02), 0.0, 1.0);
    vec3 heel = behind(vec2(uGlass.x - u * R * 0.7, vPx.y - (b - 0.5) * R * 0.9));
    heel = mix(heel, mix(heel, uDrink * 1.15 + 0.12, 0.62 * full), 1.0 - 0.45 * b);
    heel *= 0.80 + 0.36 * smoothstep(0.25, 0.75, b);
    heel += 0.50 * smoothstep(0.24, 0.0, abs(b - 0.34)) * smoothstep(0.95, 0.2, abs(u - 0.30));
    glass = mix(glass, heel, inBase);
  }

  /* Reflections. */
  float edge = pow(abs(u), 16.0);
  glass = mix(glass, glass * 0.70, smoothstep(0.86, 0.95, abs(u)) * (1.0 - edge) * 0.55);
  glass += edge * mix(0.42, 0.24, uNight);
  float reach = smoothstep(0.10, 0.24, along) * smoothstep(0.96, 0.80, along);
  float streak = smoothstep(0.045, 0.0, abs(u + 0.70) - 0.045) * reach;
  float thin = smoothstep(0.02, 0.0, abs(u + 0.53) - 0.010) * smoothstep(0.35, 0.45, along) * smoothstep(0.90, 0.80, along);
  float far = smoothstep(0.03, 0.0, abs(u - 0.80) - 0.014) * smoothstep(0.18, 0.4, along) * smoothstep(0.86, 0.6, along);
  glass += (streak * 0.50 + thin * 0.26 + far * 0.36) * mix(vec3(1.0), vec3(1.0, 0.84, 0.62) * 0.8, uNight);

  /* The rim. */
  vec2 r = p - vec2(0.0, H);
  float ring = ringDistance(r, vec2(0.972, SQUASH * 0.93));
  float lip = smoothstep(0.034 + px, 0.034 - px, abs(ring));
  if (p.y > H - SQUASH * 1.2) {
    float lightAt = max(dot(normalize(r / vec2(1.0, SQUASH) + 1e-4), normalize(vec2(uSun.x, -uSun.y))), 0.0);
    vec3 lipColour = mix(glass * 1.08 + 0.13, vec3(1.0), 0.18 + 0.68 * pow(lightAt, 6.0) + 0.25 * pow(max(-r.y / SQUASH, 0.0), 2.0));
    glass = mix(glass, lipColour, lip * 0.88);
  }
  color = mix(mix(outside, vec4(strawColour, 1.0), strawIn), vec4(glass, 1.0), cover) * uAlpha;
}`;

/* ---------- The straw and streams: a strip that follows a path ---------- */

export const RIBBON_VERTEX = `${HEAD}
layout(location = 0) in vec4 aPoint; // position, across (-1 to 1), distance along
layout(location = 1) in vec3 aSide;  // direction across, half width
uniform vec2 uView;
out vec2 vPx;
out float vAcross;
out float vAlong;
out vec2 vSide;
out float vWide;
void main() {
  vPx = aPoint.xy;
  vAcross = aPoint.z;
  vAlong = aPoint.w;
  vSide = aSide.xy;
  vWide = aSide.z;
  vec2 clip = vPx / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

export const RIBBON_FRAGMENT = `${HEAD}
in vec2 vPx;
in float vAcross;
in float vAlong;
in vec2 vSide;
in float vWide;
uniform float uTime;
uniform float uHead;     // drink fills the strip between tail and head
uniform float uTail;
uniform float uLength;
uniform float uWall;     // 0 for a bare stream, or the share of the width taken by the straw's wall
uniform float uAlpha;
uniform vec4 uBands[14]; // colours, repeated along the strip
uniform int uBandCount;
uniform float uBandLength;
uniform float uDrift;
uniform float uShadow;  // draws only a soft shadow
out vec4 color;
${BEHIND}
void main() {
  if (uShadow > 0.0) {
    float reach = length(vec2(vAcross, max(max(-vAlong, vAlong - uLength), 0.0) / vWide));
    float dark = uShadow * pow(max(1.0 - reach * reach, 0.0), 2.0);
    color = vec4(mix(vec3(0.04, 0.10, 0.32), vec3(0.0, 0.0, 0.02), uNight) * dark, dark) * uAlpha;
    return;
  }
  float px = 1.0 / (vWide * uSharp);
  float cover = smoothstep(1.0, 1.0 - 1.6 * px, abs(vAcross));
  // Round ends.
  float past = max(-vAlong, vAlong - uLength);
  float a = vAcross;
  if (past > 0.0) { a = length(vec2(vAcross, past / vWide)); cover = smoothstep(1.0, 1.0 - 1.6 * px, a); }
  if (uWall <= 0.0) {
    float tip = min(vAlong - uTail, uHead - vAlong) / vWide;
    if (tip < 1.0) { a = length(vec2(vAcross, 1.0 - max(tip, -0.2))); cover *= smoothstep(1.0, 1.0 - 1.6 * px, a) * step(0.0, tip + 0.02); }
  }
  if (cover <= 0.0) discard;
  float round2 = sqrt(max(1.0 - a * a, 0.0));
  vec3 normal = vec3(vSide * vAcross, round2);
  vec2 shift = -vSide * vAcross * abs(vAcross) * vWide * 1.5;
  vec3 seen = behind(vPx + shift);

  float place = (vAlong - uDrift) / uBandLength;
  float at = mod(place, float(uBandCount));
  int i = int(at);
  vec3 drink = uBands[i].rgb;
  vec3 next = uBands[(i + 1) % uBandCount].rgb;
  float swirl = 0.05 * sin(vAcross * 4.0 + uTime * 2.0);
  drink = mix(drink, next, smoothstep(0.86, 1.0, fract(at) + swirl));

  vec3 glass = seen;
  float inside = 1.0 - uWall;
  if (uWall > 0.0) {
    glass = mix(seen * 0.97 + 0.03, vec3(0.93, 0.97, 1.0), mix(0.16, 0.05, uNight));
    glass *= 1.0 - 0.34 * smoothstep(0.55, 0.92, abs(vAcross)) * (1.0 - smoothstep(0.92, 1.0, abs(vAcross)));
  }
  float ends = smoothstep(uHead + 0.5, uHead - 0.5, vAlong + (vAcross * vAcross) * 3.0) * smoothstep(uTail - 0.5, uTail + 0.5, vAlong - vAcross * vAcross * 3.0);
  float wet = uWall > 0.0 ? smoothstep(inside + px, inside - px, abs(vAcross)) * ends : 1.0;
  if (wet > 0.0) {
    float across = vAcross / inside;
    float thick = sqrt(max(1.0 - across * across, 0.0));
    vec3 body = mix(steep(seen, drink, 0.35 + 0.65 * thick), drink * 1.02, mix(0.62, 0.78, uNight));
    float low = dot(normal.xy, -uSun);
    body += drink * 0.42 * smoothstep(0.10, 0.80, low);
    body *= 1.0 - 0.24 * smoothstep(0.15, 0.85, -low);
    // Bubbles carried along.
    float b = fract((vAlong - uTime * 46.0) / 74.0);
    float bead = smoothstep(0.30, 0.18, length(vec2((b - 0.5) * 74.0 / vWide, across - 0.15)));
    body = mix(body, mix(drink, vec3(1.0), 0.55), bead * 0.6 * step(0.0, uWall - 0.001));
    glass = mix(glass, body, wet);
  }
  float lightAt = dot(normal, normalize(vec3(uSun * 0.95, 0.72)));
  glass += pow(max(lightAt, 0.0), 26.0) * mix(0.95, 0.62, uNight);
  glass += pow(max(dot(normal, normalize(vec3(-uSun * 0.95, 0.55))), 0.0), 30.0) * 0.28;
  color = vec4(glass, 1.0) * cover * uAlpha;
}`;

/* ---------- Drops ---------- */

export const DROP_VERTEX = `${HEAD}
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aDrop;   // position, radius, stretch
layout(location = 2) in vec4 aColour; // colour and strength
layout(location = 3) in vec2 aWay;    // direction of travel
uniform vec2 uView;
out vec2 vPx;
out vec2 vLocal;
out vec4 vColour;
out float vSize;
out vec2 vWay;
void main() {
  vec2 q = aCorner * 2.0 - 1.0;
  vLocal = q * 1.25;
  vec2 side = vec2(-aWay.y, aWay.x);
  vPx = aDrop.xy + (aWay * q.x * aDrop.w + side * q.y / sqrt(aDrop.w)) * aDrop.z * 1.25;
  vColour = aColour;
  vSize = aDrop.z;
  vWay = aWay;
  vec2 clip = vPx / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

export const DROP_FRAGMENT = `${HEAD}
in vec2 vPx;
in vec2 vLocal;
in vec4 vColour;
in float vSize;
in vec2 vWay;
out vec4 color;
${BEHIND}
void main() {
  float r = length(vLocal);
  float px = 1.0 / (max(vSize, 0.5) * uSharp);
  float cover = smoothstep(1.0 + px, 1.0 - px, r);
  if (cover <= 0.0) discard;
  float up = sqrt(max(1.0 - r * r, 0.0));
  vec2 flat2 = vWay * vLocal.x + vec2(-vWay.y, vWay.x) * vLocal.y;
  vec3 normal = vec3(flat2, up);
  vec3 seen = behind(vPx - flat2 * vSize * 1.7);
  vec3 body = mix(steep(seen, vColour.rgb, 0.3 + 0.7 * up), vColour.rgb, 0.58);
  body += vColour.rgb * 0.5 * smoothstep(0.1, 0.9, dot(flat2, -uSun));
  body += pow(max(dot(normal, normalize(vec3(uSun * 0.9, 0.8))), 0.0), 34.0) * 1.0;
  color = vec4(body, 1.0) * cover * vColour.a;
}`;
