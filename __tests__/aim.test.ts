import type { Suggestion } from '../src/ai/types';
import {
  directionToPoint,
  finalTarget,
  halfTangents,
  pointToDirection,
  trackDirection,
  zoomPoint,
} from '../src/camera/aim';
import {
  boxHalf,
  buildScanResult,
  centerTolerance,
  cropCenter,
  guideGeometry,
  isCentered,
  moveHint,
  moveHintText,
  ruleForStyle,
  zoomForHalf,
} from '../src/camera/guide';
import { levelFromGravity, smoothVector } from '../src/camera/level';

const LENS = { equivFocalMm: 24 };

describe('halfTangents', () => {
  it('matches a 24 mm lens in portrait 4:3', () => {
    const t = halfTangents('4:3', 1, 24);
    expect(t.w).toBeCloseTo(25.96 / 48); // ~56.8° wide
    expect(t.h).toBeCloseTo(34.62 / 48); // ~71.6° tall
  });

  it('crops for 16:9 and 1:1 and narrows with zoom', () => {
    const base = halfTangents('4:3', 1, 24);
    expect(halfTangents('16:9', 1, 24).w).toBeCloseTo(base.w * 0.75);
    expect(halfTangents('16:9', 1, 24).h).toBeCloseTo(base.h);
    expect(halfTangents('1:1', 1, 24).h).toBeCloseTo(base.h * 0.75);
    expect(halfTangents('4:3', 2, 24).w).toBeCloseTo(base.w / 2);
  });
});

describe('point <-> direction', () => {
  const t = halfTangents('16:9', 1, 24);

  it('maps the center to the optical axis', () => {
    expect(pointToDirection({ x: 0.5, y: 0.5 }, t)).toEqual({ ax: 0, ay: 0 });
  });

  it('round-trips', () => {
    for (const p of [
      { x: 0.1, y: 0.9 },
      { x: 0.7, y: 0.3 },
    ]) {
      const back = directionToPoint(pointToDirection(p, t), t);
      expect(back.x).toBeCloseTo(p.x);
      expect(back.y).toBeCloseTo(p.y);
    }
  });

  it('keeps a direction fixed when zooming: the point moves away from center', () => {
    const d = pointToDirection({ x: 0.6, y: 0.5 }, t);
    const zoomed = directionToPoint(d, halfTangents('16:9', 2, 24));
    expect(zoomed.x).toBeCloseTo(0.7);
  });

  it('never returns Infinity for extreme angles', () => {
    const p = directionToPoint({ ax: Math.PI, ay: -Math.PI }, t);
    expect(Number.isFinite(p.x)).toBe(true);
    expect(Number.isFinite(p.y)).toBe(true);
  });
});

describe('trackDirection', () => {
  const t = halfTangents('4:3', 1, 24);

  it('turning left (+yaw) moves the subject right; tilting up (+pitch) moves it down', () => {
    const start = pointToDirection({ x: 0.5, y: 0.5 }, t);
    const moved = directionToPoint(trackDirection(start, 0.1, 0.1), t);
    expect(moved.x).toBeGreaterThan(0.5);
    expect(moved.y).toBeGreaterThan(0.5);
  });

  it('rotating by the half field of view moves the subject to the edge', () => {
    const start = pointToDirection({ x: 0.5, y: 0.5 }, t);
    const edge = directionToPoint(trackDirection(start, Math.atan(t.w), 0), t);
    expect(edge.x).toBeCloseTo(1);
  });
});

describe('zoomPoint', () => {
  it('scales around the center', () => {
    const p = zoomPoint({ x: 0.6, y: 0.4 }, 2);
    expect(p.x).toBeCloseTo(0.7);
    expect(p.y).toBeCloseTo(0.3);
  });
});

