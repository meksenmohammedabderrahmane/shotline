/**
 * Mapping between zoom multipliers (relative to the main wide lens: 1 = "1x",
 * 0.5 = ultra-wide, 2 = "2x") and the expo-camera CameraView `zoom` prop (0..1).
 *
 * Two kinds of model:
 *
 *  - Formula: multiplier = zeroZoomMultiplier * f(zoom)
 *      linear:       f = max(1, zoom * maxRatio)  =>  zoom = f / maxRatio
 *      exponential:  f = maxRatio ^ zoom          =>  zoom = ln(f) / ln(maxRatio)
 *
 *  - Table: measured [multiplier, zoom] points, interpolated linearly in
 *    log(multiplier). Used where the camera switches physical lenses while
 *    zooming (iPhone Pro multi-lens camera), which no single formula describes.
 *
 * The models in use and their evidence live in src/config.ts (ZOOM).
 * All functions are pure and never return NaN.
 */
import { ZOOM } from '../config';

export type ZoomPlatform = 'ios' | 'android';

export type FormulaZoomModel = {
  curve: 'linear' | 'exponential';
  /** Multiplier shown at zoom = 0 (0.5 = ultra-wide, 1 = wide). */
  zeroZoomMultiplier: number;
  /** Device zoom factor at zoom = 1, relative to the zoom = 0 lens. */
  maxRatio: number;
};

export type TableZoomModel = {
  curve: 'table';
  /** [multiplier, zoom] pairs, both strictly increasing. */
  points: ReadonlyArray<readonly [number, number]>;
};

export type ZoomModel = FormulaZoomModel | TableZoomModel;

/**
 * Android: expo-camera sets zoom ratio = zoom * the phone's max zoom ratio, and
 * does not tell the app that max. It is a user setting (Settings -> Camera),
 * defaulting to ZOOM.android.maxRatio.
 */
let androidMaxRatio: number = ZOOM.android.maxRatio;

export function setAndroidMaxZoom(maxRatio: number): void {
  if (Number.isFinite(maxRatio) && maxRatio > 1) androidMaxRatio = maxRatio;
}

export function modelFor(platform: ZoomPlatform): ZoomModel {
  return platform === 'ios' ? ZOOM.ios : { ...ZOOM.android, maxRatio: androidMaxRatio };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isValidTable(model: TableZoomModel): boolean {
  const p = model.points;
  if (p.length < 2) return false;
  for (let i = 0; i < p.length; i++) {
    const [m, z] = p[i];
    if (!Number.isFinite(m) || !Number.isFinite(z) || m <= 0 || z < 0 || z > 1) return false;
    if (i > 0 && (m <= p[i - 1][0] || z <= p[i - 1][1])) return false;
  }
  return true;
}

function isValid(model: ZoomModel): boolean {
  if (model.curve === 'table') return isValidTable(model);
  return (
    Number.isFinite(model.maxRatio) &&
    model.maxRatio > 1 &&
    Number.isFinite(model.zeroZoomMultiplier) &&
    model.zeroZoomMultiplier > 0
  );
}

/** Smallest multiplier the model supports. */
export function minMultiplier(model: ZoomModel): number {
  if (!isValid(model)) return 1;
  return model.curve === 'table' ? model.points[0][0] : model.zeroZoomMultiplier;
}

/** Largest multiplier the model supports. */
export function maxMultiplier(model: ZoomModel): number {
  if (!isValid(model)) return 1;
  if (model.curve === 'table') return model.points[model.points.length - 1][0];
  return model.zeroZoomMultiplier * model.maxRatio;
}

/** Clamp a multiplier to [minMultiplier, min(maxSuggested, maxMultiplier)]. */
export function clampMultiplier(
  multiplier: number,
  model: ZoomModel,
  maxSuggested: number = ZOOM.maxSuggestedMultiplier,
): number {
  const lower = minMultiplier(model);
  const upper = Math.max(lower, Math.min(maxSuggested, maxMultiplier(model)));
  if (!Number.isFinite(multiplier)) return clamp(1, lower, upper);
  return clamp(multiplier, lower, upper);
}

/** Multiplier -> CameraView `zoom` (0..1). */
export function multiplierToZoom(multiplier: number, model: ZoomModel): number {
  if (!isValid(model)) return 0;
  const m = clampMultiplier(multiplier, model, Infinity);

  if (model.curve === 'table') {
    const p = model.points;
    let i = 1;
    while (i < p.length - 1 && m > p[i][0]) i++;
    const [m0, z0] = p[i - 1];
    const [m1, z1] = p[i];
    const t = (Math.log(m) - Math.log(m0)) / (Math.log(m1) - Math.log(m0));
    return clamp(z0 + t * (z1 - z0), 0, 1);
  }

  const f = m / model.zeroZoomMultiplier; // >= 1
  const zoom = model.curve === 'exponential' ? Math.log(f) / Math.log(model.maxRatio) : f / model.maxRatio;
  return clamp(zoom, 0, 1);
}

/** CameraView `zoom` (0..1) -> multiplier. */
export function zoomToMultiplier(zoom: number, model: ZoomModel): number {
  if (!isValid(model)) return 1;
  const z = Number.isFinite(zoom) ? clamp(zoom, 0, 1) : 0;

  if (model.curve === 'table') {
    const p = model.points;
    const zc = clamp(z, p[0][1], p[p.length - 1][1]);
    let i = 1;
    while (i < p.length - 1 && zc > p[i][1]) i++;
    const [m0, z0] = p[i - 1];
    const [m1, z1] = p[i];
    const t = (zc - z0) / (z1 - z0);
    return Math.exp(Math.log(m0) + t * (Math.log(m1) - Math.log(m0)));
  }

  const f = model.curve === 'exponential' ? Math.pow(model.maxRatio, z) : Math.max(1, z * model.maxRatio);
  return model.zeroZoomMultiplier * f;
}

/**
 * Interpolate between two multipliers in log space so each animation frame
 * looks like the same perceptual step. t is clamped to [0, 1].
 */
export function interpolateMultiplier(from: number, to: number, t: number): number {
  const a = Number.isFinite(from) && from > 0 ? from : 1;
  const b = Number.isFinite(to) && to > 0 ? to : 1;
  const k = clamp(Number.isFinite(t) ? t : 1, 0, 1);
  return Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * k);
}

/** Ease-out cubic, used for the zoom animation. */
export function easeOutCubic(t: number): number {
  const k = clamp(t, 0, 1);
  return 1 - Math.pow(1 - k, 3);
}
