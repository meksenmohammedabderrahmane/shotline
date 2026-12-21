/**
 * Device motion for the framing guide:
 *  - integrated yaw/pitch since a reset, for keeping the crop box on the scene;
 *  - the gravity vector, for the level line.
 *
 * Uses DeviceMotion. Axis mapping from expo-sensors SDK 58 native source:
 *   rotationRate (deg/s, bias-corrected)  iOS: alpha = z, beta = y, gamma = x
 *                                         Android: alpha = x, beta = y, gamma = z
 *   accelerationIncludingGravity (m/s²)   iOS: (userAcceleration + gravity) * g.
 *                                         Android: accelerometer - 2 * gravity.
 *                                         Both point down when upright
 *                                         (y = -9.8), so no sign change.
 * Yaw is rotation about the device's y axis (vertical in portrait), pitch about x.
 *
 * Values live in refs (no re-render per sample); `tick` bumps once per sample
 * while a consumer needs live updates.
 */
import { DeviceMotion } from 'expo-sensors';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { MOTION } from '../config';
import { Level, levelFromGravity, smoothVector } from './level';
import { recordGravity } from './upright';

const DEG = Math.PI / 180;

export function useMotion(live: boolean) {
  const yaw = useRef(0);
  const pitch = useRef(0);
  const gravity = useRef<{ x: number; y: number; z: number } | null>(null);
  const lastTs = useRef<number | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  const [tick, setTick] = useState(0);
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    let subscription: { remove: () => void } | null = null;
    let cancelled = false;
    DeviceMotion.isAvailableAsync()
      .then((ok) => {
        if (cancelled) return;
        setAvailable(ok);
        if (!ok) return;
        DeviceMotion.setUpdateInterval(MOTION.updateIntervalMs);
        subscription = DeviceMotion.addListener((m) => {
          const now = Date.now();
          const r = m.rotationRate;
          if (r) {
            const rateX = Platform.OS === 'ios' ? r.gamma : r.alpha; // deg/s about device x
            const rateY = r.beta; // deg/s about device y
            const prev = lastTs.current;
            const dt = prev === null ? 0 : Math.min(0.1, Math.max(0, (now - prev) / 1000));
            yaw.current += (MOTION.flipYaw ? -1 : 1) * rateY * DEG * dt;
            pitch.current += (MOTION.flipPitch ? -1 : 1) * rateX * DEG * dt;
          }
          lastTs.current = now;
          const a = m.accelerationIncludingGravity;
          if (a) {
            gravity.current = smoothVector(gravity.current, { x: a.x, y: a.y, z: a.z }, MOTION.levelSmoothing);
            recordGravity(gravity.current);
          }
          if (liveRef.current) setTick((t) => (t + 1) % 1_000_000);
        });
      })
      .catch(() => {
        if (!cancelled) setAvailable(false);
      });
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, []);

  /** Zero the integrated angles (call at the moment of a scan capture). */
  const resetAngles = useCallback(() => {
    yaw.current = 0;
    pitch.current = 0;
  }, []);

  const angles = useCallback(() => ({ yaw: yaw.current, pitch: pitch.current }), []);

  const level = useCallback((): Level => {
    const g = gravity.current;
    if (!g) return { roll: 0, usable: false };
    const l = levelFromGravity(g.x, g.y, g.z);
    return { roll: (MOTION.flipRoll ? -1 : 1) * l.roll, usable: l.usable };
  }, []);

  return { available, tick, resetAngles, angles, level };
}
