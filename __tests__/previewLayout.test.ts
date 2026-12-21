import { computePreviewRect } from '../src/camera/previewLayout';

// iPhone 15/16 Pro sized screen, in points.
const W = 393;
const H = 852;

describe('computePreviewRect', () => {
  it('16:9 is full width with a thin top bar', () => {
    const r = computePreviewRect(W, H, '16:9');
    expect(r).toEqual({ left: 0, top: 55, width: 393, height: 699 });
  });

  it('4:3 is full width, 36% of the leftover above', () => {
    const r = computePreviewRect(W, H, '4:3');
    expect(r).toEqual({ left: 0, top: 118, width: 393, height: 524 });
  });

  it('1:1 is centered inside the 4:3 rectangle', () => {
    const r = computePreviewRect(W, H, '1:1');
    expect(r).toEqual({ left: 0, top: 184, width: 393, height: 393 });
  });

  it('keeps the shape when the screen is too short', () => {
    const r = computePreviewRect(600, 600, '16:9');
    expect(r.height).toBe(600);
    expect(r.width).toBe(338);
    expect(r.left).toBe(131);
    expect(r.top).toBe(0);
  });

  it('returns an empty rect for bad input', () => {
    expect(computePreviewRect(NaN, -1, '4:3')).toEqual({ left: 0, top: 0, width: 0, height: 0 });
  });
});
