import { clamp01, type Place } from "./place";

export interface Picture {
  width: number;
  height: number;
  place: Place;
  /** The card light pours from: its centre and half sizes in px, and how strong (0–1). */
  light: { x: number; y: number; w: number; h: number; strength: number } | null;
  time: number;
  /** The world's roll, in radians. */
  spin: number;
  /** How far its colours lean to gold: 0 on a reading, 0.32 elsewhere. */
  warm: number;
  /** 0–1: the ring of ticks turning around it (Numbers). */
  dial: number;
  /** The most device pixels per CSS pixel to draw. */
  sharp: number;
}
export type Paint = (p: Picture) => void;
/** The sky behind the page: stars that twinkle, and two rings of light circling a whole world. */
export type PaintSky = (p: { width: number; height: number; time: number; sharp: number; ring: { x: number; y: number; r: number; strength: number } | null }) => void;

const HEAD = `#version 300 es
precision highp float;`;
const QUAD = `${HEAD}
in vec2 a; out vec2 v; uniform vec2 c, s, res;
void main() { v = a; vec2 p = c + a * s; gl_Position = vec4(p.x / res.x * 2. - 1., 1. - p.y / res.y * 2., 0, 1); }`;
// Smooth noise from a small texture (four at once): the graphics chip blends it, so it costs a fraction of working it out,
// and it comes out the same on every chip (worked out, some phones rounded it differently and left jagged patches).
// Superior Niko's colours: ice, violet, pink and peach, warmed a little towards Astro's gold.
const SHARED = `
uniform float warm;
uniform highp sampler3D noise;
vec4 n4(vec3 x) { vec3 i = floor(x), f = x - i; /* not fract(x): rounded apart from floor, it leaves hairlines */ return textureLod(noise, (i + f * f * (3. - 2. * f) + .5) / 32., 0.); }
float n(vec3 x) { return n4(x).a; }
vec3 ramp(float x, vec3 A, vec3 B, vec3 C, vec3 D) { x = fract(x) * 4.; float f = fract(x); f = f * f * (3. - 2. * f); return x < 1. ? mix(A, B, f) : x < 2. ? mix(B, C, f) : x < 3. ? mix(C, D, f) : mix(D, A, f); }
vec3 pal(float x) { return mix(ramp(x, vec3(.40, .82, 1.), vec3(.47, .42, 1.), vec3(1., .47, .79), vec3(1., .73, .52)), ramp(x, vec3(1., .60, .18), vec3(1., .80, .50), vec3(1., .40, .16), vec3(1., .68, .30)), warm); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }`;
// The world: threads of light inside glass. The rim, the detail and the shade are sized in pixels, so a huge, almost flat
// horizon looks like the same world as Today's round one. The shade below the edge keeps the words on it readable.
const WORLD = `${HEAD}
in vec2 v; out vec4 o; uniform float t, R, px, spin, dial, whole; uniform vec2 shade;${SHARED}
void main() {
  vec2 V = v * (R + 200.) / R; float r = length(V), an = atan(V.y, V.x), deep = (1. - r) * R; vec3 c = vec3(0);
  if (r < 1. + px) {
    float z = sqrt(max(0., 1. - r * r)), dens = max(1., R / 700.); vec3 N = vec3(rot(spin) * V, z);
    for (int i = 0; i < 4; i++) { float f = float(i), dp = 1. - .2 * f; vec3 p = N * dp; p.z = mix(p.z, -p.z, step(2.5, f));
      p.xz *= rot(t * .09 / dens * (1. + f * .35) + f); p.xy *= rot(t * .04 / dens - f * .7);
      vec3 q = p * 1.45 * dens + vec3(0, t * .04, f * 3.), w = n4(q * 1.3 + 7.).rgb - .5; q += w * 1.5;
      float g = 1. - abs(2. * n(q * 1.7) - 1.), th = pow(g, 17.) * 1.2 + pow(g, 5.) * .07; c += pal(p.y * .32 * dens + f * .17 + w.x * .7 + t * .02) * th * (1.1 - .2 * f) * .86; }
    float e = min(1., z * sqrt(R / 330.));
    c += (pal(e * .95 + an * .47746 + n(N * 2. * dens + t * .1) * .5 + t * .03) * pow(1. - e, 2.4) * 1.3 + pal(.55 + an * .15915) * pow(1. - e, 9.) * 1.1) * .55 + vec3(.4, .55, 1.) * exp(-r * r * 4.) * .06;
    c *= .82 * mix(1., .13, smoothstep(shade.x, shade.y, deep) * (1. - whole)) * smoothstep(1. + px, 1. - px, r);
  }
  float body = smoothstep(1. + px, 1. - px, r);
  c += pal(an * .47746 + t * .03) * exp(-max(0., -deep) / 62.) * .13 * (1. - body);
  if (dial > .01) { float A = an + t * .05, tk = abs(fract(A * 132. / 6.2832) - .5) * 2., sg = fract(an / 6.2832 * 3. - t * .018); vec3 b = vec3(.62, .74, 1.);
    c += dial * (b * smoothstep(px, -px, abs(r - 1.152) - .011) * smoothstep(.34, .2, tk) * .42 + b * smoothstep(px * 1.5, px * .4, abs(r - 1.06)) * .14
      + pal(an * .15915 + .3) * smoothstep(px * 1.7, px * .5, abs(r - 1.29)) * smoothstep(0., .02, sg) * smoothstep(.36, .3, sg) * .6); }
  c = 1. - exp(-c * 1.4); o = vec4(c + vec3(.012, .012, .02) * body, max(body, max(c.r, max(c.g, c.b))));
}`;
// The colours go round the angle a whole number of times, so there is no seam on the left.
// Light pouring from the edges of today's card.
const LIGHT = `${HEAD}
in vec2 v; out vec4 o; uniform float t, px, gain; uniform vec2 box;${SHARED}
float sd(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main() {
  float d = sd(v, box, .05); if (d < -.03 || dot(v, v) > 1.) { o = vec4(0); return; } // behind the card, and the empty corners
  float an = atan(v.y / box.y, v.x / box.x), D = max(d, 0.); vec3 c = vec3(0); vec2 dir = v / max(length(v), 1e-4);
  for (int i = 0; i < 4; i++) { float f = float(i); vec3 q = vec3(v * (2.3 + f * .5), f * 4. + t * .09); q.xy += dir * (-t * .07) * (1. + f * .3);
    vec3 w = n4(q * 1.2 + 7.).rgb - .5; q += w * 1.7; float g = 1. - abs(2. * n(q * 1.55) - 1.);
    c += pal(an * .15915 + f * .2 + w.x * .6 + t * .02) * (pow(g, 14.) * 1.5 + pow(g, 4.) * .13) * exp(-D * (8.6 - f * .8)); }
  c += pal(an * .15915 + t * .03) * exp(-D * 8.) * .36 + (pal(an * .15915 + t * .05) * .6 + .5) * exp(-D * 70.) * .9;
  c *= gain * smoothstep(-px * 2., px * 2., d + .004); c = 1. - exp(-c * 1.4); c *= smoothstep(1., .45, length(v)); o = vec4(c, max(c.r, max(c.g, c.b)));
}`;

