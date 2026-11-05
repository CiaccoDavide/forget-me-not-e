export type ScriptKind = "tmn-script" | "tmn-three";

export type MarkdownSegment = {
  type: "markdown";
  text: string;
};

export type ScriptSegment = {
  type: "script";
  kind: ScriptKind;
  code: string;
  height: number;
  id: string;
};

export type PreviewSegment = MarkdownSegment | ScriptSegment;

const FENCE_RE =
  /^```(tmn-script|tmn-three)[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;

const HEIGHT_RE = /^[ \t]*\/\/[ \t]*@height[ \t]+(\d+)[ \t]*\r?\n?/i;

const DEFAULT_HEIGHT = 320;
const MIN_HEIGHT = 160;
const MAX_HEIGHT = 720;

export function clampHeight(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_HEIGHT;
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(raw)));
}

export function parseScriptSource(raw: string): {
  code: string;
  height: number;
} {
  const match = raw.match(HEIGHT_RE);
  if (!match) {
    return { code: raw, height: DEFAULT_HEIGHT };
  }
  const height = clampHeight(Number(match[1]));
  const code = raw.slice(match[0].length);
  return { code, height };
}

export function splitScriptBlocks(markdown: string): PreviewSegment[] {
  const segments: PreviewSegment[] = [];
  let last = 0;
  let scriptIndex = 0;
  const re = new RegExp(FENCE_RE.source, "gm");
  let match: RegExpExecArray | null;

  while ((match = re.exec(markdown))) {
    if (match.index > last) {
      segments.push({
        type: "markdown",
        text: markdown.slice(last, match.index),
      });
    }
    const kind = match[1] as ScriptKind;
    const { code, height } = parseScriptSource(match[2]);
    segments.push({
      type: "script",
      kind,
      code,
      height,
      id: `script-${scriptIndex}`,
    });
    scriptIndex += 1;
    last = match.index + match[0].length;
  }

  if (last < markdown.length) {
    segments.push({ type: "markdown", text: markdown.slice(last) });
  }

  if (segments.length === 0) {
    segments.push({ type: "markdown", text: markdown });
  }

  return segments;
}

export function scriptStub(kind: ScriptKind): string {
  if (kind === "tmn-three") {
    return [
      "```tmn-three",
      "// @height 360",
      "const scene = new THREE.Scene();",
      "scene.background = new THREE.Color(0x0c0e12);",
      "const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 100);",
      "camera.position.z = 3;",
      "const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });",
      "renderer.setPixelRatio(Math.min(devicePixelRatio, 2));",
      "renderer.setSize(width, height, false);",
      "const mesh = new THREE.Mesh(",
      "  new THREE.BoxGeometry(1, 1, 1),",
      "  new THREE.MeshNormalMaterial()",
      ");",
      "scene.add(mesh);",
      "onFrame((t) => {",
      "  mesh.rotation.x = t * 0.001;",
      "  mesh.rotation.y = t * 0.0015;",
      "  renderer.setSize(width, height, false);",
      "  camera.aspect = width / height;",
      "  camera.updateProjectionMatrix();",
      "  renderer.render(scene, camera);",
      "});",
      "```",
      "",
    ].join("\n");
  }

  return [
    "```tmn-script",
    "// @height 240",
    "const ctx = canvas.getContext('2d');",
    "onFrame((t) => {",
    "  ctx.clearRect(0, 0, width, height);",
    "  ctx.fillStyle = '#8eb4d8';",
    "  const x = (Math.sin(t / 500) * 0.5 + 0.5) * (width - 80);",
    "  ctx.fillRect(x, height / 2 - 20, 80, 40);",
    "});",
    "```",
    "",
  ].join("\n");
}
