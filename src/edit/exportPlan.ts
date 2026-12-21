/**
 * Export sizes. Pure, unit tested.
 *
 * Social apps resize and recompress whatever is uploaded. Sending exactly their
 * display size (1080 px wide) means they keep the file as is, which is what keeps
 * photos crisp there. A little extra sharpening compensates for the downscale.
 */
import { type CropRect, cropRectForRatio } from '../camera/aspect';

export type ExportPreset = 'full' | 'feed' | 'story';

export type ExportPlan = {
  crop: CropRect;
  width: number;
  height: number;
  /** Added to the sharpen parameter for this output. */
  extraSharpen: number;
};

const SOCIAL_WIDTH = 1080;

const PRESETS: Record<ExportPreset, { ratio: number | null; width: number | null; extraSharpen: number }> = {
  /** Full resolution, the photo's own shape. */
  full: { ratio: null, width: null, extraSharpen: 0 },
  /** Instagram portrait post, 4:5, 1080 x 1350. */
  feed: { ratio: 4 / 5, width: SOCIAL_WIDTH, extraSharpen: 0.15 },
  /** Stories, Reels, TikTok, 9:16, 1080 x 1920. */
  story: { ratio: 9 / 16, width: SOCIAL_WIDTH, extraSharpen: 0.15 },
};

export function exportPlan(srcWidth: number, srcHeight: number, preset: ExportPreset): ExportPlan {
  const p = PRESETS[preset];
  const crop =
    p.ratio === null
      ? { originX: 0, originY: 0, width: srcWidth, height: srcHeight }
      : cropRectForRatio(srcWidth, srcHeight, p.ratio);
  if (p.width === null || crop.width === 0) {
    return { crop, width: crop.width, height: crop.height, extraSharpen: p.extraSharpen };
  }
  // Never upscale: a smaller crop is exported at its own size.
  const scale = Math.min(1, p.width / crop.width);
  return {
    crop,
    width: Math.round(crop.width * scale),
    height: Math.round(crop.height * scale),
    extraSharpen: scale < 1 ? p.extraSharpen : 0,
  };
}

/** Size that fits inside maxW x maxH keeping the aspect, never upscaled. */
export function fitSize(w: number, h: number, maxW: number, maxH: number): { width: number; height: number } {
  if (!(w > 0) || !(h > 0)) return { width: 0, height: 0 };
  const s = Math.min(1, maxW / w, maxH / h);
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}
