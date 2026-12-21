/**
 * How to turn a full camera photo into the small frame sent to the AI:
 * crop to the chosen aspect (same framing as the preview), then shrink so the
 * long side is at most `maxSide` pixels. Never upscales.
 */
import { Aspect, CropRect, cropRectForAspect } from './aspect';

export type FramePlan = {
  crop: CropRect;
  resize: { width: number; height: number };
};

export function planFrame(imageWidth: number, imageHeight: number, aspect: Aspect, maxSide: number): FramePlan {
  const crop = cropRectForAspect(imageWidth, imageHeight, aspect);
  const longSide = Math.max(crop.width, crop.height);
  const limit = Number.isFinite(maxSide) && maxSide > 0 ? maxSide : longSide;
  const scale = longSide > 0 ? Math.min(1, limit / longSide) : 0;
  return {
    crop,
    resize: {
      width: Math.max(0, Math.round(crop.width * scale)),
      height: Math.max(0, Math.round(crop.height * scale)),
    },
  };
}
