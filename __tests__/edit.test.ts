import { halfTangents } from '../src/camera/aim';
import { computePreviewRect } from '../src/camera/previewLayout';
import { parseEdit } from '../src/edit/aiEdit';
import { exportPlan, fitSize } from '../src/edit/exportPlan';
import {
  EDIT_KEYS,
  EDIT_SPECS,
  NEUTRAL,
  clampParams,
  formatParam,
  isNeutral,
  limitForAi,
  withExtraSharpen,
} from '../src/edit/params';
import { EDIT_SKSL, editUniformArray, editUniforms } from '../src/edit/shader';

describe('edit params', () => {
  it('neutral is all zeros', () => {
    expect(isNeutral(NEUTRAL)).toBe(true);
    expect(isNeutral({ ...NEUTRAL, contrast: 0.1 })).toBe(false);
  });

  it('clamps to slider ranges and drops bad numbers', () => {
    const p = clampParams({ exposure: 5, sharpen: -1, contrast: NaN, vignette: 0.5 });
    expect(p.exposure).toBe(2);
    expect(p.sharpen).toBe(0);
    expect(p.contrast).toBe(0);
    expect(p.vignette).toBe(0.5);
  });

  it('holds AI suggestions to natural limits', () => {
    const p = limitForAi({ ...NEUTRAL, exposure: 1.8, saturation: -0.9, sharpen: 0.9, structure: 0.2 });
    expect(p.exposure).toBe(EDIT_SPECS.exposure.aiMax);
    expect(p.saturation).toBe(-EDIT_SPECS.saturation.aiMax);
    expect(p.sharpen).toBe(EDIT_SPECS.sharpen.aiMax);
    expect(p.structure).toBe(0.2);
  });

  it('adds output sharpening within range', () => {
    expect(withExtraSharpen({ ...NEUTRAL, sharpen: 0.2 }, 0.15).sharpen).toBeCloseTo(0.35);
    expect(withExtraSharpen({ ...NEUTRAL, sharpen: 0.95 }, 0.15).sharpen).toBe(1);
  });

  it('formats slider values', () => {
    expect(formatParam('exposure', 0.3)).toBe('+0.30');
    expect(formatParam('exposure', -0.5)).toBe('-0.50');
    expect(formatParam('contrast', 0.25)).toBe('+25');
    expect(formatParam('contrast', -0.1)).toBe('-10');
    expect(formatParam('sharpen', 0.4)).toBe('40');
  });
});

describe('parseEdit (model output)', () => {
  it('accepts a full edit and limits it', () => {
    const raw = JSON.stringify({ ...NEUTRAL, exposure: 0.2, contrast: 0.9, summary: 'Warmer light, deeper blacks, crisper details and more' });
    const e = parseEdit(raw);
    expect(e.params.exposure).toBeCloseTo(0.2);
    expect(e.params.contrast).toBe(EDIT_SPECS.contrast.aiMax);
    expect(e.summary).toBe('Warmer light, deeper blacks, crisper details and more');
  });

  it('treats missing sliders as 0 and trims the summary', () => {
    const e = parseEdit({ shadows: '0.3', summary: 'one two three four five six seven eight nine' });
    expect(e.params.shadows).toBeCloseTo(0.3);
    expect(e.params.exposure).toBe(0);
    expect(e.summary).toBe('one two three four five six seven eight');
  });

  it('rejects broken output', () => {
    expect(() => parseEdit('nope')).toThrow();
    expect(() => parseEdit([1])).toThrow();
    expect(() => parseEdit({ exposure: 'bright' })).toThrow();
  });
});

describe('shader uniforms', () => {
  it('match the SkSL declaration order', () => {
    const declared = [...EDIT_SKSL.matchAll(/uniform float2? (\w+);/g)].map((m) => m[1]);
    expect(declared).toEqual(['size', 'texel', ...EDIT_KEYS]);
    const arr = editUniformArray({ ...NEUTRAL, exposure: 0.5, vignette: 0.2 }, { width: 100, height: 50, texel: 2 });
    expect(arr.slice(0, 4)).toEqual([100, 50, 2, 2]);
    expect(arr[4 + EDIT_KEYS.indexOf('exposure')]).toBe(0.5);
    expect(arr[4 + EDIT_KEYS.indexOf('vignette')]).toBe(0.2);
    expect(arr).toHaveLength(4 + EDIT_KEYS.length);
  });

  it('name map carries the same values', () => {
    const u = editUniforms({ ...NEUTRAL, tint: -0.2 }, { width: 10, height: 20, texel: 1 });
    expect(u.size).toEqual([10, 20]);
    expect(u.tint).toBe(-0.2);
  });
});

describe('exportPlan', () => {
  it('full keeps the photo as is', () => {
    expect(exportPlan(3024, 4032, 'full')).toEqual({
      crop: { originX: 0, originY: 0, width: 3024, height: 4032 },
      width: 3024,
      height: 4032,
      extraSharpen: 0,
    });
  });

  it('feed is 4:5 at 1080 x 1350 with output sharpening', () => {
    const p = exportPlan(3024, 4032, 'feed');
    expect(p.crop).toEqual({ originX: 0, originY: 126, width: 3024, height: 3780 });
    expect([p.width, p.height]).toEqual([1080, 1350]);
    expect(p.extraSharpen).toBeGreaterThan(0);
  });

  it('story is 9:16 at 1080 x 1920', () => {
    const p = exportPlan(2268, 4032, 'story');
    expect(p.crop).toEqual({ originX: 0, originY: 0, width: 2268, height: 4032 });
    expect([p.width, p.height]).toEqual([1080, 1920]);
  });

  it('never upscales a small photo', () => {
    const p = exportPlan(800, 1000, 'feed');
    expect([p.width, p.height]).toEqual([800, 1000]);
    expect(p.extraSharpen).toBe(0);
  });

  it('fitSize fits inside a box', () => {
    expect(fitSize(3024, 4032, 393, 500)).toEqual({ width: 375, height: 500 });
    expect(fitSize(100, 100, 393, 500)).toEqual({ width: 100, height: 100 });
    expect(fitSize(0, 100, 10, 10)).toEqual({ width: 0, height: 0 });
  });
});

describe('4:5 camera mode', () => {
  it('crops the field of view top and bottom', () => {
    const t43 = halfTangents('4:3', 1, 24);
    const t45 = halfTangents('4:5', 1, 24);
    expect(t45.w).toBeCloseTo(t43.w);
    expect(t45.h).toBeCloseTo(t43.h * 0.9375);
    // 16:9 and 1:1 keep their earlier values.
    expect(halfTangents('16:9', 1, 24).w).toBeCloseTo(t43.w * 0.75);
    expect(halfTangents('1:1', 1, 24).h).toBeCloseTo(t43.h * 0.75);
  });

  it('preview is full width at 4:5', () => {
    const r = computePreviewRect(393, 852, '4:5');
    expect(r.width).toBe(393);
    expect(r.height).toBe(Math.round(393 / 0.8));
  });
});
