import { useEffect, useRef, useState } from "react";

const VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);

  float t = u_time * 0.035;
  float n = noise(p * 2.2 + vec2(t, -t * 0.7));
  n += 0.5 * noise(p * 4.5 - vec2(t * 0.6, t * 0.4));

  float wash = smoothstep(1.1, 0.05, length(p - vec2(-0.15, 0.25)));
  float wash2 = smoothstep(1.25, 0.0, length(p - vec2(0.55, -0.35)));

  vec3 base = vec3(0.045, 0.055, 0.07);
  vec3 ice = vec3(0.35, 0.48, 0.62);
  vec3 mist = vec3(0.18, 0.24, 0.32);

  vec3 col = base;
  col += ice * (0.08 + 0.1 * n) * wash;
  col += mist * 0.12 * wash2;
  col += vec3(0.02, 0.03, 0.04) * n;

  float vignette = smoothstep(1.35, 0.35, length(p));
  col *= vignette;

  gl_FragColor = vec4(col, 1.0);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function AmbientShader() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [theme, setTheme] = useState(
    () => document.documentElement.dataset.theme || "dark",
  );

  useEffect(() => {
    const mo = new MutationObserver(() => {
      setTheme(document.documentElement.dataset.theme || "dark");
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const lightTheme = theme === "light";
    if (reduceMotion || lightTheme) {
      const paintStatic = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = window.innerWidth;
        const cssH = window.innerHeight;
        canvas.width = Math.floor(cssW * dpr);
        canvas.height = Math.floor(cssH * dpr);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const styles = getComputedStyle(document.documentElement);
        const fill =
          styles.getPropertyValue("--ambient-fill").trim() ||
          (lightTheme ? "#ebe4d8" : "#0c0e12");
        if (lightTheme) {
          const grad = ctx.createLinearGradient(0, 0, cssW * 0.2, cssH);
          grad.addColorStop(0, "#f7f2e9");
          grad.addColorStop(0.45, fill);
          grad.addColorStop(1, "#e4ddd0");
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = fill;
        }
        ctx.fillRect(0, 0, cssW, cssH);
      };
      paintStatic();
      window.addEventListener("resize", paintStatic);
      return () => window.removeEventListener("resize", paintStatic);
    }

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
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
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const loc = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "u_res");
    const uTime = gl.getUniformLocation(program, "u_time");

    let raf = 0;
    let running = true;
    const start = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.floor(window.innerWidth * dpr);
      const h = Math.floor(window.innerHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const onVisibility = () => {
      running = document.visibilityState === "visible";
      if (running) frame();
    };

    const frame = () => {
      if (!running) return;
      resize();
      const t = (performance.now() - start) / 1000;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      raf = requestAnimationFrame(frame);
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("resize", resize);
    frame();

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", resize);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
  }, [theme]);

  return (
    <canvas
      key={theme}
      className="ambient-shader"
      ref={canvasRef}
      aria-hidden
    />
  );
}
