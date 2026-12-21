/**
 * Framing-guide geometry. Pure, unit tested.
 *
 * A scan proposes a crop: the box drawn on the preview IS the final photo.
 * The user turns the phone until the box is centered, then the app zooms in
 * until the box fills the frame. The subject then sits where the AI's style
 * wants it (a thirds intersection, or the center).
 *
 * The box is stored as a direction from the optical axis at capture time, so it
 * stays fixed on the scene as the phone turns (gyro) and as the zoom changes.
 */
import type { FramingStyle, Suggestion } from '../ai/types';
import type { Aspect } from './aspect';
import {
  type Direction,
  type Point,
  type TargetRule,
  directionToPoint,
  finalTarget,
  halfTangents,
  pointToDirection,
  trackDirection,
} from './aim';

export function ruleForStyle(style: FramingStyle): TargetRule {
  return style === 'centered' || style === 'tight_detail' ? 'center' : 'thirds';
}

/** Everything a scan fixes in place. */
export type ScanResult = {
  suggestion: Suggestion;
  aspect: Aspect;
  /** Crop box center, as a direction at the moment of capture. */
  boxDir: Direction;
  /** Absolute zoom multiplier at which the box fills the frame. */
  finalZoom: number;
  createdAt: number;
};

export type LensParams = { equivFocalMm: number };

/**
 * Center of the crop box in the scan frame (normalized), so that after centering
 * the box and zooming by `k` the subject lands on `target`.
 */
export function cropCenter(subject: Point, target: Point, k: number): Point {
  const kk = Number.isFinite(k) && k >= 1 ? k : 1;
  return { x: subject.x - (target.x - 0.5) / kk, y: subject.y - (target.y - 0.5) / kk };
}

export function buildScanResult(args: {
  suggestion: Suggestion;
  aspect: Aspect;
  /** Zoom multiplier when the frame was captured. */
  scanZoom: number;
  /** Zoom after clamping scanZoom * idealZoomFactor to what the camera supports. */
  finalZoom: number;
  lens: LensParams;
  now: number;
}): ScanResult {
  const { suggestion, aspect, scanZoom, finalZoom, lens, now } = args;
  const atScan = halfTangents(aspect, scanZoom, lens.equivFocalMm);
  const subject = { x: suggestion.subjectX, y: suggestion.subjectY };
  const k = Math.max(1, finalZoom / scanZoom);
  // The target closest to where the subject would land keeps the box near the center.
  const target = finalTarget(ruleForStyle(suggestion.style), subject, k);
  const center = cropCenter(subject, target, k);
  return {
    suggestion,
    aspect,
    boxDir: pointToDirection(center, atScan),
    finalZoom: Math.max(finalZoom, scanZoom),
    createdAt: now,
  };
}

export type GuideGeometry = {
  /** Crop box center, normalized preview coordinates. */
  center: Point;
  /**
   * Box half size as a fraction of the preview, the same on both axes because
   * the box has the preview's aspect. 0.5 means the box fills the frame.
   */
  half: number;
  /** Zoom still needed to reach the final zoom (1 when there). */
  zoomRemaining: number;
};

/** Box half size at `zoomNow` for a box that fills the frame at `finalZoom`. */
export function boxHalf(zoomNow: number, finalZoom: number): number {
  if (!(zoomNow > 0) || !(finalZoom > 0)) return 0.5;
  return (0.5 * zoomNow) / finalZoom;
}

/** Final zoom for a box of half size `half` drawn at `zoomNow` (inverse of boxHalf). */
export function zoomForHalf(half: number, zoomNow: number): number {
  const h = Math.max(1e-3, half);
  return (0.5 * zoomNow) / h;
}

export function guideGeometry(
  result: ScanResult,
  zoomNow: number,
  yaw: number,
  pitch: number,
  lens: LensParams,
): GuideGeometry {
  const t = halfTangents(result.aspect, zoomNow, lens.equivFocalMm);
  return {
    center: directionToPoint(trackDirection(result.boxDir, yaw, pitch), t),
    half: boxHalf(zoomNow, result.finalZoom),
    zoomRemaining: Math.max(1, result.finalZoom / (zoomNow > 0 ? zoomNow : 1)),
  };
}

/**
 * How far the box center may be from the frame center to count as centered:
 * a fraction of the box size, so the error stays small in the final photo,
 * with a floor so tiny boxes stay reachable.
 */
export function centerTolerance(g: GuideGeometry, fraction: number, floor: number): number {
  return Math.max(floor, fraction * 2 * g.half);
}

export function isCentered(g: GuideGeometry, tolerance: number): boolean {
  return Math.abs(g.center.x - 0.5) <= tolerance && Math.abs(g.center.y - 0.5) <= tolerance;
}

export type MoveHint = { horizontal: 'left' | 'right' | null; vertical: 'up' | 'down' | null };

/** Which way to turn the phone to bring the box to the center. */
export function moveHint(g: GuideGeometry, tolerance: number): MoveHint {
  const dx = g.center.x - 0.5;
  const dy = g.center.y - 0.5;
  return {
    horizontal: dx > tolerance ? 'right' : dx < -tolerance ? 'left' : null,
    vertical: dy > tolerance ? 'down' : dy < -tolerance ? 'up' : null,
  };
}

export function moveHintText(h: MoveHint): string | null {
  if (h.horizontal && h.vertical) return `Move ${h.horizontal} and ${h.vertical}`;
  if (h.horizontal) return `Move ${h.horizontal}`;
  if (h.vertical) return `Move ${h.vertical}`;
  return null;
}
