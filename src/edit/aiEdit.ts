/**
 * AI auto-edit: Gemini looks at a small copy of the photo and returns edit
 * parameters (numbers), which the app applies to the full-size photo itself.
 * The photo is never redrawn by the model, so details and faces stay real.
 */
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { generateJson, type JsonRequest } from '../ai/gemini';
import { limitWords } from '../ai/schema';
import { AnalyzerError, type Frame } from '../ai/types';
import { EDIT_KEYS, type EditParams, NEUTRAL, clampParams, limitForAi } from './params';

const EDIT_SYSTEM = `You are a professional photo retoucher editing one photo taken with a phone.
Return the slider settings for a natural, polished edit that makes it look like it was shot on a high-end camera and edited by a pro, ready to post on social media.

Sliders (0 means unchanged):
- exposure: brightness in stops, -1 to 1. Fix under or over exposure only.
- contrast: -0.5 to 0.5. Flat, hazy or overcast photos need more; harsh midday light may need less.
- highlights: -0.7 to 0.7. Negative recovers bright skies, windows and skin shine.
- shadows: -0.7 to 0.7. Positive opens dark areas and backlit faces.
- whites: -0.5 to 0.5. Sets the brightest tones; positive adds sparkle, negative avoids clipping.
- blacks: -0.5 to 0.5. Negative gives deeper, richer blacks; positive gives a faded look.
- temperature: -0.5 to 0.5. Positive warmer, negative cooler. Correct color casts; keep skin natural.
- tint: -0.4 to 0.4. Positive magenta, negative green. Correct casts from artificial light.
- vibrance: -0.5 to 0.5. Boosts muted colors more than strong ones; safer than saturation.
- saturation: -0.3 to 0.3. Use sparingly.
- structure: -0.5 to 0.5. Local contrast. Positive brings out texture in landscapes, architecture and food; keep it low or negative on faces.
- sharpen: 0 to 0.5. Fine detail.
- vignette: 0 to 0.4. Darkens corners to draw the eye to the subject.

Rules: be subtle; a good edit is often 0.1 to 0.3 per slider and many sliders stay near 0. Never make skin orange or grey. Keep whites neutral unless the scene is golden hour or candlelight.
summary: what the edit does, at most 8 words, for example "Warmer light, deeper blacks, crisper details".`;

const NUMBER = { type: 'NUMBER' };

export const EDIT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    ...Object.fromEntries(EDIT_KEYS.map((k) => [k, NUMBER])),
    summary: { type: 'STRING' },
  },
  required: [...EDIT_KEYS, 'summary'],
  propertyOrdering: [...EDIT_KEYS, 'summary'],
};

const EDIT_REQUEST: JsonRequest = {
  system: EDIT_SYSTEM,
  user: 'Edit this photo.',
  schema: EDIT_SCHEMA,
  temperature: 0.3,
  maxOutputTokens: 400,
};

export type AiEdit = { params: EditParams; summary: string };

/** Validate the model's JSON: numbers only, missing sliders are 0, held to AI limits. */
export function parseEdit(raw: unknown): AiEdit {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw new AnalyzerError('invalid_response', 'Edit is not JSON');
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AnalyzerError('invalid_response', 'Edit is not an object');
  }
  const obj = value as Record<string, unknown>;
  const params: Partial<EditParams> = {};
  for (const k of EDIT_KEYS) {
    const v = obj[k];
    if (v === undefined || v === null) continue;
    const n = typeof v === 'string' ? Number(v) : v;
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      throw new AnalyzerError('invalid_response', `${k} is not a number`);
    }
    params[k] = n;
  }
  const summary = typeof obj.summary === 'string' ? limitWords(obj.summary, 8) : '';
  return { params: limitForAi(clampParams({ ...NEUTRAL, ...params })), summary };
}

const AI_FRAME_MAX_SIDE = 768;

/** Small JPEG of the photo for the model. */
export async function photoFrame(uri: string, width: number, height: number): Promise<Frame> {
  const scale = Math.min(1, AI_FRAME_MAX_SIDE / Math.max(width, height));
  const context = ImageManipulator.manipulate(uri);
  try {
    context.resize({ width: Math.round(width * scale), height: Math.round(height * scale) });
    const image = await context.renderAsync();
    try {
      const saved = await image.saveAsync({ base64: true, compress: 0.7, format: SaveFormat.JPEG });
      try {
        new File(saved.uri).delete();
      } catch {
        // Only the base64 is needed.
      }
      if (!saved.base64) throw new AnalyzerError('unknown', 'Frame encoding returned no data');
      return { base64: saved.base64, mimeType: 'image/jpeg', width: saved.width, height: saved.height };
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

export async function suggestEdit(apiKey: string, frame: Frame, signal: AbortSignal): Promise<AiEdit> {
  return parseEdit(await generateJson(apiKey, frame, EDIT_REQUEST, signal));
}
