/**
 * Photo aspect ratios, like the native iPhone Camera app.
 *
 * The sensor always delivers 4:3 (3:4 in portrait). 16:9, 4:5 (Instagram
 * portrait) and 1:1 are centered crops of that frame. The preview shows the crop live (aspect-fill inside a
 * view of the chosen shape), and the same crop is applied to the saved photo
 * and to the frame sent to the AI, so all three match.
 */

export type Aspect = '16:9' | '4:3' | '4:5' | '1:1';

export const ASPECTS: readonly Aspect[] = ['16:9', '4:3', '4:5', '1:1'];

/** Portrait width / height of the sensor frame. */
export const SENSOR_PORTRAIT_RATIO = 3 / 4;

/** Portrait width / height for each aspect. */
export function portraitRatio(aspect: Aspect): number {
  switch (aspect) {
    case '16:9':
      return 9 / 16;
    case '4:5':
      return 4 / 5;
    case '1:1':
      return 1;
    default:
      return 3 / 4;
  }
}

/** Next aspect in the cycle 16:9 -> 4:3 -> 4:5 -> 1:1 -> 16:9. */
export function nextAspect(aspect: Aspect): Aspect {
  const i = ASPECTS.indexOf(aspect);
  return ASPECTS[(i + 1) % ASPECTS.length];
}

export type CropRect = { originX: number; originY: number; width: number; height: number };

/**
 * Centered crop of an image to the given aspect, in image pixels.
 * Shape matches expo-image-manipulator's crop action.
 */
export function cropRectForAspect(imageWidth: number, imageHeight: number, aspect: Aspect): CropRect {
  return cropRectForRatio(imageWidth, imageHeight, portraitRatio(aspect));
}

/** Centered crop to a portrait width/height ratio (landscape images get the inverse). */
export function cropRectForRatio(imageWidth: number, imageHeight: number, portrait: number): CropRect {
  const w = Math.max(0, Number.isFinite(imageWidth) ? imageWidth : 0);
  const h = Math.max(0, Number.isFinite(imageHeight) ? imageHeight : 0);
  if (w === 0 || h === 0) return { originX: 0, originY: 0, width: 0, height: 0 };

  // Orientation follows the image: a landscape image gets the landscape form of the ratio.
  const target = w <= h ? portrait : 1 / portrait;

  let cw = w;
  let ch = w / target;
  if (ch > h) {
    ch = h;
    cw = h * target;
  }
  cw = Math.round(cw);
  ch = Math.round(ch);
  return {
    originX: Math.round((w - cw) / 2),
    originY: Math.round((h - ch) / 2),
    width: cw,
    height: ch,
  };
}
