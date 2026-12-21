import {
  ZoomModel,
  clampMultiplier,
  easeOutCubic,
  interpolateMultiplier,
  maxMultiplier,
  minMultiplier,
  modelFor,
  multiplierToZoom,
  setAndroidMaxZoom,
  zoomToMultiplier,
} from '../src/camera/zoom';
import { ZOOM } from '../src/config';

/** Generic linear model whose zoom = 0 is a 0.5x lens (used for edge cases). */
const linearHalf: ZoomModel = { curve: 'linear', zeroZoomMultiplier: 0.5, maxRatio: 26 };
/** Android CameraX: starts on the wide lens, linear. */
const android: ZoomModel = { curve: 'linear', zeroZoomMultiplier: 1, maxRatio: 8 };
/** expo-camera npm iOS source: starts on the wide lens, exponential. */
const iosExponential: ZoomModel = { curve: 'exponential', zeroZoomMultiplier: 1, maxRatio: 16 };

describe('iOS config (measured table, Expo Go on iPhone Pro)', () => {
  const ios = ZOOM.ios;

  it('maps the presets to the measured zoom values', () => {
    expect(multiplierToZoom(1, ios)).toBe(0);
    expect(multiplierToZoom(2, ios)).toBeCloseTo(0.154);
    expect(multiplierToZoom(3, ios)).toBeCloseTo(0.231);
  });

  it('supports 1x..3x only: no ultra-wide, nothing above the calibrated range', () => {
    expect(minMultiplier(ios)).toBe(1);
    expect(maxMultiplier(ios)).toBe(3);
    expect(clampMultiplier(0.5, ios)).toBe(1);
    expect(clampMultiplier(5, ios)).toBe(3);
  });

  it('every preset is inside the supported range', () => {
    for (const p of ZOOM.presets) {
      expect(clampMultiplier(p, ios)).toBe(p);
    }
  });
});

describe('linear model with a 0.5x base', () => {
  it('maps the base to 1/R and round-trips', () => {
    expect(multiplierToZoom(0.5, linearHalf)).toBeCloseTo(1 / 26);
    expect(minMultiplier(linearHalf)).toBe(0.5);
    expect(maxMultiplier(linearHalf)).toBe(13);
    for (const m of [0.5, 0.8, 1, 1.8, 2, 3.5, 5]) {
      expect(zoomToMultiplier(multiplierToZoom(m, linearHalf), linearHalf)).toBeCloseTo(m);
    }
  });
});

describe('linear model with wide base (Android)', () => {
  it('maps 2x to 0.25 and 8x to 1, anything at or below 1/R is 1x', () => {
    expect(multiplierToZoom(2, android)).toBeCloseTo(0.25);
    expect(multiplierToZoom(8, android)).toBeCloseTo(1);
    expect(zoomToMultiplier(0, android)).toBe(1);
    expect(zoomToMultiplier(0.1, android)).toBe(1);
  });

  it('round-trips', () => {
    for (const m of [1, 1.5, 2, 4, 6]) {
      expect(zoomToMultiplier(multiplierToZoom(m, android), android)).toBeCloseTo(m);
    }
  });
});

describe('exponential model', () => {
  it('maps 1x to 0, 2x to log(2)/log(16) = 0.25, R to 1', () => {
    expect(multiplierToZoom(1, iosExponential)).toBe(0);
    expect(multiplierToZoom(2, iosExponential)).toBeCloseTo(0.25);
    expect(multiplierToZoom(16, iosExponential)).toBeCloseTo(1);
  });

  it('round-trips', () => {
    for (const m of [1, 1.3, 2, 3.5, 5]) {
      expect(zoomToMultiplier(multiplierToZoom(m, iosExponential), iosExponential)).toBeCloseTo(m);
    }
  });
});