describe('finalTarget', () => {
  it('center rule is the center', () => {
    expect(finalTarget('center', { x: 0.1, y: 0.9 }, 2)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('thirds rule picks the intersection nearest to where the subject lands after zoom', () => {
    expect(finalTarget('thirds', { x: 0.45, y: 0.45 }, 1)).toEqual({ x: 1 / 3, y: 1 / 3 });
    expect(finalTarget('thirds', { x: 0.7, y: 0.75 }, 1)).toEqual({ x: 2 / 3, y: 2 / 3 });
    // Slightly right of center, zoom 3x: lands at 0.65 -> right third.
    expect(finalTarget('thirds', { x: 0.55, y: 0.45 }, 3).x).toBeCloseTo(2 / 3);
  });

  it('maps styles to rules', () => {
    expect(ruleForStyle('centered')).toBe('center');
    expect(ruleForStyle('tight_detail')).toBe('center');
    expect(ruleForStyle('thirds')).toBe('thirds');
    expect(ruleForStyle('leading_lines')).toBe('thirds');
    expect(ruleForStyle('wide_context')).toBe('thirds');
  });
});

describe('crop box', () => {
  it('cropCenter puts the subject on the target after centering and zooming', () => {
    const subject = { x: 0.6, y: 0.4 };
    const target = { x: 2 / 3, y: 1 / 3 };
    const c = cropCenter(subject, target, 2);
    // Subject relative to the box center, scaled by the zoom, lands on the target.
    expect(0.5 + (subject.x - c.x) * 2).toBeCloseTo(target.x);
    expect(0.5 + (subject.y - c.y) * 2).toBeCloseTo(target.y);
    // No zoom: the box is the whole frame, shifted.
    expect(cropCenter({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, 1)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('boxHalf and zoomForHalf are inverses', () => {
    expect(boxHalf(1, 2)).toBeCloseTo(0.25);
    expect(boxHalf(2, 2)).toBeCloseTo(0.5);
    expect(zoomForHalf(0.25, 1)).toBeCloseTo(2);
    expect(zoomForHalf(boxHalf(1.3, 2.7), 1.3)).toBeCloseTo(2.7);
    expect(boxHalf(0, 2)).toBe(0.5);
  });

  it('centering tolerance scales with the box, with a floor', () => {
    const g = { center: { x: 0.5, y: 0.5 }, half: 0.25, zoomRemaining: 2 };
    expect(centerTolerance(g, 0.1, 0.02)).toBeCloseTo(0.05);
    expect(centerTolerance({ ...g, half: 0.05 }, 0.1, 0.02)).toBeCloseTo(0.02);
    expect(isCentered({ ...g, center: { x: 0.54, y: 0.47 } }, 0.05)).toBe(true);
    expect(isCentered({ ...g, center: { x: 0.56, y: 0.5 } }, 0.05)).toBe(false);
  });

  it('tells which way to move the phone', () => {
    const g = { center: { x: 0.8, y: 0.3 }, half: 0.25, zoomRemaining: 2 };
    expect(moveHint(g, 0.05)).toEqual({ horizontal: 'right', vertical: 'up' });
    expect(moveHintText(moveHint(g, 0.05))).toBe('Move right and up');
    expect(moveHintText(moveHint({ ...g, center: { x: 0.2, y: 0.52 } }, 0.05))).toBe('Move left');
    expect(moveHintText(moveHint({ ...g, center: { x: 0.5, y: 0.9 } }, 0.05))).toBe('Move down');
    expect(moveHintText(moveHint({ ...g, center: { x: 0.51, y: 0.49 } }, 0.05))).toBeNull();
  });
});

describe('guide geometry end to end', () => {
  const suggestion: Suggestion = {
    subjectX: 0.6,
    subjectY: 0.45,
    idealZoomFactor: 2,
    tip: 'Put them on the right third',
    subject: 'person',
    style: 'thirds',
  };
  const result = buildScanResult({ suggestion, aspect: '4:3', scanZoom: 1, finalZoom: 2, lens: LENS, now: 0 });

  it('starts with a half-size box around the crop', () => {
    const g = guideGeometry(result, 1, 0, 0, LENS);
    expect(g.zoomRemaining).toBe(2);
    expect(g.half).toBeCloseTo(0.25);
    // Subject (0.6, 0.45) zoomed 2x lands near (0.7, 0.4): nearest third is (2/3, 1/3).
    const c = cropCenter({ x: 0.6, y: 0.45 }, { x: 2 / 3, y: 1 / 3 }, 2);
    expect(g.center.x).toBeCloseTo(c.x, 3);
    expect(g.center.y).toBeCloseTo(c.y, 3);
  });

  it('after centering the box and zooming, the subject sits on the third', () => {
    const t1 = halfTangents('4:3', 1, 24);
    const g0 = guideGeometry(result, 1, 0, 0, LENS);
    // Rotation that brings the box center to the frame center.
    const boxDir = pointToDirection(g0.center, t1);
    const yaw = -boxDir.ax;
    const pitch = -boxDir.ay;

    const aimed = guideGeometry(result, 1, yaw, pitch, LENS);
    expect(isCentered(aimed, 0.001)).toBe(true);

    const zoomed = guideGeometry(result, 2, yaw, pitch, LENS);
    expect(zoomed.zoomRemaining).toBe(1);
    expect(zoomed.half).toBeCloseTo(0.5);
    // Track the subject through the same rotation at 2x.
    const subjectDir = pointToDirection({ x: 0.6, y: 0.45 }, t1);
    const s = directionToPoint(trackDirection(subjectDir, yaw, pitch), halfTangents('4:3', 2, 24));
    // Small-angle model: within a percent of the frame.
    expect(s.x).toBeCloseTo(2 / 3, 1);
    expect(s.y).toBeCloseTo(1 / 3, 1);
  });

  it('never asks to zoom out below the scan zoom', () => {
    const r = buildScanResult({ suggestion, aspect: '4:3', scanZoom: 2, finalZoom: 1.5, lens: LENS, now: 0 });
    expect(r.finalZoom).toBe(2);
  });
});

describe('level', () => {
  it('reads roll from gravity', () => {
    expect(levelFromGravity(0, -9.8, 0).roll).toBeCloseTo(0);
    const th = (10 * Math.PI) / 180;
    expect(levelFromGravity(Math.sin(th), -Math.cos(th), 0).roll).toBeCloseTo(th);
    expect(levelFromGravity(-Math.sin(th), -Math.cos(th), 0).roll).toBeCloseTo(-th);
  });

  it('is unusable when the phone faces up or down', () => {
    expect(levelFromGravity(0, -1, 0).usable).toBe(true);
    expect(levelFromGravity(0, -0.2, -0.98).usable).toBe(false);
    expect(levelFromGravity(0, 0, 0).usable).toBe(false);
  });

  it('smooths the vector', () => {
    expect(smoothVector(null, { x: 1, y: 2, z: 3 }, 0.2)).toEqual({ x: 1, y: 2, z: 3 });
    const v = smoothVector({ x: 0, y: 0, z: 0 }, { x: 10, y: -10, z: 5 }, 0.2);
    expect(v.x).toBeCloseTo(2);
    expect(v.y).toBeCloseTo(-2);
    expect(v.z).toBeCloseTo(1);
  });
});
