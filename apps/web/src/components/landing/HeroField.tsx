"use client";

import { useEffect, useRef, useState } from "react";
import {
  HERO_FIELD_ACCENT_PATHS,
  HERO_FIELD_INK_PATHS,
  HERO_FIELD_PORTRAIT_ACCENT_PATHS,
  HERO_FIELD_PORTRAIT_INK_PATHS,
} from "./heroFieldPaths";

const VERTEX_SOURCE = `
attribute vec2 aPosition;
varying vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const FRAGMENT_SOURCE = `
precision highp float;

uniform vec2 uResolution;
uniform float uSeed;
uniform float uTime;
uniform float uDensity;
uniform float uScale;
uniform float uQuiet;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uAccent;

varying vec2 vUv;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    value += amp * vnoise(p);
    p = ROT * p * 2.03;
    amp *= 0.5;
  }
  return value;
}

float flowField(vec2 p, float seed, float drift) {
  vec2 q = p * uScale * 0.24 + vec2(drift, -drift * 0.6);
  vec2 w1 = vec2(
    fbm(q * 1.15 + vec2(0.0, drift * 0.7) + vec2(seed, seed)),
    fbm(q * 1.15 + vec2(5.2, 1.3 - drift * 0.5) + vec2(seed, seed))
  ) - 0.5;
  vec2 w2 = vec2(
    fbm(q * 2.30 + w1 * 2.4 + vec2(1.7, 9.2) + vec2(seed, seed)),
    fbm(q * 2.30 + w1 * 2.4 + vec2(8.3, 2.8) + vec2(seed, seed))
  ) - 0.5;
  vec2 wp = q + w1 * 1.9 + w2 * 0.9;
  return fbm(wp * 1.6 + vec2(seed, seed));
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = frag / uResolution;

  float aspect = uResolution.x / uResolution.y;
  float narrow = clamp(1.0 - (aspect - 0.55) / 0.75, 0.0, 1.0);
  float base = min(uResolution.x, uResolution.y);
  vec2 p = (frag - 0.5 * uResolution) / base;

  float seed = uSeed * 3.17;
  float drift = uTime * 0.035;

  float field = flowField(p, seed, drift);
  float eps = 0.004;
  float gx = flowField(p + vec2(eps, 0.0), seed, drift) - flowField(p - vec2(eps, 0.0), seed, drift);
  float gy = flowField(p + vec2(0.0, eps), seed, drift) - flowField(p - vec2(0.0, eps), seed, drift);
  float gradMag = max(length(vec2(gx, gy)) / (2.0 * eps), 0.0001);

  float levels = 9.0;
  float scaled = field * levels;
  float band = floor(scaled + 0.5);
  float distanceToContour = abs(scaled - band) / (gradMag * levels);
  float lineWidth = mix(0.0026, 0.0013, uDensity);
  float line = 1.0 - smoothstep(lineWidth * 0.35, lineWidth, distanceToContour);

  float bandPhase = fract(band * 0.61803398875 + seed * 0.0001);
  float isAccent = step(bandPhase, 0.18);

  float quietMask = mix(0.04, 1.0, smoothstep(uQuiet - 0.18, uQuiet + 0.26, uv.x));
  quietMask = mix(quietMask, 1.0, narrow);

  vec3 color = uPaper;
  color = mix(color, uInk, smoothstep(0.04, 0.28, line * quietMask));
  color = mix(color, uAccent, smoothstep(0.02, 0.22, line * isAccent * quietMask));

  float presence = mix(1.0, 0.20, narrow);
  float fromTop = 1.0 - uv.y;
  float topFade = mix(1.0, smoothstep(0.04, 0.36, fromTop), narrow);
  color = mix(uPaper, color, presence * topFade);

  float edgeFade = smoothstep(0.0, 0.035, uv.x) * smoothstep(0.0, 0.035, 1.0 - uv.x);
  color = mix(uPaper, color, edgeFade);

  gl_FragColor = vec4(color, 1.0);
}
`;

const MAX_PIXELS = 2_400_000;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Unable to create shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? "Shader compile failed");
  }
  return shader;
}

function parseColor(value: string): [number, number, number] {
  const hex = value.trim().replace("#", "");
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex;
  return [
    parseInt(full.slice(0, 2), 16) / 255,
    parseInt(full.slice(2, 4), 16) / 255,
    parseInt(full.slice(4, 6), 16) / 255,
  ];
}

export function HeroFieldFallback() {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden"
      style={{ backgroundColor: "var(--color-background)", containerType: "size" }}
    >
      <div className="absolute inset-0 [@container(max-aspect-ratio:1/1)]:[mask-image:linear-gradient(to_bottom,transparent_0,transparent_4%,black_36%,black_100%)]">
        <div className="absolute inset-0 [mask-image:linear-gradient(to_right,transparent_0,black_3.5%,black_96.5%,transparent_100%)]">
          <div className="absolute inset-0 [mask-image:linear-gradient(to_right,transparent_0,transparent_38%,rgba(0,0,0,0.04)_45%,rgba(0,0,0,0.64)_50%,black_53%,black_100%)] [@container(max-aspect-ratio:1/1)]:[mask-image:none]">
            <svg
              viewBox="0 0 2600 1000"
              preserveAspectRatio="xMidYMid slice"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-full w-full opacity-[0.82] [@container(max-aspect-ratio:1/1)]:hidden"
            >
              <g stroke="var(--color-foreground)" strokeWidth={2.4}>
                {HERO_FIELD_INK_PATHS.map((d) => (
                  <path key={d} d={d} />
                ))}
              </g>
              <g stroke="var(--color-primary)" strokeWidth={2.4}>
                {HERO_FIELD_ACCENT_PATHS.map((d) => (
                  <path key={d} d={d} />
                ))}
              </g>
            </svg>
            <svg
              viewBox="0 0 1000 1300"
              preserveAspectRatio="xMidYMid slice"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="hidden h-full w-full opacity-[0.573] [@container(max-aspect-ratio:1/1)]:block [@container(max-aspect-ratio:3/5)]:opacity-[0.25]"
            >
              <g stroke="var(--color-foreground)" strokeWidth={3}>
                {HERO_FIELD_PORTRAIT_INK_PATHS.map((d) => (
                  <path key={d} d={d} />
                ))}
              </g>
              <g stroke="var(--color-primary)" strokeWidth={3}>
                {HERO_FIELD_PORTRAIT_ACCENT_PATHS.map((d) => (
                  <path key={d} d={d} />
                ))}
              </g>
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HeroField() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl =
      canvas.getContext("webgl", {
        antialias: false,
        alpha: true,
        powerPreference: "low-power",
      }) ?? null;
    if (!gl) return;

    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;

    try {
      const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SOURCE);
      const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SOURCE);
      program = gl.createProgram();
      if (!program) throw new Error("Unable to create program");
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.bindAttribLocation(program, 0, "aPosition");
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) ?? "Program link failed");
      }
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    } catch {
      canvas.style.display = "none";
      return;
    }

    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(program);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const locations = {
      resolution: uniform("uResolution"),
      seed: uniform("uSeed"),
      time: uniform("uTime"),
      density: uniform("uDensity"),
      scale: uniform("uScale"),
      quiet: uniform("uQuiet"),
      paper: uniform("uPaper"),
      ink: uniform("uInk"),
      accent: uniform("uAccent"),
    };

    const styles = getComputedStyle(canvas);
    const paper = parseColor(styles.getPropertyValue("--color-background") || "#ffffff");
    const ink = parseColor(styles.getPropertyValue("--color-foreground") || "#1a1917");
    const accent = parseColor(styles.getPropertyValue("--color-primary") || "#b3261e");

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let frame = 0;
    let elapsed = 0;
    let lastTime = performance.now();
    let disposed = false;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      let width = Math.round(rect.width * ratio);
      let height = Math.round(rect.height * ratio);
      const total = width * height;
      if (total > MAX_PIXELS) {
        const shrink = Math.sqrt(MAX_PIXELS / total);
        width = Math.max(1, Math.round(width * shrink));
        height = Math.max(1, Math.round(height * shrink));
      }
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    };

    const render = () => {
      if (disposed) return;
      resize();
      const now = performance.now();
      const delta = Math.min(64, now - lastTime);
      lastTime = now;
      if (!motion.matches) elapsed += delta * 0.001 * 0.55;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(locations.resolution, canvas.width, canvas.height);
      gl.uniform1f(locations.seed, 12345);
      gl.uniform1f(locations.time, elapsed);
      gl.uniform1f(locations.density, 0.48);
      gl.uniform1f(locations.scale, 9);
      gl.uniform1f(locations.quiet, 0.56);
      gl.uniform3fv(locations.paper, paper);
      gl.uniform3fv(locations.ink, ink);
      gl.uniform3fv(locations.accent, accent);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const loop = () => {
      if (disposed) return;
      render();
      frame = requestAnimationFrame(loop);
    };

    const start = () => {
      if (frame !== 0 || disposed) return;
      lastTime = performance.now();
      frame = requestAnimationFrame(loop);
    };

    const stop = () => {
      if (frame === 0) return;
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const resizeObserver = new ResizeObserver(() => {
      render();
    });
    resizeObserver.observe(canvas);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) start();
        else stop();
      },
      { rootMargin: "120px" },
    );
    intersectionObserver.observe(canvas);

    render();
    setPainted(true);
    if (!motion.matches) start();

    return () => {
      disposed = true;
      stop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
    };
  }, []);

  return (
    <>
      <HeroFieldFallback />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-[180ms] ease-out ${painted ? "opacity-100" : "opacity-0"}`}
      />
    </>
  );
}
