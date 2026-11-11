/**
 * Run: npx vite-node src/ui/lightboxZoom.selftest.ts
 */
import {
  clampLightboxScale,
  panLightbox,
  resetLightboxView,
  zoomLightboxAt,
} from "./lightboxZoom";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(clampLightboxScale(0.01) === 0.25, "min");
assert(clampLightboxScale(99) === 8, "max");
assert(resetLightboxView().scale === 1 && resetLightboxView().tx === 0, "reset");

const z = zoomLightboxAt({ scale: 1, tx: 0, ty: 0 }, 2, 100, 50);
assert(z.scale === 2, "zoom scale");
assert(Math.abs(z.tx - -100) < 1e-9, "zoom tx toward pointer");
assert(Math.abs(z.ty - -50) < 1e-9, "zoom ty");

const p = panLightbox(z, 10, -5);
assert(p.tx === z.tx + 10 && p.ty === z.ty - 5, "pan");

console.log("lightboxZoom.selftest: ok");
