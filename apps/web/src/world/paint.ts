import type { Place } from "./place";

export interface Picture {
  width: number;
  height: number;
  place: Place;
  /** The card light pours from: its centre and half sizes in px, and how strong (0–1). */
  light: { x: number; y: number; w: number; h: number; strength: number } | null;
  time: number;
  /** The world's roll, in radians. */
  spin: number;
  /** The whole world shows, so its lower half isn't darkened for words. */
  orb: boolean;
  /** The most device pixels per CSS pixel to draw. */
  sharp: number;
}
export type Paint = (p: Picture) => void;

const HEAD = `#version 300 es
precision highp float;`;
const QUAD = `${HEAD}
in vec2 a; out vec2 v; uniform vec2 c, s, res;
void main() { v = a; vec2 p = c + a * s; gl_Position = vec4(p.x / res.x * 2. - 1., 1. - p.y / res.y * 2., 0, 1); }`;
// Value noise, and Superior Niko's colours: ice, violet, pink and peach, warmed a little towards Astro's gold.
const SHARED = `
float h(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n(vec3 x) { vec3 i = floor(x), f = x - i; /* not fract(x): rounded apart from floor, it leaves hairlines */ f = f * f * (3. - 2. * f);
  return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
vec3 ramp(float x, vec3 A, vec3 B, vec3 C, vec3 D) { x = fract(x) * 4.; float f = fract(x); f = f * f * (3. - 2. * f); return x < 1. ? mix(A, B, f) : x < 2. ? mix(B, C, f) : x < 3. ? mix(C, D, f) : mix(D, A, f); }
vec3 pal(float x) { return mix(ramp(x, vec3(.40, .82, 1.), vec3(.47, .42, 1.), vec3(1., .47, .79), vec3(1., .73, .52)), ramp(x, vec3(1., .60, .18), vec3(1., .80, .50), vec3(1., .40, .16), vec3(1., .68, .30)), .32); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }`;
// The world: threads of light inside glass. The rim, the detail and the shade are sized in pixels, so a huge, almost flat
// horizon looks like the same world as Today's round one. The shade below the edge keeps the words on it readable.
const WORLD = `${HEAD}
in vec2 v; out vec4 o; uniform float t, R, px, spin; uniform vec2 shade;${SHARED}
void main() {
  vec2 V = v * (R + 200.) / R; float r = length(V), an = atan(V.y, V.x), deep = (1. - r) * R; vec3 c = vec3(0);
  if (r < 1. + px) {
    float z = sqrt(max(0., 1. - r * r)), dens = max(1., R / 700.); vec3 N = vec3(rot(spin) * V, z);
    for (int i = 0; i < 4; i++) { float f = float(i), dp = 1. - .2 * f; vec3 p = N * dp; p.z = mix(p.z, -p.z, step(2.5, f));
      p.xz *= rot(t * .09 / dens * (1. + f * .35) + f); p.xy *= rot(t * .04 / dens - f * .7);
      vec3 q = p * 1.45 * dens + vec3(0, t * .04, f * 3.), w = vec3(n(q * 1.3 + 7.), n(q * 1.3 + 19.), n(q * 1.3 + 31.)) - .5; q += w * 1.5;
      float g = 1. - abs(2. * n(q * 1.7) - 1.), th = pow(g, 17.) * 1.2 + pow(g, 5.) * .07; c += pal(p.y * .32 * dens + f * .17 + w.x * .7 + t * .02) * th * (1.1 - .2 * f) * .86; }
    float e = min(1., z * sqrt(R / 330.));
    c += (pal(e * .95 + an * .47746 + t * .03) * pow(1. - e, 2.4) * 1.3 + pal(.55 + an * .15915) * pow(1. - e, 9.) * 1.1) * .55 + vec3(.4, .55, 1.) * exp(-r * r * 4.) * .06;
    c *= .82 * mix(1., .13, smoothstep(shade.x, shade.y, deep)) * smoothstep(1. + px, 1. - px, r);
  }
  float body = smoothstep(1. + px, 1. - px, r);
  c += pal(an * .47746 + t * .03) * exp(-max(0., -deep) / 62.) * .13 * (1. - body);
  c = 1. - exp(-c * 1.4); o = vec4(c + vec3(.012, .012, .02) * body, max(body, max(c.r, max(c.g, c.b))));
}`;
// The colours go round the angle a whole number of times, so there is no seam on the left.
// Light pouring from the edges of today's card.
const LIGHT = `${HEAD}
in vec2 v; out vec4 o; uniform float t, px, gain; uniform vec2 box;${SHARED}
float sd(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main() {
  float d = sd(v, box, .05), an = atan(v.y / box.y, v.x / box.x), D = max(d, 0.); vec3 c = vec3(0); vec2 dir = v / max(length(v), 1e-4);
  for (int i = 0; i < 4; i++) { float f = float(i); vec3 q = vec3(v * (2.3 + f * .5), f * 4. + t * .09); q.xy += dir * (-t * .07) * (1. + f * .3);
    vec3 w = vec3(n(q * 1.2 + 7.), n(q * 1.2 + 19.), n(q * 1.2 + 31.)) - .5; q += w * 1.7; float g = 1. - abs(2. * n(q * 1.55) - 1.);
    c += pal(an * .15915 + f * .2 + w.x * .6 + t * .02) * (pow(g, 14.) * 1.5 + pow(g, 4.) * .13) * exp(-D * (8.6 - f * .8)); }
  c += pal(an * .15915 + t * .03) * exp(-D * 8.) * .36 + (pal(an * .15915 + t * .05) * .6 + .5) * exp(-D * 70.) * .9;
  c *= gain * smoothstep(-px * 2., px * 2., d + .004); c = 1. - exp(-c * 1.4); c *= smoothstep(1., .45, length(v)); o = vec4(c, max(c.r, max(c.g, c.b)));
}`;

