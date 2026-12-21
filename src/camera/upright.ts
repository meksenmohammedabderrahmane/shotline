/**
 * Keep photos the way the (portrait-locked) preview shows them.
 *
 * On Android, expo-camera turns every photo to match how the phone is
 * physically held (an OrientationEventListener with 45/135/225/315 degree
 * thresholds), even though the app is locked to portrait. Tilt the phone past
 * 45 degrees and the photo comes back sideways, which breaks the aspect crop
 * and the AI's subject coordinates. iOS keeps the UI orientation instead.
 *
 * The fix: read the phone's tilt from the gravity vector (same as the level
 * line) and rotate the photo back. A landscape picture means expo turned it by
 * 90 degrees; the tilt direction says which way. Pure, unit tested.
 */
import { levelFromGravity } from './level';

type Vec = { x: number; y: number; z: number };

let latestGravity: Vec | null = null;

/** Called by useMotion on every sample. */
export function recordGravity(g: Vec): void {
  latestGravity = g;
}

/**
 * Degrees to rotate a picture (clockwise positive, as expo-image-manipulator)
 * so it matches the portrait preview.
 *
 * roll: the phone's clockwise tilt in the screen plane, radians (level.ts).
 * usable: false when the phone lies flat and the tilt means nothing.
 */
export function uprightRotation(
  platform: string,
  width: number,
  height: number,
  roll: number,
  usable: boolean,
): 0 | 90 | -90 | 180 {
  if (platform !== 'android') return 0;
  if (width > height) {
    // Phone turned clockwise (roll > 0): expo turned the scene the other way.
    return roll >= 0 ? -90 : 90;
  }
  if (usable && Math.abs(roll) > (3 * Math.PI) / 4) return 180;
  return 0;
}

/** uprightRotation using the latest motion sample. */
export function uprightRotationNow(platform: string, width: number, height: number): 0 | 90 | -90 | 180 {
  const g = latestGravity;
  const level = g ? levelFromGravity(g.x, g.y, g.z) : { roll: 0, usable: false };
  return uprightRotation(platform, width, height, level.roll, level.usable);
}

/** Picture size after a rotation. */
export function rotatedSize(width: number, height: number, degrees: number): { width: number; height: number } {
  return degrees === 90 || degrees === -90 ? { width: height, height: width } : { width, height };
}
