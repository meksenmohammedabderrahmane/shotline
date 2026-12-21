/**
 * Aiming geometry for the framing guide. Pure functions, unit tested.
 *
 * Coordinates: normalized preview coordinates, (0, 0) top left, (1, 1) bottom
 * right, portrait. A point on screen corresponds to a direction from the camera;
 * directions are stored as angles (radians) from the optical axis so they stay
 * valid when the phone rotates or the zoom changes.
 *
 * Field of view comes from the main lens's 35 mm-equivalent focal length. A
 * 35 mm-equivalent frame in 4:3 is 34.62 × 25.96 mm (same 43.27 mm diagonal as
 * full frame). In portrait the short side (25.96) is the width.
 */
import { type Aspect, SENSOR_PORTRAIT_RATIO, portraitRatio } from './aspect';

export type Point = { x: number; y: number };
/** Direction from the optical axis: ax to the right, ay downward (radians). */
export type Direction = { ax: number; ay: number };
/** tan(half field of view) across the preview width and height. */
export type HalfTangents = { w: number; h: number };

const FRAME_43_SHORT_MM = 25.96;
const FRAME_43_LONG_MM = 34.62;

export function halfTangents(aspect: Aspect, zoomMultiplier: number, equivFocalMm: number): HalfTangents {
  const zoom = Number.isFinite(zoomMultiplier) && zoomMultiplier > 0 ? zoomMultiplier : 1;
  const f = Number.isFinite(equivFocalMm) && equivFocalMm > 0 ? equivFocalMm : 24;
  let w = FRAME_43_SHORT_MM / 2 / f;
  let h = FRAME_43_LONG_MM / 2 / f;
  // Aspect crops of the 4:3 frame (see aspect.ts): taller shapes (16:9) cut the
  // sides, squarer shapes (4:5, 1:1) cut top and bottom.
  const ratio = portraitRatio(aspect);
  if (ratio < SENSOR_PORTRAIT_RATIO) w *= ratio / SENSOR_PORTRAIT_RATIO;
  else h *= SENSOR_PORTRAIT_RATIO / ratio;
  return { w: w / zoom, h: h / zoom };
}

export function pointToDirection(p: Point, t: HalfTangents): Direction {
  return {
    ax: Math.atan((p.x - 0.5) * 2 * t.w),
    ay: Math.atan((p.y - 0.5) * 2 * t.h),
  };
}

/** Beyond ±89° a direction cannot be shown; it maps far off screen instead of to infinity. */
const MAX_ANGLE = (89 * Math.PI) / 180;

export function directionToPoint(d: Direction, t: HalfTangents): Point {
  const ax = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, d.ax));
  const ay = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, d.ay));
  return {
    x: 0.5 + Math.tan(ax) / (2 * t.w),
    y: 0.5 + Math.tan(ay) / (2 * t.h),
  };
}

/**
 * Where a subject seen at `scan` appears after the phone rotated by `yaw`
 * (about the device's vertical axis) and `pitch` (about its horizontal axis),
 * both in radians, signs as integrated from the gyroscope:
 *   turning the camera left  (+yaw)   moves the scene right on screen;
 *   tilting the camera up    (+pitch) moves the scene down on screen.
 */
export function trackDirection(scan: Direction, yaw: number, pitch: number): Direction {
  return { ax: scan.ax + yaw, ay: scan.ay + pitch };
}

const THIRDS: Point[] = [
  { x: 1 / 3, y: 1 / 3 },
  { x: 2 / 3, y: 1 / 3 },
  { x: 1 / 3, y: 2 / 3 },
  { x: 2 / 3, y: 2 / 3 },
];

/** Position of `p` after zooming by `k` around the center. */
export function zoomPoint(p: Point, k: number): Point {
  return { x: 0.5 + (p.x - 0.5) * k, y: 0.5 + (p.y - 0.5) * k };
}

export type TargetRule = 'center' | 'thirds';

/**
 * Target position of the subject in the final (zoomed) frame. For 'thirds' the
 * intersection closest to where the subject would land after zooming, so the
 * camera has to move as little as possible.
 */
export function finalTarget(rule: TargetRule, subjectNow: Point, k: number): Point {
  if (rule === 'center') return { x: 0.5, y: 0.5 };
  const landed = zoomPoint(subjectNow, k);
  let best = THIRDS[0];
  let bestDist = Infinity;
  for (const t of THIRDS) {
    const d = Math.hypot(t.x - landed.x, t.y - landed.y);
    if (d < bestDist) {
      best = t;
      bestDist = d;
    }
  }
  return best;
}
