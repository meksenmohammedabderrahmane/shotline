import { rotatedSize, uprightRotation } from '../src/camera/upright';

const DEG = Math.PI / 180;

describe('uprightRotation (Android photos back to the portrait preview)', () => {
  it('never rotates on iOS', () => {
    expect(uprightRotation('ios', 4032, 3024, 90 * DEG, true)).toBe(0);
    expect(uprightRotation('ios', 3024, 4032, 180 * DEG, true)).toBe(0);
  });

  it('leaves portrait photos alone when the phone is upright or flat', () => {
    expect(uprightRotation('android', 3000, 4000, 0, true)).toBe(0);
    expect(uprightRotation('android', 3000, 4000, 20 * DEG, true)).toBe(0);
    expect(uprightRotation('android', 3000, 4000, 170 * DEG, false)).toBe(0);
  });

  it('turns landscape photos back the opposite way of the tilt', () => {
    // Phone turned clockwise (roll +90): rotate the picture counter-clockwise.
    expect(uprightRotation('android', 4000, 3000, 90 * DEG, true)).toBe(-90);
    expect(uprightRotation('android', 4000, 3000, 60 * DEG, true)).toBe(-90);
    // Counter-clockwise (roll -90): rotate clockwise.
    expect(uprightRotation('android', 4000, 3000, -90 * DEG, true)).toBe(90);
  });

  it('flips upside-down photos', () => {
    expect(uprightRotation('android', 3000, 4000, 180 * DEG, true)).toBe(180);
    expect(uprightRotation('android', 3000, 4000, -170 * DEG, true)).toBe(180);
  });

  it('swaps width and height for quarter turns', () => {
    expect(rotatedSize(4000, 3000, 90)).toEqual({ width: 3000, height: 4000 });
    expect(rotatedSize(4000, 3000, -90)).toEqual({ width: 3000, height: 4000 });
    expect(rotatedSize(3000, 4000, 180)).toEqual({ width: 3000, height: 4000 });
    expect(rotatedSize(3000, 4000, 0)).toEqual({ width: 3000, height: 4000 });
  });
});
