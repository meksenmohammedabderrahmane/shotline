/**
 * GPU rendering with Skia: load a photo, resize it with mipmapped sampling,
 * apply the edit shader, encode JPEG and save to the photo library.
 */
import {
  FilterMode,
  ImageFormat,
  MipmapMode,
  type SkCanvas,
  type SkImage,
  type SkRuntimeEffect,
  Skia,
  TileMode,
} from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';
import { Asset, requestPermissionsAsync } from 'expo-media-library';

import type { CropRect } from '../camera/aspect';
import { exportPlan, type ExportPreset } from './exportPlan';
import { type EditParams, withExtraSharpen } from './params';
import { EDIT_SKSL, editUniformArray } from './shader';

const JPEG_QUALITY = 95;

let effect: SkRuntimeEffect | null = null;

/** The compiled edit shader (compiled once). */
export function editEffect(): SkRuntimeEffect {
  if (!effect) {
    effect = Skia.RuntimeEffect.Make(EDIT_SKSL);
    if (!effect) throw new Error('Edit shader failed to compile');
  }
  return effect;
}

export async function loadImage(uri: string): Promise<SkImage> {
  const data = await Skia.Data.fromURI(uri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) throw new Error('Could not decode the photo');
  return image;
}

function snapshot(width: number, height: number, draw: (canvas: SkCanvas) => void): SkImage {
  const surface = Skia.Surface.MakeOffscreen(width, height);
  if (!surface) throw new Error('Could not create a drawing surface');
  draw(surface.getCanvas());
  surface.flush();
  const image = surface.makeImageSnapshot();
  // A CPU-side copy can be shown in a <Canvas> and encoded from any thread.
  return image.makeNonTextureImage() ?? image;
}

/** Crop and resize with mipmapped linear sampling (clean downscaling). */
export function resizeImage(image: SkImage, crop: CropRect, width: number, height: number): SkImage {
  return snapshot(width, height, (canvas) => {
    canvas.drawImageRectOptions(
      image,
      Skia.XYWHRect(crop.originX, crop.originY, crop.width, crop.height),
      Skia.XYWHRect(0, 0, width, height),
      FilterMode.Linear,
      MipmapMode.Linear,
    );
  });
}

/** Apply the edit at the image's own resolution. */
export function applyEdit(image: SkImage, params: EditParams): SkImage {
  const width = image.width();
  const height = image.height();
  const child = image.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None);
  const shader = editEffect().makeShaderWithChildren(editUniformArray(params, { width, height, texel: 1 }), [child]);
  const paint = Skia.Paint();
  paint.setShader(shader);
  return snapshot(width, height, (canvas) => canvas.drawRect(Skia.XYWHRect(0, 0, width, height), paint));
}

export type ExportResult = { ok: true } | { ok: false; reason: 'permission' | 'error'; message?: string };

/** Render the edit for a preset and save it to the photo library. */
export async function exportEdited(image: SkImage, params: EditParams, preset: ExportPreset): Promise<ExportResult> {
  let file: File | null = null;
  try {
    const permission = await requestPermissionsAsync(true);
    if (!permission.granted) return { ok: false, reason: 'permission' };

    const plan = exportPlan(image.width(), image.height(), preset);
    const sized =
      plan.width === image.width() && plan.height === image.height() && plan.crop.originX === 0 && plan.crop.originY === 0
        ? image
        : resizeImage(image, plan.crop, plan.width, plan.height);
    const edited = applyEdit(sized, withExtraSharpen(params, plan.extraSharpen));
    const bytes = edited.encodeToBytes(ImageFormat.JPEG, JPEG_QUALITY);
    if (!bytes || bytes.length === 0) throw new Error('JPEG encoding failed');

    file = new File(Paths.cache, `shotline-${preset}-${Date.now()}.jpg`);
    await file.write(bytes);
    await Asset.create(file.uri);
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: 'error', message: e instanceof Error ? e.message : String(e) };
  } finally {
    try {
      file?.delete();
    } catch {
      // The library keeps its own copy; a leftover cache file is harmless.
    }
  }
}
