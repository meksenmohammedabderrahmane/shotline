/**
 * Camera capture helpers.
 *
 * captureFrame: a small JPEG for the AI. The full photo stays in memory
 * (pictureRef), silently (no shutter sound); only the ~512 px result is encoded.
 *
 * takePhoto: the real photo, cropped to the chosen aspect, saved unedited to
 * the photo library and kept in the cache for the editor. Library permission is
 * asked only here, at the moment of saving.
 */
import type { CameraView, PictureRef } from 'expo-camera';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImageManipulatorContext, ImageRef } from 'expo-image-manipulator';
import { Asset, requestPermissionsAsync } from 'expo-media-library';

import type { Frame } from '../ai/types';
import { AnalyzerError } from '../ai/types';
import { ANALYSIS } from '../config';
import { type Aspect, cropRectForAspect } from './aspect';
import { planFrame } from './framePlan';

/** Scan frames are only needed as base64; do not let them pile up in the cache. */
function deleteQuietly(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // Already gone, or never written.
  }
}

function releaseAll(refs: ({ release: () => void } | null)[]) {
  for (const ref of refs) {
    try {
      ref?.release();
    } catch {
      // Already released.
    }
  }
}

export async function captureFrame(camera: CameraView, aspect: Aspect): Promise<Frame> {
  let picture: PictureRef | null = null;
  let context: ImageManipulatorContext | null = null;
  let image: ImageRef | null = null;
  try {
    picture = await camera.takePictureAsync({
      pictureRef: true,
      quality: ANALYSIS.captureQuality,
      shutterSound: false,
      exif: false,
    });
    const plan = planFrame(picture.width, picture.height, aspect, ANALYSIS.frameMaxSide);
    context = ImageManipulator.manipulate(picture);
    context.crop(plan.crop).resize(plan.resize);
    image = await context.renderAsync();
    const saved = await image.saveAsync({
      base64: true,
      compress: ANALYSIS.frameJpegQuality,
      format: SaveFormat.JPEG,
    });
    deleteQuietly(saved.uri);
    if (!saved.base64) throw new AnalyzerError('unknown', 'Frame encoding returned no data');
    return { base64: saved.base64, mimeType: 'image/jpeg', width: saved.width, height: saved.height };
  } finally {
    releaseAll([context, image, picture]);
  }
}

export type TakenPhoto = {
  /** Cropped photo in the app cache (JPEG, maximum quality). Delete when done. */
  uri: string;
  width: number;
  height: number;
  /** Whether the unedited photo was also saved to the photo library. */
  savedOriginal: boolean;
  /** Set when the library refused access. */
  permissionDenied: boolean;
};

/**
 * Take the real photo, crop it to the chosen aspect and keep it for the editor.
 * The unedited photo is saved to the library first, so a shot is never lost.
 */
export async function takePhoto(camera: CameraView, aspect: Aspect): Promise<TakenPhoto> {
  let picture: PictureRef | null = null;
  let context: ImageManipulatorContext | null = null;
  let image: ImageRef | null = null;
  try {
    picture = await camera.takePictureAsync({ pictureRef: true, quality: 1, exif: true });
    context = ImageManipulator.manipulate(picture);
    context.crop(cropRectForAspect(picture.width, picture.height, aspect));
    image = await context.renderAsync();
    const saved = await image.saveAsync({ compress: 1, format: SaveFormat.JPEG });

    const permission = await requestPermissionsAsync(true);
    let savedOriginal = false;
    if (permission.granted) {
      await Asset.create(saved.uri);
      savedOriginal = true;
    }
    return {
      uri: saved.uri,
      width: saved.width,
      height: saved.height,
      savedOriginal,
      permissionDenied: !permission.granted,
    };
  } finally {
    releaseAll([context, image, picture]);
  }
}
