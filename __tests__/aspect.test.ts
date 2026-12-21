import { cropRectForAspect, nextAspect, portraitRatio } from '../src/camera/aspect';

describe('portraitRatio', () => {
  it('returns width / height in portrait', () => {
    expect(portraitRatio('16:9')).toBeCloseTo(9 / 16);
    expect(portraitRatio('4:3')).toBeCloseTo(3 / 4);
    expect(portraitRatio('4:5')).toBeCloseTo(0.8);
    expect(portraitRatio('1:1')).toBe(1);
  });
});

describe('nextAspect', () => {
  it('cycles 16:9 -> 4:3 -> 4:5 -> 1:1 -> 16:9', () => {
    expect(nextAspect('16:9')).toBe('4:3');
    expect(nextAspect('4:3')).toBe('4:5');
    expect(nextAspect('4:5')).toBe('1:1');
    expect(nextAspect('1:1')).toBe('16:9');
  });
});

describe('cropRectForAspect (12 MP portrait photo, 3024x4032)', () => {
  it('4:3 keeps the whole image', () => {
    expect(cropRectForAspect(3024, 4032, '4:3')).toEqual({ originX: 0, originY: 0, width: 3024, height: 4032 });
  });

  it('16:9 crops the sides', () => {
    expect(cropRectForAspect(3024, 4032, '16:9')).toEqual({ originX: 378, originY: 0, width: 2268, height: 4032 });
  });

  it('4:5 crops a little off top and bottom', () => {
    expect(cropRectForAspect(3024, 4032, '4:5')).toEqual({ originX: 0, originY: 126, width: 3024, height: 3780 });
  });

  it('1:1 crops top and bottom', () => {
    expect(cropRectForAspect(3024, 4032, '1:1')).toEqual({ originX: 0, originY: 504, width: 3024, height: 3024 });
  });
});

describe('cropRectForAspect edge cases', () => {
  it('uses the landscape ratio for landscape images', () => {
    expect(cropRectForAspect(4032, 3024, '16:9')).toEqual({ originX: 0, originY: 378, width: 4032, height: 2268 });
  });

  it('returns an empty crop for bad input', () => {
    expect(cropRectForAspect(0, 100, '1:1')).toEqual({ originX: 0, originY: 0, width: 0, height: 0 });
    expect(cropRectForAspect(NaN, 100, '1:1')).toEqual({ originX: 0, originY: 0, width: 0, height: 0 });
  });
});
