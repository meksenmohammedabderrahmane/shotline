import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import type { Analyzer } from '../ai/analyzer';
import { GeminiAnalyzer } from '../ai/gemini';
import { Aspect, nextAspect } from '../camera/aspect';
import { takePhoto } from '../camera/capture';
import { boxHalf, zoomForHalf } from '../camera/guide';
import { computePreviewRect } from '../camera/previewLayout';
import { useEdges } from './edges';
import { useAnimatedZoom, zoomPlatform } from '../camera/useAnimatedZoom';
import { useGuide } from '../camera/useGuide';
import { useStartupZoomFix } from '../camera/useStartupZoomFix';
import { maxMultiplier, minMultiplier, modelFor } from '../camera/zoom';
import { DEFAULT_ASPECT, ZOOM } from '../config';
import type { Photo } from './EditorScreen';
import { GuideOverlay } from './GuideOverlay';
import { StatusChip, formatZoom } from './StatusChip';
import { ZoomCalibrator } from './ZoomCalibrator';


type Props = {
  /** The editor is open on top: stop the camera and the guide. */
  paused: boolean;
  onPhoto: (photo: Photo) => void;
  /** User's Gemini key; null = plain camera. */
  apiKey: string | null;
  /** AI framing guide on (Settings / AI pill). */
  aiFraming: boolean;
  onToggleFraming: () => void;
  /** Open Settings (also used when AI is tapped without a key). */
  onOpenSettings: () => void;
};

