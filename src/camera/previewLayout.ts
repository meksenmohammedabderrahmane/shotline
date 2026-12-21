/**
 * Layout of the camera preview, modeled on the native iPhone Camera app.
 *
 * The preview is a full-width rectangle of the chosen aspect (see aspect.ts),
 * with bars above and below. Inside it the camera feed is aspect-filled, which
 * gives the same centered crop that is later applied to the photo and the AI
 * frame, so overlay coordinates map 1:1 onto this rectangle.
 *
 * Vertical placement: 36% of the leftover height goes above the preview. That
 * matches the native app in 16:9 (thin top bar, slightly taller bottom bar).
 * 1:1 is centered inside the 4:3 rectangle, like the native app.
 */
import { Aspect, portraitRatio } from './aspect';

const TOP_SHARE = 0.36;

export type PreviewRect = { left: number; top: number; width: number; height: number };

function fitRect(w: number, h: number, ratio: number): PreviewRect {
  let width = w;
  let height = w / ratio;
  if (height > h) {
    height = h;
    width = h * ratio;
  }
  return {
    left: Math.round((w - width) / 2),
    top: Math.round((h - height) * TOP_SHARE),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export function computePreviewRect(screenWidth: number, screenHeight: number, aspect: Aspect): PreviewRect {
  const w = Math.max(0, Number.isFinite(screenWidth) ? screenWidth : 0);
  const h = Math.max(0, Number.isFinite(screenHeight) ? screenHeight : 0);
  if (w === 0 || h === 0) return { left: 0, top: 0, width: 0, height: 0 };

  if (aspect !== '1:1') return fitRect(w, h, portraitRatio(aspect));

  // 1:1 sits centered inside the 4:3 rectangle.
  const outer = fitRect(w, h, portraitRatio('4:3'));
  const side = Math.min(outer.width, outer.height);
  return {
    left: Math.round(outer.left + (outer.width - side) / 2),
    top: Math.round(outer.top + (outer.height - side) / 2),
    width: side,
    height: side,
  };
}