// Stars: small round dots, each twinkling at its own pace.
const STAR = `${HEAD}
out float a; uniform vec2 res; uniform float t, q;
float r(float n) { return fract(sin(float(gl_VertexID) * 91.7 + n * 47.3) * 43758.5); }
void main() { float s = .5 + .5 * sin(t * (.4 + r(3.)) + r(3.) * 40.); a = (.15 + .75 * r(4.) * s * s) * .7; gl_PointSize = 2. * (1. + r(3.)) * q; gl_Position = vec4(r(1.) * 2. - 1., 1. - r(2.) * 2., 0, 1); }`;
const DOT = `${HEAD}
in float a; out vec4 o; void main() { vec3 k = vec3(.74, .84, 1.) * smoothstep(1., .2, length(gl_PointCoord * 2. - 1.)) * a; o = vec4(k, k.b); }`;
const BAND = `${HEAD}
in vec2 p; in float s; in vec4 k; out float u; out vec4 c; uniform vec2 res; void main() { u = s; c = k; gl_Position = vec4(p.x / res.x * 2. - 1., 1. - p.y / res.y * 2., 0, 1); }`;
const GLOW = `${HEAD}
in float u; in vec4 c; out vec4 o; void main() { vec3 k = min(vec3(1), c.rgb * (exp(-u * u * 34.) + exp(-u * u * 4.) * .22 * c.a) * c.a); o = vec4(k, max(k.r, max(k.g, k.b))); }`;