export function CameraScreen({ paused, onPhoto, apiKey, aiFraming, onToggleFraming, onOpenSettings }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const { multiplier, zoom, animateTo } = useAnimatedZoom();
  const [aspect, setAspect] = useState<Aspect>(DEFAULT_ASPECT);
  const { width, height } = useWindowDimensions();
  const edges = useEdges();
  // Android: lay the preview out between the system bars (zero on iOS).
  const inner = computePreviewRect(width, height - edges.bars.top - edges.bars.bottom, aspect);
  const preview = { ...inner, top: inner.top + edges.bars.top };
  /** Dev only: raw CameraView zoom set by the calibrator, or null when off. */
  const [calZoom, setCalZoom] = useState<number | null>(null);
  const cameraZoom = calZoom ?? zoom;
  const startupFix = useStartupZoomFix();

  const cameraRef = useRef<CameraView>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const analysisOn = aiFraming && apiKey !== null;
  // No key: plain camera.
  const analyzer = useMemo<Analyzer | null>(() => (apiKey ? new GeminiAnalyzer(apiKey) : null), [apiKey]);

  const guide = useGuide({
    cameraRef,
    cameraReady,
    enabled: analysisOn && calZoom === null && !paused,
    analyzer,
    aspect,
    zoom: multiplier,
    animateZoomTo: animateTo,
  });
  const { phase } = guide.status;

  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(id);
  }, [toast]);

  // CameraView's `active` prop is iOS-only. On Android, release the camera
  // while the editor or a settings screen covers it (battery, heat, memory).
  const pausedRef = useRef(paused);
  useEffect(() => {
    if (Platform.OS !== 'android' || pausedRef.current === paused) return;
    pausedRef.current = paused;
    const camera = cameraRef.current;
    if (!camera) return;
    (paused ? camera.pausePreview() : camera.resumePreview()).catch(() => undefined);
  }, [paused]);

  const fixOnReady = startupFix.onCameraReady;
  const onCameraReady = useCallback(() => {
    fixOnReady();
    setCameraReady(true);
    // Started behind a screen (e.g. the first-run key screen): stop right away.
    if (Platform.OS === 'android' && pausedRef.current) cameraRef.current?.pausePreview().catch(() => undefined);
  }, [fixOnReady]);

  const { setResizing, setFinalZoom } = guide;
  const onResizeEnd = useCallback(
    (half: number) => {
      if (half > 0) setFinalZoom(zoomForHalf(half, multiplier));
      setResizing(false);
    },
    [multiplier, setFinalZoom, setResizing],
  );
  const onResizeStart = useCallback(() => setResizing(true), [setResizing]);

  const resetGuide = guide.reset;
  const onShutter = useCallback(async () => {
    const camera = cameraRef.current;
    if (!camera || saving) return;
    setSaving(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    try {
      const photo = await takePhoto(camera, aspect);
      resetGuide();
      if (photo.permissionDenied) setToast('Allow Photos access in Settings to save');
      onPhoto({ uri: photo.uri, width: photo.width, height: photo.height });
    } catch {
      setToast('Could not take the photo');
    } finally {
      setSaving(false);
    }
  }, [aspect, onPhoto, resetGuide, saving]);

  if (!permission) {
    return <View style={styles.fill} />;
  }

  if (!permission.granted) {
    return (
      <View style={[styles.fill, styles.center]}>
        <Text style={styles.message}>Shotline needs the camera to show framing guides.</Text>
        <Pressable style={styles.button} onPress={requestPermission}>
          <Text style={styles.buttonText}>Allow camera</Text>
        </Pressable>
      </View>
    );
  }

  const zoomModel = modelFor(zoomPlatform);
  const minZoom = minMultiplier(zoomModel);
  const maxZoom = Math.min(maxMultiplier(zoomModel), ZOOM.maxSuggestedMultiplier);
  const guideActive = phase === 'guiding' || phase === 'zooming' || phase === 'framed';
  const finalZoom = guideActive ? guide.status.finalZoom : undefined;
  // Extra zoom chip for the suggested zoom when it is not one of the presets.
  const suggestChip =
    finalZoom !== undefined && !ZOOM.presets.some((p) => Math.abs(p - finalZoom) < 0.05) ? finalZoom : null;
  const scanButton =
    phase === 'scanning'
      ? { label: 'Cancel', onPress: guide.cancel }
      : guideActive
        ? { label: 'Rescan', onPress: guide.scan }
        : {
            label: 'Scan',
            onPress: guide.motionAvailable
              ? guide.scan
              : () => setToast('The framing guide needs a gyroscope, and this phone has none'),
          };

  return (
    <View style={styles.fill}>
      {/* Preview at the chosen aspect; the feed is aspect-filled, i.e. center-cropped like the photo. */}
      <View style={[styles.preview, preview]}>
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          zoom={startupFix.apply(cameraZoom)}
          animateShutter={false}
          active={!paused}
          onCameraReady={onCameraReady}
        />
        <GuideOverlay
          width={preview.width}
          height={preview.height}
          phase={phase}
          geometry={guide.geometry}
          level={guide.level}
          subjectLabel={guide.suggestion?.subject ?? null}
          halfRange={[boxHalf(multiplier, maxZoom), boxHalf(multiplier, minZoom)]}
          onResizeStart={onResizeStart}
          onResizeEnd={onResizeEnd}
        />
      </View>

      {/* Top row, overlaid on the preview like the native app. */}
      <View style={[styles.topRow, { top: preview.top + 12 }]}>
        <Pressable
          style={styles.pill}
          onPress={() => setAspect(nextAspect)}
          accessibilityRole="button"
          accessibilityLabel={`Aspect ratio ${aspect}, tap to change`}
        >
          <Text style={styles.pillText}>{aspect}</Text>
        </Pressable>
        <View style={styles.topRight}>
          {__DEV__ && (
            <Pressable
              style={[styles.pill, calZoom !== null && styles.pillActive]}
              onPress={() => setCalZoom((v) => (v === null ? zoom : null))}
            >
              <Text style={styles.pillText}>CAL</Text>
            </Pressable>
          )}
          <Pressable
            style={[styles.pill, analysisOn && styles.pillActive]}
            onPress={apiKey ? onToggleFraming : onOpenSettings}
            accessibilityRole="switch"
            accessibilityState={{ checked: analysisOn }}
            accessibilityLabel="AI framing guide"
          >
            <Text style={styles.pillText}>AI</Text>
          </Pressable>
          <Pressable style={styles.pill} onPress={onOpenSettings} accessibilityRole="button" accessibilityLabel="Settings">
            <Text style={styles.pillText}>⚙︎</Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.statusRow, { top: preview.top + 60 }]} pointerEvents="none">
        <StatusChip status={aiFraming && !apiKey ? { phase: 'off', error: 'no_key' } : guide.status} />
      </View>

      {/* Bottom area: tip, zoom suggestion, zoom presets, shutter. */}
      <View style={[styles.bottom, { bottom: edges.bottom(34, 16) }]}>
        {phase === 'framed' && guide.suggestion && (
          <Text style={styles.tipText} numberOfLines={2}>
            {guide.suggestion.tip}
          </Text>
        )}

        <View style={styles.chips}>
          {ZOOM.presets.map((value) => {
            const active = calZoom === null && Math.abs(multiplier - value) < 0.05;
            return (
              <Pressable
                key={value}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setCalZoom(null);
                  animateTo(value);
                }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {active ? `${value}x` : value}
                </Text>
              </Pressable>
            );
          })}
          {suggestChip !== null && (
            <Pressable
              style={[styles.chip, styles.chipSuggest, Math.abs(multiplier - suggestChip) < 0.05 && styles.chipActive]}
              onPress={() => {
                setCalZoom(null);
                animateTo(suggestChip);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Zoom to suggested ${formatZoom(suggestChip)}`}
            >
              <Text style={[styles.chipText, styles.chipTextActive]}>{formatZoom(suggestChip)}</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.shutterRow}>
          <View style={styles.sideSlot}>
            {__DEV__ && (
              <Text style={styles.debugText}>
                {calZoom === null ? `${multiplier.toFixed(2)}x` : 'CAL'}
                {'\n'}z={cameraZoom.toFixed(3)}
              </Text>
            )}
          </View>
          <Pressable
            style={[styles.shutter, phase === 'framed' && styles.shutterReady, saving && styles.shutterBusy]}
            onPress={onShutter}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel="Take photo"
          >
            <View style={styles.shutterInner} />
          </Pressable>
          <View style={styles.sideSlot}>
            {phase !== 'off' && (
              <Pressable
                style={[styles.scan, phase === 'scanning' && styles.scanBusy]}
                onPress={scanButton.onPress}
                accessibilityRole="button"
              >
                <Text
                  style={[styles.scanText, phase === 'scanning' && styles.scanTextBusy]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {scanButton.label}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>

      {calZoom !== null && (
        <ZoomCalibrator value={calZoom} onChange={setCalZoom} left={16} width={width - 32} bottom={250} />
      )}

      {toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 32 },
  message: { color: '#fff', fontSize: 16, textAlign: 'center', marginBottom: 20 },
  button: { backgroundColor: '#fff', borderRadius: 24, paddingHorizontal: 24, paddingVertical: 12 },
  buttonText: { color: '#000', fontSize: 16, fontWeight: '600' },
  preview: { position: 'absolute', overflow: 'hidden', backgroundColor: '#111' },
  topRow: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  topRight: { flexDirection: 'row', gap: 8 },
  statusRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: {
    backgroundColor: 'rgba(40,40,40,0.75)',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  pillActive: { backgroundColor: 'rgba(255,214,10,0.45)' },
  pillText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  bottom: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 14 },
  tipText: {
    color: '#34c759',
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginHorizontal: 24,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 6,
  },
  chips: { flexDirection: 'row', gap: 10, backgroundColor: 'rgba(30,30,30,0.6)', borderRadius: 22, padding: 4 },
  chip: { minWidth: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  chipActive: { backgroundColor: 'rgba(60,60,60,0.9)' },
  chipSuggest: { paddingHorizontal: 8, borderWidth: 1, borderColor: 'rgba(255,214,10,0.7)' },
  chipText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: '#ffd60a' },
  shutterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', paddingHorizontal: 20 },
  sideSlot: { width: 88, alignItems: 'center' },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterReady: { borderColor: '#34c759' },
  shutterBusy: { opacity: 0.5 },
  shutterInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#fff' },
  // Fixed size so Scan, Cancel and Rescan look the same and never wrap.
  scan: { width: 84, height: 40, borderRadius: 20, backgroundColor: '#ffd60a', alignItems: 'center', justifyContent: 'center' },
  scanBusy: { backgroundColor: 'rgba(60,60,60,0.9)' },
  scanText: { color: '#000', fontSize: 15, fontWeight: '700' },
  scanTextBusy: { color: '#fff' },
  debugText: { color: 'rgba(255,255,255,0.7)', fontSize: 11, textAlign: 'center', fontVariant: ['tabular-nums'] },
  toast: {
    position: 'absolute',
    top: '45%',
    alignSelf: 'center',
    backgroundColor: 'rgba(30,30,30,0.9)',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  toastText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