/** The painter for this canvas, or null where WebGL 2 isn't there or would run on the processor (no graphics chip), which slows the whole app. `lost` is called if the graphics chip drops it later. */
export function createPaint(canvas: HTMLCanvasElement, lost: () => void): Paint | null {
  const g = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!g) return null;
  // Browsers often don't own up to drawing on the processor (6 pictures a second when measured), so the name decides.
  const named = g.getExtension("WEBGL_debug_renderer_info");
  const drawnBy = String(g.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : g.RENDERER));
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(drawnBy)) {
    g.getExtension("WEBGL_lose_context")?.loseContext();
    return null;
  }
  const program = (fragment: string) => {
    const p = g.createProgram();
    for (const [type, source] of [[g.VERTEX_SHADER, QUAD], [g.FRAGMENT_SHADER, fragment]] as const) {
      const s = g.createShader(type)!;
      g.shaderSource(s, source);
      g.compileShader(s);
      g.attachShader(p, s);
    }
    g.bindAttribLocation(p, 0, "a");
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) return null;
    const at = new Map<string, WebGLUniformLocation | null>();
    return { p, u: (name: string) => (at.has(name) ? at.get(name)! : (at.set(name, g.getUniformLocation(p, name)), at.get(name)!)) };
  };
  const world = program(WORLD);
  const light = program(LIGHT);
  if (!world || !light) return null;
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  g.enable(g.BLEND);
  g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
  g.enable(g.SCISSOR_TEST);
  canvas.addEventListener("webglcontextlost", lost, { once: true });

  return ({ width: W, height: H, place, light: from, time, spin, orb, sharp }) => {
    const q = Math.min(sharp, window.devicePixelRatio || 1);
    const w = Math.round(W * q);
    const h = Math.round(H * q);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    g.viewport(0, 0, w, h);
    g.scissor(0, 0, w, h);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    if (from && from.strength > 0.01) {
      const s = from.h * 1.95;
      g.useProgram(light.p);
      g.uniform2f(light.u("res"), W, H);
      g.uniform2f(light.u("c"), from.x, from.y);
      g.uniform2f(light.u("s"), s, -s);
      g.uniform2f(light.u("box"), (from.w - 3) / s, (from.h - 3) / s);
      g.uniform1f(light.u("px"), 1 / (s * q));
      g.uniform1f(light.u("gain"), 0.75 * from.strength);
      g.uniform1f(light.u("t"), time);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }
    if (place.top >= H) return;
    // Only the strip with the world and its glow is worked out, however large the world is.
    const { radius: R, rise } = place;
    const foot = Math.max(0, Math.floor((H - place.top - 2 * R - 190) * q));
    g.scissor(0, foot, w, Math.max(0, Math.min(h, Math.ceil((H - place.top + 190) * q)) - foot));
    g.useProgram(world.p);
    g.uniform2f(world.u("res"), W, H);
    g.uniform2f(world.u("c"), place.x, place.top + R);
    g.uniform2f(world.u("s"), R + 200, -(R + 200));
    g.uniform1f(world.u("R"), R);
    g.uniform1f(world.u("px"), 1 / (R * q));
    g.uniform1f(world.u("t"), time + 20);
    g.uniform1f(world.u("spin"), spin);
    if (orb) g.uniform2f(world.u("shade"), 1e5, 2e5);
    else g.uniform2f(world.u("shade"), 26 + 34 * rise, 78 + 90 * rise);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  };
}
