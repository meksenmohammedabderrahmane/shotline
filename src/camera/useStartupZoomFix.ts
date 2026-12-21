import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Workaround: on iPhones with a multi-lens back camera, expo-camera in Expo Go
 * starts on the ultra-wide (0.5x) lens even though zoom = 0 should be the main
 * 1x lens. The native side only applies the 1x lens when the `zoom` prop changes,
 * and at startup it is already 0, so nothing is applied. Observed on device
 * 2026-12-20: zooming to 2x and back to 1x fixes it.
 *
 * This hook does that automatically: when the camera reports ready, it adds a
 * tiny offset to zoom for a moment and then removes it, which makes the native
 * side apply the real 1x lens. The offset (0.001) is far below anything visible.
 */
const NUDGE = 0.001;
/** Delay before removing the offset; gives the capture session time to settle. */
const SETTLE_MS = 250;

export function useStartupZoomFix() {
  const [offset, setOffset] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onCameraReady = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setOffset(NUDGE);
    timer.current = setTimeout(() => {
      timer.current = null;
      setOffset(0);
    }, SETTLE_MS);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  /** Apply to the zoom passed to CameraView. Keeps the result inside 0..1. */
  const apply = useCallback((zoom: number) => Math.min(1, zoom + offset), [offset]);

  return { onCameraReady, apply };
}
