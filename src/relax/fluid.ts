/**
 * Relax (#151, #178): faint liquid background, shared by Inkbreak and Inkfall. A small stable-fluids solver on
 * WebGL2 (velocity + pressure + dye fields in half-float textures), drawn
 * under the gameplay canvas.
 *
 * Render-only: the game pushes splats in, nothing is ever read back, so the
 * physics stays deterministic. `createFluid` returns null when WebGL2 or
 * float render targets are missing; the caller then keeps the flat
 * background.
 */

export type Rgb = [number, number, number];

export type Fluid = {
  /**
   * Push the liquid at a point. `x`,`y` in 0..1 (y down, like the field);
   * `dx`,`dy` in grid cells per second; `amount` of dye in `color`;
   * `radius` as a fraction of the field width.
   */
  splat(x: number, y: number, dx: number, dy: number, color: Rgb, amount: number, radius: number): void;
  /** Outward push from a point (brick break, explosion). */
  burst(x: number, y: number, strength: number, color: Rgb, amount: number, radius: number): void;
  /** Make the dye fade faster for a moment (life lost). */
  drain(seconds: number): void;
  step(dt: number): void;
  render(bg: Rgb, fg: Rgb, opacity: number): void;
  /** Halve the grid; false when already at the lowest quality. */
  degrade(): boolean;
  isLost(): boolean;
  dispose(): void;
};

const VERT = `#version 300 es
in vec2 p;
out vec2 uv;
void main() {
  uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
`;

const FRAG_SPLAT = `${HEAD}
uniform sampler2D uBase;
uniform vec2 uPoint;
uniform vec4 uValue;
uniform float uRadius;
uniform float uAspect;
uniform float uRadial;
uniform float uCap;
void main() {
  vec2 d = uv - uPoint;
  d.x *= uAspect;
  float k = exp(-dot(d, d) / uRadius);
  vec4 add = uValue;
  if (uRadial > 0.0) {
    float len = length(d);
    add.xy = len > 1e-5 ? (d / len) * uRadial : vec2(0.0);
  }
  vec4 v = texture(uBase, uv) + add * k;
  if (uCap > 0.0 && v.a > uCap) v *= uCap / v.a;
  o = v;
}`;

const FRAG_ADVECT = `${HEAD}
uniform sampler2D uVel;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uDt;
uniform float uKeep;
void main() {
  vec2 from = uv - uDt * texture(uVel, uv).xy * uTexel;
  o = uKeep * texture(uSrc, from);
}`;

const FRAG_DIVERGENCE = `${HEAD}
uniform sampler2D uVel;
uniform vec2 uTexel;
void main() {
  vec2 c = texture(uVel, uv).xy;
  float l = texture(uVel, uv - vec2(uTexel.x, 0.0)).x;
  float r = texture(uVel, uv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uVel, uv - vec2(0.0, uTexel.y)).y;
  float t = texture(uVel, uv + vec2(0.0, uTexel.y)).y;
  // Closed box: the liquid cannot leave through the edges.
  if (uv.x - uTexel.x < 0.0) l = -c.x;
  if (uv.x + uTexel.x > 1.0) r = -c.x;
  if (uv.y - uTexel.y < 0.0) b = -c.y;
  if (uv.y + uTexel.y > 1.0) t = -c.y;
  o = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}`;

const FRAG_PRESSURE = `${HEAD}
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexel;
void main() {
  float l = texture(uPressure, uv - vec2(uTexel.x, 0.0)).x;
  float r = texture(uPressure, uv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uPressure, uv - vec2(0.0, uTexel.y)).x;
  float t = texture(uPressure, uv + vec2(0.0, uTexel.y)).x;
  float div = texture(uDivergence, uv).x;
  o = vec4((l + r + b + t - div) * 0.25, 0.0, 0.0, 1.0);
}`;

const FRAG_GRADIENT = `${HEAD}
uniform sampler2D uPressure;
uniform sampler2D uVel;
uniform vec2 uTexel;
void main() {
  float l = texture(uPressure, uv - vec2(uTexel.x, 0.0)).x;
  float r = texture(uPressure, uv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uPressure, uv - vec2(0.0, uTexel.y)).x;
  float t = texture(uPressure, uv + vec2(0.0, uTexel.y)).x;
  vec2 v = texture(uVel, uv).xy - vec2(r - l, t - b);
  o = vec4(v, 0.0, 1.0);
}`;

