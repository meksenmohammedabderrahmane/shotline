/**
 * The framing-guide flow:
 *
 *   idle --(tap Scan)--> scanning --(AI result)--> guiding
 *   scanning --(tap Cancel / error)--> idle
 *   guiding --(box centered for a moment)--> zooming --> framed
 *   framed --(box drifts away)--> guiding
 *   any --(photo taken / aspect change / result expired)--> idle
 *
 * One capture and one AI request per scan, only when the user asks. Between
 * scans the crop box is kept on the scene with the gyroscope.
 */
import type { CameraView } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { Analyzer } from '../ai/analyzer';
import { AnalyzerError, AnalyzerErrorKind, toAnalyzerError } from '../ai/types';
import { ANALYSIS, GUIDE, LENS, ZOOM } from '../config';
import type { Aspect } from './aspect';
import { backoffDelay } from './backoff';
import { captureFrame } from './capture';
import {
  GuideGeometry,
  ScanResult,
  buildScanResult,
  centerTolerance,
  guideGeometry,
  isCentered,
  moveHint,
  moveHintText,
} from './guide';
import type { Level } from './level';
import { useMotion } from './useMotion';
import { clampMultiplier, modelFor } from './zoom';
import { zoomPlatform } from './useAnimatedZoom';

export type GuidePhase = 'off' | 'idle' | 'scanning' | 'guiding' | 'zooming' | 'framed';

export type GuideStatus = {
  phase: GuidePhase;
  /** Last scan failed; cleared by the next scan. */
  error?: AnalyzerErrorKind;
  /** Scanning is blocked until this time after a failure. */
  retryAt?: number;
  /** Zoom at which the box fills the frame. */
  finalZoom?: number;
  /** "Move right and up" while guiding; null when centered. */
  hint?: string | null;
};

type Options = {
  cameraRef: RefObject<CameraView | null>;
  cameraReady: boolean;
  enabled: boolean;
  analyzer: Analyzer | null;
  aspect: Aspect;
  /** Current zoom multiplier (animated value). */
  zoom: number;
  animateZoomTo: (multiplier: number) => void;
};

const LENS_PARAMS = { equivFocalMm: LENS.mainEquivFocalMm };
const zoomModel = () => modelFor(zoomPlatform);
const BRAIN_TICK_MS = 80;

function haptic(kind: 'found' | 'align' | 'framed') {
  const p =
    kind === 'framed'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  p.catch(() => undefined);
}

function tolerance(g: GuideGeometry): number {
  return centerTolerance(g, GUIDE.centerTolerance, GUIDE.centerToleranceMin);
}

