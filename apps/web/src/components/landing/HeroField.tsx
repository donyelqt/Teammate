"use client";

import { useEffect, useRef, useState } from "react";
import {
  HERO_FIELD_ACCENT_PATHS,
  HERO_FIELD_INK_PATHS,
  HERO_FIELD_PORTRAIT_ACCENT_PATHS,
  HERO_FIELD_PORTRAIT_INK_PATHS,
} from "./heroFieldPaths";
import {
  FRAGMENT_SOURCE,
  VERTEX_SOURCE,
  compile,
  parseColor,
} from "./heroFieldShader";

const MAX_PIXELS = 2_400_000;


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