type GL = WebGL2RenderingContext;
function program(g: GL, vertex: string, fragment: string, first: string) {
  const p = g.createProgram();
  for (const [type, source] of [[g.VERTEX_SHADER, vertex], [g.FRAGMENT_SHADER, fragment]] as const) {
    const s = g.createShader(type)!;
    g.shaderSource(s, source);
    g.compileShader(s);
    g.attachShader(p, s);
  }
  g.bindAttribLocation(p, 0, first);
  g.linkProgram(p);
  if (!g.getProgramParameter(p, g.LINK_STATUS)) return null;
  const at = new Map<string, WebGLUniformLocation | null>();
  return { p, u: (name: string) => (at.has(name) ? at.get(name)! : (at.set(name, g.getUniformLocation(p, name)), at.get(name)!)) };
}
/** The noise: 32 × 32 × 32 random dots, always the same ones, repeating. */
function scatter(g: GL) {
  const dots = new Uint8Array(32 ** 3 * 4);
  let seed = 7;
  for (let i = 0; i < dots.length; i++) dots[i] = (seed = (seed * 48271) % 2147483647) >> 16;
  g.bindTexture(g.TEXTURE_3D, g.createTexture());
  g.texImage3D(g.TEXTURE_3D, 0, g.RGBA8, 32, 32, 32, 0, g.RGBA, g.UNSIGNED_BYTE, dots);
  g.texParameteri(g.TEXTURE_3D, g.TEXTURE_MIN_FILTER, g.LINEAR);
  g.texParameteri(g.TEXTURE_3D, g.TEXTURE_MAG_FILTER, g.LINEAR); // it repeats by itself
}
/** Makes the canvas the right size for this screen and clears it. */
function fresh(g: GL, width: number, height: number, q: number): [number, number] {
  const [w, h] = [Math.round(width * q), Math.round(height * q)];
  if (g.canvas.width !== w || g.canvas.height !== h) {
    g.canvas.width = w;
    g.canvas.height = h;
  }
  g.viewport(0, 0, w, h);
  g.disable(g.SCISSOR_TEST);
  g.clearColor(0, 0, 0, 0);
  g.clear(g.COLOR_BUFFER_BIT);
  return [w, h];
}

/** The sky's painter. Only asked for once the world's own has started, so the graphics chip is known to be there. */
export function createSky(canvas: HTMLCanvasElement): PaintSky | null {
  const g = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  const star = g && program(g, STAR, DOT, "none");
  const band = g && program(g, BAND, GLOW, "p");
  if (!g || !star || !band) return null;
  const [T, PARTS] = [Math.PI * 2, 180];
  const points = new Float32Array((PARTS + 1) * 14);
  g.enable(g.BLEND);
  g.blendFunc(g.ONE, g.ONE);
  const ribbon = g.createVertexArray();
  g.bindVertexArray(ribbon);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  for (const [name, size, from] of [["p", 2, 0], ["s", 1, 8], ["k", 4, 12]] as const) {
    const a = g.getAttribLocation(band.p, name);
    g.enableVertexAttribArray(a);
    g.vertexAttribPointer(a, size, g.FLOAT, false, 28, from);
  }
  g.bindVertexArray(null);
  return ({ width, height, time: t, sharp, ring }) => {
    const q = Math.min(sharp, window.devicePixelRatio || 1);
    fresh(g, width, height, q);
    g.useProgram(star.p);
    g.uniform1f(star.u("t"), t);
    g.uniform1f(star.u("q"), q);
    g.drawArrays(g.POINTS, 0, 120);
    if (!ring || ring.strength < 0.01) return;
    // Two tilted rings, one each way, with lights running along them. The world itself hides what passes in front of it.
    const big = clamp01((ring.r - 200) / 100);
    const [scale, lean, pitch] = [ring.r * (0.4 - 0.023 * big), 0.86 - 0.26 * big, 0.54 - 0.09 * big];
    g.useProgram(band.p);
    g.uniform2f(band.u("res"), width, height);
    g.bindVertexArray(ribbon);
    for (const r of [0, 1]) {
      const a = r ? -lean : lean;
      const at = (th: number): [number, number, number] => {
        const [px, z] = [Math.cos(th) * 3.7, Math.sin(th) * 3.7];
        const [x, y] = [px * Math.cos(a), px * Math.sin(a)];
        const [y2, z2] = [y * Math.cos(pitch) - z * Math.sin(pitch), z * Math.cos(pitch) + y * Math.sin(pitch)];
        const f = 13 / (13 - z2);
        return [ring.x + x * scale * f, ring.y - y2 * scale * f, z2 / 3.7];
      };
      let before = at(-T / PARTS);
      for (let i = 0, k = 0; i <= PARTS; i++) {
        const th = (i / PARTS) * T;
        const p = at(th);
        const [dx, dy] = [p[0] - before[0], p[1] - before[1]];
        const w = (5.4 * Math.min(1.2, 0.5 + scale / 150)) / (Math.hypot(dx, dy) || 1);
        before = p;
        const depth = p[2] * 0.5 + 0.5;
        let b = 0.12 + 0.38 * depth;
        let c = [0.6, 0.75, 1];
        for (const j of [0, 1]) {
          const behind = (((t * 0.36 + j * Math.PI + r - (r ? -1 : 1) * th) % T) + T) % T;
          const e = Math.exp(-behind * 3.2) * 1.2 * (0.4 + 0.6 * depth);
          if (e > 0.01) {
            const whiter = (e / (b + e)) * 0.6;
            c = c.map((v) => v + (1 - v) * whiter);
            b += e;
          }
        }
        for (const s of [-1, 1]) {
          points.set([p[0] - dy * w * s, p[1] + dx * w * s, s, c[0]!, c[1]!, c[2]!, Math.min(1.6, b) * 0.7 * ring.strength], k);
          k += 7;
        }
      }
      g.bufferData(g.ARRAY_BUFFER, points, g.DYNAMIC_DRAW);
      g.drawArrays(g.TRIANGLE_STRIP, 0, (PARTS + 1) * 2);
    }
    g.bindVertexArray(null);
  };
}

