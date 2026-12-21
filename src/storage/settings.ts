/**
 * Persistent settings, in the device's secure storage (iOS Keychain /
 * Android Keystore) via expo-secure-store. Nothing is stored anywhere else.
 *
 * The API key is never logged and never leaves the device except in the
 * x-goog-api-key header of requests to Google.
 */
import * as SecureStore from 'expo-secure-store';

import { ZOOM } from '../config';

const KEY_ITEM = 'shotline.geminiApiKey';
const PREFS_ITEM = 'shotline.prefs';

export type Prefs = {
  /** AI framing guide on the camera screen. */
  aiFraming: boolean;
  /** AI auto-edit in the editor. */
  aiEdit: boolean;
  /** The key screen was shown once (saved or skipped). */
  onboarded: boolean;
  /** Android only: the phone's max camera zoom ratio (see zoom.ts). */
  androidMaxZoom: number;
};

/** Choices offered for androidMaxZoom. */
export const ANDROID_MAX_ZOOM_STEPS = [2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 50, 100] as const;

export const DEFAULT_PREFS: Prefs = {
  aiFraming: true,
  aiEdit: true,
  onboarded: false,
  androidMaxZoom: ZOOM.android.maxRatio,
};

/** Parse stored prefs; unknown or broken values fall back to defaults. */
export function parsePrefs(raw: string | null): Prefs {
  if (!raw) return { ...DEFAULT_PREFS };
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof Prefs, unknown>>;
    const pick = (k: 'aiFraming' | 'aiEdit' | 'onboarded') =>
      typeof v[k] === 'boolean' ? (v[k] as boolean) : DEFAULT_PREFS[k];
    const zoom = v.androidMaxZoom;
    const androidMaxZoom =
      typeof zoom === 'number' && Number.isFinite(zoom) && zoom >= 2 && zoom <= 100
        ? zoom
        : DEFAULT_PREFS.androidMaxZoom;
    return { aiFraming: pick('aiFraming'), aiEdit: pick('aiEdit'), onboarded: pick('onboarded'), androidMaxZoom };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

/** Clean up a pasted key: trim whitespace and stray quotes or line breaks. */
export function normalizeKey(input: string): string {
  return input.replace(/\s+/g, '').replace(/^["']+|["']+$/g, '');
}

/** "••••abcd" for display; never show the whole key. */
export function maskKey(key: string): string {
  return key.length <= 4 ? '••••' : `••••${key.slice(-4)}`;
}

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export async function loadApiKey(): Promise<string | null> {
  try {
    const key = await SecureStore.getItemAsync(KEY_ITEM, OPTIONS);
    return key ? key : null;
  } catch {
    return null;
  }
}

export async function saveApiKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_ITEM, key, OPTIONS);
}

export async function deleteApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_ITEM, OPTIONS);
}

export async function loadPrefs(): Promise<Prefs> {
  try {
    return parsePrefs(await SecureStore.getItemAsync(PREFS_ITEM, OPTIONS));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function savePrefs(prefs: Prefs): Promise<void> {
  await SecureStore.setItemAsync(PREFS_ITEM, JSON.stringify(prefs), OPTIONS);
}
