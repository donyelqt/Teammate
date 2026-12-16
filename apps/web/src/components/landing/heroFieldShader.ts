// Hero shader sources and GL helpers, moved verbatim from HeroField.tsx.
// Invariant: the traced fallback contours in heroFieldPaths.ts were
// generated from this exact shader at uTime 0 (levels 9, accent bands
// 2 and 5 via bandPhase <= 0.18, seed multiplier 3.17). Changing the
// shader without re-tracing breaks the first-paint match.

export const VERTEX_SOURCE = `
attribute vec2 aPosition;
varying vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const FRAGMENT_SOURCE = `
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

export function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Unable to create shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? "Shader compile failed");
  }
  return shader;
}

export function parseColor(value: string): [number, number, number] {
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
