import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { ZOOM } from '../config';
import {
  ZoomPlatform,
  clampMultiplier,
  easeOutCubic,
  interpolateMultiplier,
  modelFor,
  multiplierToZoom,
} from './zoom';

export const zoomPlatform: ZoomPlatform = Platform.OS === 'android' ? 'android' : 'ios';
const model = () => modelFor(zoomPlatform);

/**
 * Holds the current zoom multiplier (starts at 1x, the wide lens) and animates
 * it toward a target. Returns the CameraView `zoom` value (0..1) ready to pass as a prop.
 */
export function useAnimatedZoom() {
  const [multiplier, setMultiplier] = useState(() => clampMultiplier(1, model()));
  const current = useRef(multiplier);
  const frame = useRef<number | null>(null);

  const cancel = useCallback(() => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
  }, []);

  const animateTo = useCallback(
    (target: number) => {
      cancel();
      const from = current.current;
      const to = clampMultiplier(target, model());
      const start = Date.now();
      const step = () => {
        const t = (Date.now() - start) / ZOOM.animationMs;
        const next = interpolateMultiplier(from, to, easeOutCubic(t));
        current.current = next;
        setMultiplier(next);
        frame.current = t < 1 ? requestAnimationFrame(step) : null;
      };
      frame.current = requestAnimationFrame(step);
    },
    [cancel],
  );

  useEffect(() => cancel, [cancel]);

  return {
    multiplier,
    zoom: multiplierToZoom(multiplier, model()),
    animateTo,
  };
}