/** Dye is premultiplied (rgb * a, a); tint the theme background with it. */
const FRAG_DISPLAY = `${HEAD}
uniform sampler2D uDye;
uniform vec2 uTexel;
uniform vec3 uBg;
uniform vec3 uFg;
uniform float uOpacity;
void main() {
  vec4 d = texture(uDye, uv);
  float a = clamp(d.a, 0.0, 1.0);
  vec3 ink = d.rgb / max(d.a, 1e-4);
  float l = texture(uDye, uv - vec2(uTexel.x, 0.0)).a;
  float r = texture(uDye, uv + vec2(uTexel.x, 0.0)).a;
  float b = texture(uDye, uv - vec2(0.0, uTexel.y)).a;
  float t = texture(uDye, uv + vec2(0.0, uTexel.y)).a;
  // A little relief along the dye's edges, lit from the top left.
  float relief = clamp((l - r) + (t - b), -0.5, 0.5);
  vec3 col = mix(uBg, ink, a * uOpacity);
  col += (uFg - uBg) * relief * uOpacity * 0.35;
  o = vec4(col, 1.0);
}`;

type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };
type Pair = { read: Target; write: Target };
type Program = { prog: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };

const SIM_W = 96;
const DYE_W = 240;
const ASPECT = 480 / 640;
const PRESSURE_ITERATIONS = 10;