export function useGuide({ cameraRef, cameraReady, enabled, analyzer, aspect, zoom, animateZoomTo }: Options) {
  const [phase, setPhaseState] = useState<GuidePhase>('off');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<{ kind: AnalyzerErrorKind; retryAt: number } | null>(null);

  const live = phase === 'guiding' || phase === 'zooming' || phase === 'framed';
  // Destructure: the callbacks are stable, the object returned by useMotion is not.
  const { available: motionAvailable, tick, resetAngles, angles, level } = useMotion(live);

  const latest = useRef({ cameraReady, enabled, analyzer, aspect, zoom, animateZoomTo });
  latest.current = { cameraReady, enabled, analyzer, aspect, zoom, animateZoomTo };
  const phaseRef = useRef<GuidePhase>('off');
  const resultRef = useRef<ScanResult | null>(null);
  const inFlight = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const failures = useRef(0);
  const retryAt = useRef(0);
  const alignedSince = useRef<number | null>(null);
  const zoomDoneAt = useRef(0);
  const resizing = useRef(false);
  const appActive = useRef(AppState.currentState === 'active');
  const mounted = useRef(true);

  const setPhase = useCallback((p: GuidePhase) => {
    phaseRef.current = p;
    if (mounted.current) setPhaseState(p);
  }, []);

  const setScan = useCallback((r: ScanResult | null) => {
    resultRef.current = r;
    alignedSince.current = null;
    if (mounted.current) setResult(r);
  }, []);

  /** Drop the guide (and any scan in flight) and go back to idle. */
  const reset = useCallback(() => {
    abort.current?.abort();
    setScan(null);
    setPhase(phaseRef.current === 'off' ? 'off' : 'idle');
  }, [setPhase, setScan]);

  const scan = useCallback(async () => {
    const camera = cameraRef.current;
    const { analyzer: activeAnalyzer, cameraReady: ready, enabled: on } = latest.current;
    if (!camera || !activeAnalyzer || !ready || !on || inFlight.current) return;
    if (Date.now() < retryAt.current) return;

    abort.current?.abort();
    setScan(null);
    inFlight.current = true;
    if (mounted.current) setError(null);
    setPhase('scanning');
    const scanAspect = latest.current.aspect;
    const scanZoom = latest.current.zoom;
    const controller = new AbortController();
    abort.current = controller;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ANALYSIS.requestTimeoutMs);

    try {
      // Angles are measured from the moment of capture.
      resetAngles();
      const frame = await captureFrame(camera, scanAspect);
      if (controller.signal.aborted) throw new AnalyzerError(timedOut ? 'timeout' : 'aborted', 'Aborted');
      const suggestion = await activeAnalyzer.analyze(frame, controller.signal);
      if (controller.signal.aborted) throw new AnalyzerError(timedOut ? 'timeout' : 'aborted', 'Aborted');
      // Framing changed while the AI was thinking: this result no longer applies.
      if (latest.current.aspect !== scanAspect) throw new AnalyzerError('aborted', 'Aspect changed');

      failures.current = 0;
      retryAt.current = 0;
      const finalZoom = clampMultiplier(scanZoom * suggestion.idealZoomFactor, zoomModel());
      setScan(
        buildScanResult({ suggestion, aspect: scanAspect, scanZoom, finalZoom, lens: LENS_PARAMS, now: Date.now() }),
      );
      haptic('found');
      setPhase('guiding');
    } catch (e) {
      const err = timedOut ? new AnalyzerError('timeout', 'Analysis timed out') : toAnalyzerError(e);
      if (err.kind !== 'aborted') {
        failures.current += 1;
        let delay = backoffDelay(failures.current, ANALYSIS.backoff, err.retryAfterMs);
        if (err.kind === 'auth' || err.kind === 'no_key') delay = 0; // Waiting will not fix these.
        retryAt.current = Date.now() + delay;
        if (mounted.current) setError({ kind: err.kind, retryAt: retryAt.current });
      }
      if (phaseRef.current === 'scanning') setPhase(latest.current.enabled ? 'idle' : 'off');
    } finally {
      clearTimeout(timeout);
      if (abort.current === controller) abort.current = null;
      inFlight.current = false;
    }
  }, [cameraRef, resetAngles, setPhase, setScan]);

  /** Stop a scan in flight. */
  const cancel = useCallback(() => {
    abort.current?.abort();
  }, []);

  // The "brain": moves through the phases. Reads everything from refs, so it is
  // set up once and never torn down mid-scan.
  useEffect(() => {
    const id = setInterval(() => {
      const { cameraReady: ready, enabled: on, analyzer: a, zoom: zoomNow } = latest.current;
      const now = Date.now();

      if (!on || !a || !ready || !appActive.current) {
        if (phaseRef.current !== 'off') {
          abort.current?.abort();
          setScan(null);
          setPhase('off');
        }
        return;
      }
      if (phaseRef.current === 'off') setPhase('idle');

      const r = resultRef.current;
      if (!r) return;
      if (now - r.createdAt > GUIDE.resultTtlMs) {
        setScan(null);
        setPhase('idle');
        return;
      }

      const { yaw, pitch } = angles();
      const g = guideGeometry(r, zoomNow, yaw, pitch, LENS_PARAMS);
      const tol = tolerance(g);

      switch (phaseRef.current) {
        case 'guiding': {
          if (resizing.current || !isCentered(g, tol)) {
            alignedSince.current = null;
            return;
          }
          alignedSince.current ??= now;
          if (now - alignedSince.current < GUIDE.alignHoldMs) return;
          const needsZoom = g.zoomRemaining > GUIDE.minZoomRatio || zoomNow / r.finalZoom > GUIDE.minZoomRatio;
          if (needsZoom) {
            haptic('align');
            latest.current.animateZoomTo(r.finalZoom);
            zoomDoneAt.current = now + ZOOM.animationMs + 100;
            setPhase('zooming');
          } else {
            haptic('framed');
            setPhase('framed');
          }
          return;
        }
        case 'zooming':
          if (now >= zoomDoneAt.current) {
            haptic('framed');
            setPhase('framed');
          }
          return;
        case 'framed':
          if (!isCentered(g, tol * GUIDE.leaveFactor)) {
            alignedSince.current = null;
            setPhase('guiding');
          }
          return;
        default:
          return;
      }
    }, BRAIN_TICK_MS);
    return () => clearInterval(id);
  }, [angles, setPhase, setScan]);

  // Unmount only: stop work and state updates.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abort.current?.abort();
    };
  }, []);

  // Pause in the background (the camera stops there).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      appActive.current = state === 'active';
    });
    return () => sub.remove();
  }, []);

  // A new aspect means a new framing: drop the guide.
  const lastAspect = useRef(aspect);
  useEffect(() => {
    if (lastAspect.current !== aspect) {
      lastAspect.current = aspect;
      reset();
    }
  }, [aspect, reset]);

  /** The user is dragging the box's resize handle; hold off the auto-zoom. */
  const setResizing = useCallback((on: boolean) => {
    resizing.current = on;
    alignedSince.current = null;
  }, []);

  /** Lock a new box size (the user let go of the resize handle). */
  const setFinalZoom = useCallback(
    (multiplier: number) => {
      const r = resultRef.current;
      if (!r) return;
      const finalZoom = clampMultiplier(multiplier, zoomModel());
      setScan({ ...r, finalZoom });
      if (phaseRef.current !== 'guiding') setPhase('guiding');
    },
    [setPhase, setScan],
  );

  // Geometry for drawing; recomputed on every motion tick while a guide is live.
  const geometry: GuideGeometry | null = useMemo(() => {
    if (!result || !live) return null;
    const { yaw, pitch } = angles();
    return guideGeometry(result, zoom, yaw, pitch, LENS_PARAMS);
    // tick drives recomputation; angles are read from refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, live, zoom, tick, angles]);

  const levelNow: Level | null = useMemo(
    () => (live ? level() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live, tick, level],
  );

  const status: GuideStatus = {
    phase,
    error: phase === 'idle' ? error?.kind : undefined,
    retryAt: error && error.retryAt > Date.now() ? error.retryAt : undefined,
    finalZoom: result?.finalZoom,
    hint: geometry && phase === 'guiding' ? moveHintText(moveHint(geometry, tolerance(geometry))) : undefined,
  };

  return {
    status,
    geometry,
    level: levelNow,
    suggestion: result?.suggestion ?? null,
    motionAvailable,
    scan,
    cancel,
    /** Call after a photo is taken. */
    reset,
    setResizing,
    setFinalZoom,
  };
}
