import type { ScriptKind } from "./parse";

/**
 * Build a sandboxed iframe document.
 * Security: opaque origin via srcdoc + sandbox="allow-scripts" only
 * (no allow-same-origin → no parent/Tauri/vault access).
 */
export function buildSrcdoc(kind: ScriptKind, code: string): string {
  const needsThree = kind === "tmn-three";
  const threeTag = needsThree
    ? `<script src="https://unpkg.com/three@0.170.0/build/three.min.js"></script>`
    : "";

  // Escape </script> in user code so it cannot break out of the script tag.
  const safeCode = code.replace(/<\/script/gi, "<\\/script");

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent;
    font-family: ui-sans-serif, system-ui, sans-serif;
  }
  #wrap {
    position: relative;
    width: 100%;
    height: 100%;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
  #err {
    display: none;
    position: absolute;
    left: 0; right: 0; bottom: 0;
    padding: 0.45rem 0.6rem;
    background: rgba(40, 12, 12, 0.92);
    color: #e8a0a0;
    font-size: 11px;
    white-space: pre-wrap;
    max-height: 40%;
    overflow: auto;
  }
</style>
</head>
<body>
<div id="wrap">
  <canvas id="c"></canvas>
  <div id="err"></div>
</div>
${threeTag}
<script>
(function () {
  var errEl = document.getElementById("err");
  function showError(err) {
    errEl.style.display = "block";
    errEl.textContent = (err && err.stack) ? err.stack : String(err);
  }
  window.addEventListener("error", function (e) {
    showError(e.error || e.message);
  });
  window.addEventListener("unhandledrejection", function (e) {
    showError(e.reason);
  });

  var canvas = document.getElementById("c");
  var rafId = 0;
  var frameCb = null;
  var width = 0;
  var height = 0;

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    window.width = width;
    window.height = height;
  }

  function onFrame(cb) {
    frameCb = cb;
  }

  function loop(t) {
    if (frameCb) {
      try { frameCb(t); } catch (e) { showError(e); frameCb = null; }
    }
    rafId = requestAnimationFrame(loop);
  }

  window.canvas = canvas;
  window.onFrame = onFrame;
  window.width = 0;
  window.height = 0;

  resize();
  window.addEventListener("resize", resize);
  if (window.ResizeObserver) {
    new ResizeObserver(resize).observe(document.body);
  }

  function runUser() {
    ${
      needsThree
        ? `if (typeof THREE === "undefined") {
      showError("Three.js failed to load (network required for tmn-three).");
      return;
    }
    window.THREE = THREE;`
        : ""
    }
    try {
${indentUser(safeCode)}
      rafId = requestAnimationFrame(loop);
    } catch (e) {
      showError(e);
    }
  }

  ${
    needsThree
      ? `if (document.readyState === "complete") runUser();
  else window.addEventListener("load", runUser);`
      : `runUser();`
  }
})();
</script>
</body>
</html>`;
}

function indentUser(code: string): string {
  return code
    .split("\n")
    .map((line) => `      ${line}`)
    .join("\n");
}