/** The painter for this canvas, or null where WebGL 2 isn't there or would run on the processor (no graphics chip), which slows the whole app. */
export function createPaint(canvas: HTMLCanvasElement): Paint | null {
  const g = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!g) return null;
  // Browsers often don't own up to drawing on the processor (6 pictures a second when measured), so the name decides.
  const named = g.getExtension("WEBGL_debug_renderer_info");
  const drawnBy = String(g.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : g.RENDERER));
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(drawnBy)) {
    g.getExtension("WEBGL_lose_context")?.loseContext();
    return null;
  }
  const world = program(g, QUAD, WORLD, "a");
  const light = program(g, QUAD, LIGHT, "a");
  if (!world || !light) return null;
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  g.enable(g.BLEND);
  g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
  scatter(g);

  return ({ width: W, height: H, place, light: from, time, spin, warm, dial, sharp }) => {
    const q = Math.min(sharp, window.devicePixelRatio || 1);
    const [w, h] = fresh(g, W, H, q);
    if (from && from.strength > 0.01) {
      const s = from.h * 1.95;
      g.useProgram(light.p);
      g.uniform2f(light.u("res"), W, H);
      g.uniform2f(light.u("c"), from.x, from.y);
      g.uniform2f(light.u("s"), s, -s);
      g.uniform2f(light.u("box"), (from.w - 3) / s, (from.h - 3) / s);
      g.uniform1f(light.u("px"), 1 / (s * q));
      g.uniform1f(light.u("gain"), 0.75 * from.strength);
      g.uniform1f(light.u("warm"), warm);
      g.uniform1f(light.u("t"), time);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }
    if (place.top >= H) return;
    // Only the strip with the world and its glow is worked out, however large the world is.
    const { radius: R, rise, whole } = place;
    const foot = Math.max(0, Math.floor((H - place.top - 2 * R - 190) * q));
    g.scissor(0, foot, w, Math.max(0, Math.min(h, Math.ceil((H - place.top + 190) * q)) - foot));
    g.enable(g.SCISSOR_TEST);
    g.useProgram(world.p);
    g.uniform1f(world.u("warm"), warm);
    g.uniform1f(world.u("dial"), dial);
    g.uniform2f(world.u("res"), W, H);
    g.uniform2f(world.u("c"), place.x, place.top + R);
    g.uniform2f(world.u("s"), R + 200, -(R + 200));
    g.uniform1f(world.u("R"), R);
    g.uniform1f(world.u("px"), 1 / (R * q));
    g.uniform1f(world.u("t"), time + 20);
    g.uniform1f(world.u("spin"), spin);
    g.uniform1f(world.u("whole"), whole);
    g.uniform2f(world.u("shade"), 26 + 34 * rise, 78 + 90 * rise);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  };
}
