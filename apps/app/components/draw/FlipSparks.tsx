"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A small burst of gold and blue sparks as a card turns over (liquid glass reading, 6 Dec). Our own WebGL, no library:
 * one canvas around the card, at most 96 sparks drawn in one call per frame, removed after 900 ms. Skipped (nothing
 * drawn) with reduced motion, Save-Data, or no WebGL. Purely decorative: hidden from screen readers.
 */
const COUNT = 96;
const LIFE_MS = 900;
const GOLD = [233 / 255, 180 / 255, 76 / 255];
const BLUE = [179 / 255, 203 / 255, 255 / 255];

// a = (angle, start radius px, travel px, size px); b = (delay 0..0.25, colour r, g, b)
const VERTEX = `
attribute vec4 a;
attribute vec4 b;
uniform float t;
uniform vec2 half;
uniform float dpr;
varying vec4 v;
void main() {
  float p = clamp((t - b.x) / (1.0 - b.x), 0.0, 1.0);
  float e = 1.0 - pow(1.0 - p, 3.0);
  vec2 dir = vec2(cos(a.x), sin(a.x));
  vec2 pos = dir * (a.y + a.z * e) + vec2(0.0, 36.0 * p * p);
  gl_Position = vec4(pos.x / half.x, -pos.y / half.y, 0.0, 1.0);
  gl_PointSize = a.w * dpr * (1.0 - 0.5 * p);
  float alpha = step(b.x, t) * pow(1.0 - p, 1.6);
  v = vec4(b.yzw * alpha, alpha);
}`;

const FRAGMENT = `
precision mediump float;
varying vec4 v;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float soft = smoothstep(0.5, 0.0, d);
  gl_FragColor = v * soft;
}`;

function allowed(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !conn?.saveData;
}

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
}

export function FlipSparks({ width, height }: { width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(() => !allowed());
  const w = width * 3;
  const h = height * 2;

  useEffect(() => {
    const canvas = ref.current;
    if (done || !canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) return setDone(true);
    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) return setDone(true);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return setDone(true);
    gl.useProgram(prog);

    // Sparks leave from around the card's edge, outward.
    const data = new Float32Array(COUNT * 8);
    const edge = Math.min(width, height) * 0.5;
    for (let i = 0; i < COUNT; i++) {
      const gold = i % 3 !== 0;
      const c = gold ? GOLD : BLUE;
      data.set([Math.random() * Math.PI * 2, edge * (0.7 + Math.random() * 0.5), 40 + Math.random() * 110, 2 + Math.random() * 3.5, Math.random() * 0.25, c[0]!, c[1]!, c[2]!], i * 8);
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const locA = gl.getAttribLocation(prog, "a");
    const locB = gl.getAttribLocation(prog, "b");
    gl.enableVertexAttribArray(locA);
    gl.vertexAttribPointer(locA, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(locB);
    gl.vertexAttribPointer(locB, 4, gl.FLOAT, false, 32, 16);
    gl.uniform2f(gl.getUniformLocation(prog, "half"), w / 2, h / 2);
    gl.uniform1f(gl.getUniformLocation(prog, "dpr"), dpr);
    const locT = gl.getUniformLocation(prog, "t");
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE); // additive light; colours are premultiplied in the shader
    gl.clearColor(0, 0, 0, 0);

    // Time-based, so the burst takes the same 900 ms at any frame rate.
    const start = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const t = (now - start) / LIFE_MS;
      if (t >= 1) return setDone(true);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(locT, t);
      gl.drawArrays(gl.POINTS, 0, COUNT);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [done, w, h, width, height]);

  if (done) return null;
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute" style={{ width: w, height: h, left: -width, top: -height / 2 }} />;
}
