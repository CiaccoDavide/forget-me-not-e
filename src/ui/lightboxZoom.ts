/** Pure zoom/pan helpers for the preview lightbox (#125). */

export type LightboxView = {
  scale: number;
  tx: number;
  ty: number;
};

export const LIGHTBOX_MIN_SCALE = 0.25;
export const LIGHTBOX_MAX_SCALE = 8;
export const LIGHTBOX_FIT: LightboxView = { scale: 1, tx: 0, ty: 0 };

export function clampLightboxScale(scale: number): number {
  return Math.min(LIGHTBOX_MAX_SCALE, Math.max(LIGHTBOX_MIN_SCALE, scale));
}

export function zoomLightboxAt(
  view: LightboxView,
  factor: number,
  /** Pointer offset from the viewport centre (CSS px). */
  ox = 0,
  oy = 0,
): LightboxView {
  const next = clampLightboxScale(view.scale * factor);
  if (next === view.scale) return view;
  const ratio = next / view.scale;
  return {
    scale: next,
    tx: ox - (ox - view.tx) * ratio,
    ty: oy - (oy - view.ty) * ratio,
  };
}

export function panLightbox(
  view: LightboxView,
  dx: number,
  dy: number,
): LightboxView {
  return { ...view, tx: view.tx + dx, ty: view.ty + dy };
}

export function resetLightboxView(): LightboxView {
  return { ...LIGHTBOX_FIT };
}
