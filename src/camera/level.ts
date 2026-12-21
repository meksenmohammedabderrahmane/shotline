/**
 * Horizon level from the gravity vector. Pure, unit tested.
 *
 * Device axes (portrait): x to the right, y up, z out of the screen. Gravity is
 * the iOS convention (points down: upright portrait reads y = -1 g). Turning the
 * phone clockwise by θ (as seen by the user) gives gravity (sin θ, -cos θ, 0).
 */
export type Level = {
  /** Clockwise tilt of the phone in the screen plane, radians. */
  roll: number;
  /** False when the phone points mostly up or down and the horizon is meaningless. */
  usable: boolean;
};

export function levelFromGravity(gx: number, gy: number, gz: number, maxFlatness = 0.8): Level {
  const norm = Math.hypot(gx, gy, gz);
  if (!(norm > 0)) return { roll: 0, usable: false };
  return {
    roll: Math.atan2(gx, -gy),
    usable: Math.abs(gz) / norm <= maxFlatness,
  };
}

/** Exponential smoothing of a vector, for a calm level line. */
export function smoothVector(
  prev: { x: number; y: number; z: number } | null,
  next: { x: number; y: number; z: number },
  alpha: number,
): { x: number; y: number; z: number } {
  if (!prev) return { ...next };
  return {
    x: prev.x + alpha * (next.x - prev.x),
    y: prev.y + alpha * (next.y - prev.y),
    z: prev.z + alpha * (next.z - prev.z),
  };
}