describe('table model (measured points, interpolated in log space)', () => {
  const table: ZoomModel = {
    curve: 'table',
    points: [
      [0.5, 0],
      [1, 0.1],
      [2, 0.2],
      [3, 0.3],
      [5, 0.5],
    ],
  };

  it('hits every measured point exactly', () => {
    for (const [m, z] of [[0.5, 0], [1, 0.1], [2, 0.2], [3, 0.3], [5, 0.5]] as const) {
      expect(multiplierToZoom(m, table)).toBeCloseTo(z);
      expect(zoomToMultiplier(z, table)).toBeCloseTo(m);
    }
  });

  it('interpolates between points in log(multiplier)', () => {
    // sqrt(2) is the log-midpoint of 1 and 2.
    expect(multiplierToZoom(Math.SQRT2, table)).toBeCloseTo(0.15);
    expect(zoomToMultiplier(0.15, table)).toBeCloseTo(Math.SQRT2);
  });

  it('clamps to the measured range and round-trips', () => {
    expect(minMultiplier(table)).toBe(0.5);
    expect(maxMultiplier(table)).toBe(5);
    expect(multiplierToZoom(0.1, table)).toBe(0);
    expect(multiplierToZoom(20, table)).toBeCloseTo(0.5);
    expect(zoomToMultiplier(0.9, table)).toBeCloseTo(5);
    for (const m of [0.5, 0.7, 1.3, 2.5, 4]) {
      expect(zoomToMultiplier(multiplierToZoom(m, table), table)).toBeCloseTo(m);
    }
  });

  it('treats unsorted or short tables as invalid', () => {
    const unsorted: ZoomModel = { curve: 'table', points: [[1, 0.2], [2, 0.1]] };
    const short: ZoomModel = { curve: 'table', points: [[1, 0.1]] };
    expect(multiplierToZoom(1.5, unsorted)).toBe(0);
    expect(zoomToMultiplier(0.5, short)).toBe(1);
  });
});

describe('zoom mapping edge cases', () => {
  it('clamps out-of-range multipliers into 0..1', () => {
    expect(multiplierToZoom(0.1, linearHalf)).toBeCloseTo(1 / 26);
    expect(multiplierToZoom(-3, android)).toBeCloseTo(1 / 8);
    expect(multiplierToZoom(100, linearHalf)).toBe(1);
    expect(multiplierToZoom(100, iosExponential)).toBe(1);
  });

  it('never returns NaN for bad input', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      for (const model of [linearHalf, android, iosExponential]) {
        expect(Number.isNaN(multiplierToZoom(bad, model))).toBe(false);
        expect(Number.isNaN(zoomToMultiplier(bad, model))).toBe(false);
      }
    }
  });

  it('returns safe values for an invalid model', () => {
    const bad: ZoomModel = { curve: 'linear', zeroZoomMultiplier: 0, maxRatio: 1 };
    expect(multiplierToZoom(2, bad)).toBe(0);
    expect(zoomToMultiplier(0.5, bad)).toBe(1);
    expect(clampMultiplier(3, bad)).toBe(1);
  });
});

describe('clampMultiplier', () => {
  it('keeps values inside [min, min(maxSuggested, max)]', () => {
    expect(clampMultiplier(0.2, linearHalf, 5)).toBe(0.5);
    expect(clampMultiplier(3, linearHalf, 5)).toBe(3);
    expect(clampMultiplier(9, linearHalf, 5)).toBe(5);
    expect(clampMultiplier(0.5, android, 5)).toBe(1);
    expect(clampMultiplier(9, { ...android, maxRatio: 4 }, 5)).toBe(4);
    expect(clampMultiplier(NaN, linearHalf, 5)).toBe(1);
  });
});

describe('interpolateMultiplier', () => {
  it('hits endpoints and the geometric midpoint', () => {
    expect(interpolateMultiplier(1, 4, 0)).toBeCloseTo(1);
    expect(interpolateMultiplier(1, 4, 1)).toBeCloseTo(4);
    expect(interpolateMultiplier(1, 4, 0.5)).toBeCloseTo(2);
    expect(interpolateMultiplier(0.5, 2, 0.5)).toBeCloseTo(1);
  });

  it('clamps t and sanitizes bad input', () => {
    expect(interpolateMultiplier(1, 4, 2)).toBeCloseTo(4);
    expect(interpolateMultiplier(NaN, 2, 1)).toBeCloseTo(2);
    expect(interpolateMultiplier(-1, 2, 0)).toBeCloseTo(1);
  });
});

describe('easeOutCubic', () => {
  it('runs 0 -> 1 and clamps', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(1.5)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875);
  });
});

describe('Android max zoom setting', () => {
  afterEach(() => setAndroidMaxZoom(ZOOM.android.maxRatio));

  it('maps multipliers with the configured max ratio', () => {
    setAndroidMaxZoom(10);
    const model = modelFor('android');
    // expo-camera: ratio = zoom * maxRatio, so 2x needs zoom 0.2 on a 10x phone.
    expect(multiplierToZoom(2, model)).toBeCloseTo(0.2);
    expect(zoomToMultiplier(0.2, model)).toBeCloseTo(2);
    expect(multiplierToZoom(1, model) * 10).toBeCloseTo(1);
  });

  it('ignores invalid values and leaves iOS alone', () => {
    setAndroidMaxZoom(10);
    setAndroidMaxZoom(NaN);
    setAndroidMaxZoom(1);
    expect(multiplierToZoom(2, modelFor('android'))).toBeCloseTo(0.2);
    expect(modelFor('ios')).toBe(ZOOM.ios);
  });
});
