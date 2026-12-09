"use client";

import { useEffect, useRef } from "react";
import type { RefObject } from "react";

export type FieldPhase = "idle" | "busy" | "done";

type FieldBackgroundProps = {
  containerRef: RefObject<HTMLElement | null>;
  phase: FieldPhase;
};

const MAX = 8;

// Glow strength of a person's light: an empty row sits at GLOW_BASE, and typing
// or filling an address adds a boost on top. The boost used to be +0.3 (typed)
// and +0.75 (address filled); GLOW_BOOST_KEEP keeps only 25% of it (75% dimmer).
const GLOW_BASE = 0.5;
const GLOW_BOOST_KEEP = 0.25;
const glowTarget = (level: number): number => {
  const full = level >= 2 ? 1.25 : level === 1 ? 0.8 : GLOW_BASE;
  return GLOW_BASE + (full - GLOW_BASE) * GLOW_BOOST_KEEP;
};

const VERT = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uCount;
uniform float uDpr;
uniform vec2 uPos[${MAX}];
uniform vec3 uCol[${MAX}];
uniform float uPow[${MAX}];
uniform vec2 uMouse;
uniform float uMouseOn;
uniform vec2 uCenter;
uniform float uPulse;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = frag / uRes.y;

  vec3 tint = vec3(0.0);
  float light = 0.0;
  for (int i = 0; i < ${MAX}; i++) {
    if (float(i) >= uCount) break;
    vec2 d = uv - uPos[i];
    float r2 = dot(d, d);
    float g = uPow[i] * (0.35 * exp(-r2 * 55.0) + 0.0045 / (r2 + 0.012));
    tint += uCol[i] * g;
    light += g;
  }

  vec3 col = vec3(0.027, 0.031, 0.051);
  col += (1.0 - exp(-tint * 0.9)) * 0.55;

  vec2 md = uv - uMouse;
  float m = uMouseOn * 0.0035 / (dot(md, md) + 0.008);
  col += vec3(0.38, 0.42, 0.8) * m * 0.1;

  float ring = 0.0;
  if (uPulse >= 0.0) {
    float rr = length(uv - uCenter);
    float front = uPulse * 0.75;
    float x = (rr - front) * 16.0;
    ring = exp(-x * x) * exp(-uPulse * 1.4);
  }
  col += vec3(1.0, 0.97, 0.9) * ring * 0.18;

  // dot matrix revealed by the light
  float cell = 16.0 * uDpr;
  vec2 gp = mod(frag, cell) - cell * 0.5;
  float dm = smoothstep(1.5 * uDpr, 0.6 * uDpr, length(gp));
  vec3 dc = mix(vec3(0.62, 0.66, 0.85), tint / max(light, 0.001), clamp(light * 1.6, 0.0, 1.0));
  float lit = 0.05 + min(light, 1.4) * 0.9 + m * 0.7 + ring * 1.6;
  col += dc * dm * lit * 0.55;

  col *= 1.0 - 0.35 * length(frag / uRes - 0.5);
  col += (hash(frag + fract(uTime) * 100.0) - 0.5) * 0.018;

  gl_FragColor = vec4(col, 1.0);
}
`;

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  const n = parseInt(value.length === 3 ? value.replace(/./g, "$&$&") : value, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn(gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export default function FieldBackground({ containerRef, phase }: FieldBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef<FieldPhase>(phase);
  phaseRef.current = phase;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = containerRef.current;
    if (!canvas || !wrap) return;

    const gl = canvas.getContext("webgl", {
      antialias: false,
      alpha: false,
      powerPreference: "low-power",
    });
    if (!gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn(gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const attr = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(attr);
    gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(program, name);
    const uRes = u("uRes");
    const uTime = u("uTime");
    const uCount = u("uCount");
    const uDpr = u("uDpr");
    const uPos = u("uPos[0]");
    const uCol = u("uCol[0]");
    const uPow = u("uPow[0]");
    const uMouse = u("uMouse");
    const uMouseOn = u("uMouseOn");
    const uCenter = u("uCenter");
    const uPulse = u("uPulse");

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 1;
    let h = 1;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = wrap.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);

    const mouse = { x: 0.5 * w, y: 0.5 * h, tx: 0.5 * w, ty: 0.5 * h, on: 0, ton: 0 };
    const onMove = (event: PointerEvent) => {
      if (reduce) return;
      const rect = wrap.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
      mouse.tx = x;
      mouse.ty = y;
      mouse.ton = inside ? 1 : 0;
    };
    const onLeave = () => {
      mouse.ton = 0;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);

    const pos = new Float32Array(MAX * 2);
    const col = new Float32Array(MAX * 3);
    const pw = new Float32Array(MAX);
    let join = 0;
    let pulseStart = -1;
    let lastPhase: FieldPhase = phaseRef.current;
    let last = performance.now();
    let raf = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;

      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = reduce ? 0 : now / 1000;

      const wrapRect = wrap.getBoundingClientRect();
      const stops = wrap.querySelectorAll<HTMLElement>(".stop");
      const count = Math.min(stops.length, MAX);

      const centers: Array<[number, number]> = [];
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < count; i++) {
        const dot = stops[i].querySelector(".dot") ?? stops[i];
        const r = dot.getBoundingClientRect();
        const x = r.left + r.width / 2 - wrapRect.left;
        const y = r.top + r.height / 2 - wrapRect.top;
        centers.push([x, y]);
        cx += x;
        cy += y;
      }
      if (count) {
        cx /= count;
        cy /= count;
      }

      const phaseNow = phaseRef.current;
      if (phaseNow !== lastPhase) {
        if (phaseNow === "done" && lastPhase === "busy") pulseStart = t;
        lastPhase = phaseNow;
      }
      const joinTarget = reduce ? 0 : phaseNow === "busy" ? 1 : 0;
      join += (joinTarget - join) * (1 - Math.exp(-dt * 3.2));

      for (let i = 0; i < count; i++) {
        const [x, y] = centers[i];
        const wobble = reduce ? 0 : Math.sin(t * 1.3 + i * 2.1) * 3 * (1 - join);
        const px = x + (cx - x) * join * 0.94 + wobble;
        const py = y + (cy - y) * join * 0.94 + Math.cos(t * 1.1 + i * 1.7) * 3 * (1 - join);
        pos[i * 2] = px / h;
        pos[i * 2 + 1] = 1 - py / h;

        const level = Number(stops[i].dataset.level ?? 0);
        const target = glowTarget(level);
        pw[i] += (target - pw[i]) * (1 - Math.exp(-dt * 6));

        const [r, g, b] = hexToRgb(stops[i].dataset.color || "#ffffff");
        col[i * 3] = r;
        col[i * 3 + 1] = g;
        col[i * 3 + 2] = b;
      }

      mouse.x += (mouse.tx - mouse.x) * (1 - Math.exp(-dt * 10));
      mouse.y += (mouse.ty - mouse.y) * (1 - Math.exp(-dt * 10));
      mouse.on += (mouse.ton - mouse.on) * (1 - Math.exp(-dt * 4));

      let pulse = -1;
      if (pulseStart >= 0) {
        pulse = t - pulseStart;
        if (pulse > 3.2) {
          pulse = -1;
          pulseStart = -1;
        }
      }

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uCount, count);
      gl.uniform1f(uDpr, dpr);
      gl.uniform2fv(uPos, pos);
      gl.uniform3fv(uCol, col);
      gl.uniform1fv(uPow, pw);
      gl.uniform2f(uMouse, mouse.x / h, 1 - mouse.y / h);
      gl.uniform1f(uMouseOn, mouse.on);
      gl.uniform2f(uCenter, cx / h, 1 - cy / h);
      gl.uniform1f(uPulse, pulse);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      // No loseContext(): React strict mode re-runs this effect on the same canvas.
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buffer);
    };
  }, [containerRef]);

  return <canvas ref={canvasRef} className="field-canvas" aria-hidden="true" />;
}