export function createFluid(canvas: HTMLCanvasElement): Fluid | null {
  const context = (): WebGL2RenderingContext | null => {
    try {
      return canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
        preserveDrawingBuffer: false,
      });
    } catch {
      return null;
    }
  };
  const g = context();
  if (!g) return null;
  if (!g.getExtension("EXT_color_buffer_float") && !g.getExtension("EXT_color_buffer_half_float")) {
    return null;
  }

  let lost = false;
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
  };
  canvas.addEventListener("webglcontextlost", onLost);

  const compile = (type: number, src: string): WebGLShader | null => {
    const sh = g.createShader(type);
    if (!sh) return null;
    g.shaderSource(sh, src);
    g.compileShader(sh);
    if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) {
      g.deleteShader(sh);
      return null;
    }
    return sh;
  };
  const vert = compile(g.VERTEX_SHADER, VERT);
  if (!vert) return null;
  const program = (frag: string, uniforms: string[]): Program | null => {
    const fs = compile(g.FRAGMENT_SHADER, frag);
    const prog = g.createProgram();
    if (!fs || !prog) return null;
    g.attachShader(prog, vert);
    g.attachShader(prog, fs);
    g.bindAttribLocation(prog, 0, "p");
    g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) return null;
    const u: Program["u"] = {};
    for (const name of uniforms) u[name] = g.getUniformLocation(prog, name);
    return { prog, u };
  };

  const splatP = program(FRAG_SPLAT, ["uBase", "uPoint", "uValue", "uRadius", "uAspect", "uRadial", "uCap"]);
  const advectP = program(FRAG_ADVECT, ["uVel", "uSrc", "uTexel", "uDt", "uKeep"]);
  const divergenceP = program(FRAG_DIVERGENCE, ["uVel", "uTexel"]);
  const pressureP = program(FRAG_PRESSURE, ["uPressure", "uDivergence", "uTexel"]);
  const gradientP = program(FRAG_GRADIENT, ["uPressure", "uVel", "uTexel"]);
  const displayP = program(FRAG_DISPLAY, ["uDye", "uTexel", "uBg", "uFg", "uOpacity"]);
  if (!splatP || !advectP || !divergenceP || !pressureP || !gradientP || !displayP) return null;

  const quad = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, quad);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  g.disable(g.BLEND);
  g.disable(g.DEPTH_TEST);

  const makeTarget = (w: number, h: number, internal: number, format: number, filter: number): Target | null => {
    const tex = g.createTexture();
    const fbo = g.createFramebuffer();
    if (!tex || !fbo) return null;
    g.bindTexture(g.TEXTURE_2D, tex);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D, 0, internal, w, h, 0, format, g.HALF_FLOAT, null);
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0);
    if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) return null;
    g.viewport(0, 0, w, h);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    return { tex, fbo, w, h };
  };
  const freeTarget = (t: Target | null | undefined) => {
    if (!t) return;
    g.deleteTexture(t.tex);
    g.deleteFramebuffer(t.fbo);
  };

  let velocity: Pair | null = null;
  let pressure: Pair | null = null;
  let dye: Pair | null = null;
  let divergence: Target | null = null;
  let scale = 1;

  const freeAll = () => {
    for (const pair of [velocity, pressure, dye]) {
      freeTarget(pair?.read);
      freeTarget(pair?.write);
    }
    freeTarget(divergence);
    velocity = pressure = dye = null;
    divergence = null;
  };

  const allocate = (): boolean => {
    freeAll();
    const sw = Math.round(SIM_W * scale);
    const sh = Math.round(sw / ASPECT);
    const dw = Math.round(DYE_W * scale);
    const dh = Math.round(dw / ASPECT);
    const pair = (w: number, h: number, internal: number, format: number, filter: number): Pair | null => {
      const read = makeTarget(w, h, internal, format, filter);
      const write = makeTarget(w, h, internal, format, filter);
      return read && write ? { read, write } : null;
    };
    velocity = pair(sw, sh, g.RG16F, g.RG, g.LINEAR);
    pressure = pair(sw, sh, g.R16F, g.RED, g.NEAREST);
    dye = pair(dw, dh, g.RGBA16F, g.RGBA, g.LINEAR);
    divergence = makeTarget(sw, sh, g.R16F, g.RED, g.NEAREST);
    return Boolean(velocity && pressure && dye && divergence);
  };
  if (!allocate()) {
    freeAll();
    return null;
  }

  const swap = (pair: Pair) => {
    const t = pair.read;
    pair.read = pair.write;
    pair.write = t;
  };
  const bind = (unit: number, t: Target) => {
    g.activeTexture(g.TEXTURE0 + unit);
    g.bindTexture(g.TEXTURE_2D, t.tex);
  };
  const drawTo = (t: Target | null) => {
    if (t) {
      g.bindFramebuffer(g.FRAMEBUFFER, t.fbo);
      g.viewport(0, 0, t.w, t.h);
    } else {
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.viewport(0, 0, g.drawingBufferWidth, g.drawingBufferHeight);
    }
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  };

  const applySplat = (
    pair: Pair,
    x: number,
    y: number,
    value: [number, number, number, number],
    radius: number,
    radial: number,
    cap: number,
  ) => {
    g.useProgram(splatP.prog);
    bind(0, pair.read);
    g.uniform1i(splatP.u.uBase!, 0);
    g.uniform2f(splatP.u.uPoint!, x, 1 - y);
    g.uniform4f(splatP.u.uValue!, value[0], value[1], value[2], value[3]);
    g.uniform1f(splatP.u.uRadius!, Math.max(1e-6, radius * radius));
    g.uniform1f(splatP.u.uAspect!, ASPECT);
    g.uniform1f(splatP.u.uRadial!, radial);
    g.uniform1f(splatP.u.uCap!, cap);
    drawTo(pair.write);
    swap(pair);
  };

  let drainLeft = 0;
  const ready = () => !lost && velocity && pressure && dye && divergence;

  return {
    splat(x, y, dx, dy, color, amount, radius) {
      if (!ready()) return;
      // Field y points down, texture v points up.
      if (dx !== 0 || dy !== 0) applySplat(velocity!, x, y, [dx, -dy, 0, 0], radius, 0, 0);
      if (amount > 0) {
        applySplat(dye!, x, y, [color[0] * amount, color[1] * amount, color[2] * amount, amount], radius, 0, 1.4);
      }
    },
    burst(x, y, strength, color, amount, radius) {
      if (!ready()) return;
      applySplat(velocity!, x, y, [0, 0, 0, 0], radius, strength, 0);
      if (amount > 0) {
        applySplat(dye!, x, y, [color[0] * amount, color[1] * amount, color[2] * amount, amount], radius * 0.7, 0, 1.4);
      }
    },
    drain(seconds) {
      drainLeft = Math.max(drainLeft, seconds);
    },
    step(dtRaw) {
      if (!ready()) return;
      const dt = Math.min(1 / 30, Math.max(0, dtRaw));
      if (dt <= 0) return;
      const vel = velocity!;
      const prs = pressure!;
      const ink = dye!;
      const div = divergence!;
      const tx = 1 / vel.read.w;
      const ty = 1 / vel.read.h;

      g.useProgram(advectP.prog);
      g.uniform2f(advectP.u.uTexel!, tx, ty);
      g.uniform1f(advectP.u.uDt!, dt);
      g.uniform1i(advectP.u.uVel!, 0);
      g.uniform1i(advectP.u.uSrc!, 1);
      bind(0, vel.read);
      bind(1, vel.read);
      g.uniform1f(advectP.u.uKeep!, 1 / (1 + dt * 0.55));
      drawTo(vel.write);
      swap(vel);

      g.useProgram(divergenceP.prog);
      g.uniform2f(divergenceP.u.uTexel!, tx, ty);
      g.uniform1i(divergenceP.u.uVel!, 0);
      bind(0, vel.read);
      drawTo(div);

      g.useProgram(pressureP.prog);
      g.uniform2f(pressureP.u.uTexel!, tx, ty);
      g.uniform1i(pressureP.u.uPressure!, 0);
      g.uniform1i(pressureP.u.uDivergence!, 1);
      bind(1, div);
      for (let i = 0; i < PRESSURE_ITERATIONS; i += 1) {
        bind(0, prs.read);
        drawTo(prs.write);
        swap(prs);
      }

      g.useProgram(gradientP.prog);
      g.uniform2f(gradientP.u.uTexel!, tx, ty);
      g.uniform1i(gradientP.u.uPressure!, 0);
      g.uniform1i(gradientP.u.uVel!, 1);
      bind(0, prs.read);
      bind(1, vel.read);
      drawTo(vel.write);
      swap(vel);

      drainLeft = Math.max(0, drainLeft - dt);
      const fade = drainLeft > 0 ? 3.2 : 0.22;
      g.useProgram(advectP.prog);
      g.uniform2f(advectP.u.uTexel!, tx, ty);
      g.uniform1f(advectP.u.uDt!, dt);
      g.uniform1i(advectP.u.uVel!, 0);
      g.uniform1i(advectP.u.uSrc!, 1);
      bind(0, vel.read);
      bind(1, ink.read);
      g.uniform1f(advectP.u.uKeep!, 1 / (1 + dt * fade));
      drawTo(ink.write);
      swap(ink);
    },
    render(bg, fg, opacity) {
      if (!ready()) return;
      const ink = dye!;
      g.useProgram(displayP.prog);
      g.uniform1i(displayP.u.uDye!, 0);
      g.uniform2f(displayP.u.uTexel!, 1 / ink.read.w, 1 / ink.read.h);
      g.uniform3f(displayP.u.uBg!, bg[0], bg[1], bg[2]);
      g.uniform3f(displayP.u.uFg!, fg[0], fg[1], fg[2]);
      g.uniform1f(displayP.u.uOpacity!, opacity);
      bind(0, ink.read);
      drawTo(null);
    },
    degrade() {
      if (lost || scale <= 0.5) return false;
      scale = 0.5;
      if (!allocate()) {
        freeAll();
        lost = true;
        return false;
      }
      return true;
    },
    isLost: () => lost,
    dispose() {
      canvas.removeEventListener("webglcontextlost", onLost);
      if (!lost) {
        freeAll();
        g.deleteBuffer(quad);
        for (const p of [splatP, advectP, divergenceP, pressureP, gradientP, displayP]) g.deleteProgram(p.prog);
      }
      lost = true;
    },
  };
}

/**
 * A CSS colour as linear 0..1 components, composited over `under` (theme
 * tokens can be translucent). `probe` is a 1×1 2D context to resolve it in.
 */
export function cssRgb(probe: CanvasRenderingContext2D | null, color: string, under: string, fallback: Rgb): Rgb {
  if (!probe) return fallback;
  try {
    probe.globalAlpha = 1;
    probe.fillStyle = "#000";
    probe.fillRect(0, 0, 1, 1);
    probe.fillStyle = under;
    probe.fillRect(0, 0, 1, 1);
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    const d = probe.getImageData(0, 0, 1, 1).data;
    return [d[0]! / 255, d[1]! / 255, d[2]! / 255];
  } catch {
    return fallback;
  }
}
