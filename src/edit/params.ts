/**
 * Photo edit parameters, modeled on the basic panel of desktop photo editors.
 * Pure, unit tested.
 *
 * Every value is 0 when neutral. Ranges are what the sliders allow; the AI's
 * suggestions are held to narrower limits so its edits stay natural.
 */
export const EDIT_KEYS = [
  'exposure',
  'contrast',
  'highlights',
  'shadows',
  'whites',
  'blacks',
  'temperature',
  'tint',
  'vibrance',
  'saturation',
  'structure',
  'sharpen',
  'vignette',
] as const;

export type EditKey = (typeof EDIT_KEYS)[number];
export type EditParams = Record<EditKey, number>;

export type EditGroup = 'light' | 'color' | 'detail';

type Spec = {
  label: string;
  group: EditGroup;
  min: number;
  max: number;
  /** Limit for AI suggestions (symmetric for bipolar ranges). */
  aiMax: number;
};

export const EDIT_SPECS: Record<EditKey, Spec> = {
  exposure: { label: 'Exposure', group: 'light', min: -2, max: 2, aiMax: 1 },
  contrast: { label: 'Contrast', group: 'light', min: -1, max: 1, aiMax: 0.5 },
  highlights: { label: 'Highlights', group: 'light', min: -1, max: 1, aiMax: 0.7 },
  shadows: { label: 'Shadows', group: 'light', min: -1, max: 1, aiMax: 0.7 },
  whites: { label: 'Whites', group: 'light', min: -1, max: 1, aiMax: 0.5 },
  blacks: { label: 'Blacks', group: 'light', min: -1, max: 1, aiMax: 0.5 },
  temperature: { label: 'Temperature', group: 'color', min: -1, max: 1, aiMax: 0.5 },
  tint: { label: 'Tint', group: 'color', min: -1, max: 1, aiMax: 0.4 },
  vibrance: { label: 'Vibrance', group: 'color', min: -1, max: 1, aiMax: 0.5 },
  saturation: { label: 'Saturation', group: 'color', min: -1, max: 1, aiMax: 0.3 },
  structure: { label: 'Structure', group: 'detail', min: -1, max: 1, aiMax: 0.5 },
  sharpen: { label: 'Sharpen', group: 'detail', min: 0, max: 1, aiMax: 0.5 },
  vignette: { label: 'Vignette', group: 'detail', min: 0, max: 1, aiMax: 0.4 },
};

export const NEUTRAL: EditParams = Object.fromEntries(EDIT_KEYS.map((k) => [k, 0])) as EditParams;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function clampParam(key: EditKey, value: number): number {
  const s = EDIT_SPECS[key];
  return Number.isFinite(value) ? clamp(value, s.min, s.max) : 0;
}

export function clampParams(p: Partial<EditParams>): EditParams {
  const out = { ...NEUTRAL };
  for (const k of EDIT_KEYS) out[k] = clampParam(k, p[k] ?? 0);
  return out;
}

/** Hold AI suggestions to the natural-looking limits. */
export function limitForAi(p: EditParams): EditParams {
  const out = { ...NEUTRAL };
  for (const k of EDIT_KEYS) {
    const s = EDIT_SPECS[k];
    const lo = s.min < 0 ? -s.aiMax : 0;
    out[k] = clamp(clampParam(k, p[k]), lo, s.aiMax);
  }
  return out;
}

export function isNeutral(p: EditParams): boolean {
  return EDIT_KEYS.every((k) => Math.abs(p[k]) < 1e-6);
}

/** Extra output sharpening, e.g. after downscaling for social media. */
export function withExtraSharpen(p: EditParams, amount: number): EditParams {
  return { ...p, sharpen: clampParam('sharpen', p.sharpen + amount) };
}

/** Slider label: exposure in EV with sign, others as -100..100. */
export function formatParam(key: EditKey, value: number): string {
  if (key === 'exposure') return `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
  const n = Math.round(value * 100);
  return EDIT_SPECS[key].min < 0 && n > 0 ? `+${n}` : `${n}`;
}
