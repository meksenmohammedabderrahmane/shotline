/**
 * Central configuration. Every tunable constant lives here.
 */

/**
 * Gemini model used for composition analysis. Single source of truth.
 * Chosen 2026-12-20 from Google's model list: stable, multimodal, free tier.
 * Free-tier limits at that time: 15 requests/min, 250K tokens/min, 500 requests/day.
 */
export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

/**
 * Scanning: one capture + one AI request per scan (not a continuous loop).
 * A scan starts only when the user taps Scan.
 */
export const ANALYSIS = {
  /** Give up on one analysis after this long. */
  requestTimeoutMs: 12000,
  /** Capture quality passed to takePictureAsync (the full photo stays in memory). */
  captureQuality: 0.5,
  /** Long side of the frame sent to the AI, in pixels. */
  frameMaxSide: 512,
  /** JPEG compression of the frame sent to the AI (0..1). */
  frameJpegQuality: 0.6,
  /** Wait after failed scans: base * 2^(failures-1), capped, with ±20% jitter. */
  backoff: { baseMs: 2000, maxMs: 60000 },
} as const;

/**
 * Device motion: gyro tracking of the crop box and the level line.
 */
export const MOTION = {
  updateIntervalMs: 33,
  /**
   * Flip the tracking direction per axis if the box moves the wrong way on a
   * device. Axis mapping read from expo-sensors SDK 58 native source;
   * Expo Go may differ, so verify on device.
   */
  flipYaw: false,
  flipPitch: false,
  /** Flip if the level line tilts the wrong way. */
  flipRoll: false,
  /** Smoothing of the gravity vector for the level line (0..1, higher = faster). */
  levelSmoothing: 0.2,
} as const;

/** Main camera lens. iPhone Pro main camera: 24 mm (35 mm equivalent). */
export const LENS = { mainEquivFocalMm: 24 } as const;

/** Framing guide. Sizes are fractions of the preview. */
export const GUIDE = {
  /** Box counts as centered within this fraction of its own size... */
  centerTolerance: 0.06,
  /** ...but never less than this (fraction of the preview). */
  centerToleranceMin: 0.02,
  /** Box must stay centered this long before the auto-zoom starts. */
  alignHoldMs: 250,
  /** Leave "framed" when the box drifts this many tolerances away. */
  leaveFactor: 2.5,
  /** A scan result expires after this long (gyro drift, scene changes). */
  resultTtlMs: 60000,
  /** Skip the auto-zoom when the needed change is below this ratio. */
  minZoomRatio: 1.05,
  /** Level line turns green within this tilt, degrees. */
  levelToleranceDeg: 1,
  /** Level line is hidden beyond this tilt, degrees. */
  levelMaxDeg: 25,
} as const;

/** Photo aspect shown when the app starts. Options: '16:9' | '4:3' | '1:1'. */
export const DEFAULT_ASPECT = '16:9' as const;

/**
 * Zoom configuration.
 *
 * Users think in multipliers relative to the main wide lens ("1x", "2x"), but
 * expo-camera's CameraView `zoom` prop is a number from 0 to 1. Each platform is
 * described by a zoom model (see src/camera/zoom.ts): a formula, or a table of
 * measured [multiplier, zoom] points. The ultra-wide (0.5x) is not used: it does
 * not serve framing, and Expo Go's camera does not reach it.
 *
 * iOS: measured table. Calibrated 2026-12-20 in Expo Go (SDK 58) on an iPhone Pro
 * with the dev calibrator (CAL), matching framing against the native Camera app:
 *   zoom 0 = native 1x, zoom ≈ 0.154 = native 2x, zoom ≈ 0.231 = native 3x.
 * Above 3x is not calibrated yet, so the table caps zoom at 3x. Add a [5, z]
 * point after measuring it with CAL to unlock 5x. A development build uses
 * different native camera code and needs recalibration.
 *
 * Android: expo-camera source uses CameraX ratio = max(1, zoom * maxZoomRatio)
 * from the wide lens. maxRatio is an estimate; not yet calibrated on a device.
 */
export const ZOOM = {
  ios: {
    curve: 'table',
    points: [
      [1, 0],
      [2, 0.154],
      [3, 0.231],
    ],
  },
  android: { curve: 'linear', zeroZoomMultiplier: 1, maxRatio: 8 },
  /** Zoom chips shown on the camera screen. */
  presets: [1, 2, 3],
  /** Highest multiplier the app will ever suggest or apply. */
  maxSuggestedMultiplier: 5,
  /** Duration of the animated zoom transition, in ms. */
  animationMs: 350,
} as const;
