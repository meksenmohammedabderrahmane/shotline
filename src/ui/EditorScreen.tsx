/**
 * Editor: opens after the shutter with the photo just taken.
 *
 * The AI suggests an edit (slider values) right away; every slider can be
 * adjusted. Press and hold the photo to see the original. The preview runs the
 * same GPU shader as the export, on a screen-sized copy of the photo.
 */
import { Canvas, ImageShader, Rect, Shader, type SkImage } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, PixelRatio, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { type AnalyzerErrorKind, toAnalyzerError } from '../ai/types';
import { photoFrame, suggestEdit } from '../edit/aiEdit';
import { type ExportPreset, fitSize } from '../edit/exportPlan';
import {
  EDIT_KEYS,
  EDIT_SPECS,
  type EditGroup,
  type EditParams,
  NEUTRAL,
  clampParam,
  formatParam,
} from '../edit/params';
import { editEffect, exportEdited, loadImage, resizeImage } from '../edit/render';
import { editUniforms } from '../edit/shader';
import { useEdges } from './edges';
import { Slider } from './Slider';

export type Photo = { uri: string; width: number; height: number };

type Props = {
  photo: Photo;
  /** Key for the AI auto-edit; null when there is no key or auto-edit is off. */
  apiKey: string | null;
  /** Why apiKey is null, for the hint line. */
  aiOffReason: 'no_key' | 'disabled';
  onClose: () => void;
};

type AiState =
  | { status: 'off' }
  | { status: 'working' }
  | { status: 'done'; summary: string; params: EditParams }
  | { status: 'error'; kind: AnalyzerErrorKind };

const GROUPS: { key: EditGroup; label: string }[] = [
  { key: 'light', label: 'Light' },
  { key: 'color', label: 'Color' },
  { key: 'detail', label: 'Detail' },
];

const EXPORTS: { key: ExportPreset; label: string; hint: string }[] = [
  { key: 'full', label: 'Save', hint: 'Full size' },
  { key: 'feed', label: '4:5 Post', hint: '1080×1350' },
  { key: 'story', label: '9:16 Story', hint: '1080×1920' },
];

const AI_ERRORS: Partial<Record<AnalyzerErrorKind, string>> = {
  no_key: 'No API key',
  auth: 'API key rejected',
  rate_limit: 'AI busy, try Auto again soon',
  network: 'Offline',
  timeout: 'AI too slow',
};

/** iOS spacing; Android uses the real system bar insets (see edges.ts). */
const IOS_TOP = 54;
const PANEL_BODY = 300;
const IOS_PANEL_PAD = 30;
const AI_TIMEOUT_MS = 20000;

export function EditorScreen({ photo, apiKey, aiOffReason, onClose }: Props) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const edges = useEdges();
  const top = edges.top(IOS_TOP, 8);
  const panelPad = edges.bottom(IOS_PANEL_PAD, 12);
  const panelHeight = PANEL_BODY + panelPad;
  const [image, setImage] = useState<SkImage | null>(null);
  const [preview, setPreview] = useState<SkImage | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [params, setParams] = useState<EditParams>(NEUTRAL);
  const [ai, setAi] = useState<AiState>(apiKey ? { status: 'working' } : { status: 'off' });
  const [group, setGroup] = useState<EditGroup>('light');
  const [comparing, setComparing] = useState(false);
  const [exporting, setExporting] = useState<ExportPreset | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const aiAbort = useRef<AbortController | null>(null);
  const touched = useRef(false);

  // Box the preview fits into.
  const box = fitSize(photo.width, photo.height, screenW - 16, screenH - top - 48 - panelHeight);

  // Load the photo and make a screen-resolution copy for the live preview.
  useEffect(() => {
    let cancelled = false;
    let full: SkImage | null = null;
    let small: SkImage | null = null;
    loadImage(photo.uri)
      .then((img) => {
        full = img;
        const px = fitSize(img.width(), img.height(), box.width * PixelRatio.get(), box.height * PixelRatio.get());
        small = resizeImage(img, { originX: 0, originY: 0, width: img.width(), height: img.height() }, px.width, px.height);
        if (cancelled) return;
        setImage(img);
        setPreview(small);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
      small?.dispose();
      full?.dispose();
    };
    // The photo is fixed for the life of this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo.uri]);

  const runAi = async () => {
    if (!apiKey) return;
    aiAbort.current?.abort();
    const controller = new AbortController();
    aiAbort.current = controller;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, AI_TIMEOUT_MS);
    setAi({ status: 'working' });
    try {
      const frame = await photoFrame(photo.uri, photo.width, photo.height);
      const edit = await suggestEdit(apiKey, frame, controller.signal);
      if (controller.signal.aborted || aiAbort.current !== controller) return;
      setAi({ status: 'done', summary: edit.summary, params: edit.params });
      // Do not overwrite sliders the user already moved; Auto applies it on request.
      if (!touched.current) setParams(edit.params);
      Haptics.selectionAsync().catch(() => undefined);
    } catch (e) {
      // Replaced by a newer request, or the screen closed: nothing to report.
      if (aiAbort.current !== controller || (controller.signal.aborted && !timedOut)) return;
      setAi({ status: 'error', kind: timedOut ? 'timeout' : toAnalyzerError(e).kind });
    } finally {
      clearTimeout(timeout);
    }
  };

  useEffect(() => {
    void runAi();
    return () => aiAbort.current?.abort();
    // Once per photo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo.uri]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(id);
  }, [toast]);

  const setParam = (key: (typeof EDIT_KEYS)[number], value: number) => {
    touched.current = true;
    setParams((p) => ({ ...p, [key]: clampParam(key, value) }));
  };

  const applyAuto = () => {
    if (ai.status === 'done') {
      touched.current = false;
      setParams(ai.params);
    } else if (ai.status !== 'working') {
      touched.current = false;
      void runAi();
    }
  };

  const onExport = async (preset: ExportPreset) => {
    if (!image || exporting) return;
    setExporting(preset);
    // Let the "Saving…" state render before the GPU work blocks the JS thread.
    await new Promise((r) => setTimeout(r, 30));
    const result = await exportEdited(image, params, preset);
    setExporting(null);
    if (result.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      setToast('Saved to Photos');
    } else {
      setToast(result.reason === 'permission' ? 'Allow Photos access in Settings to save' : 'Could not save the photo');
    }
  };

  const effect = useMemo(() => editEffect(), []);
  const uniforms = useMemo(
    () =>
      editUniforms(comparing ? NEUTRAL : params, {
        width: box.width,
        height: box.height,
        texel: preview ? box.width / preview.width() : 1,
      }),
    [comparing, params, box.width, box.height, preview],
  );

  const aiLine =
    ai.status === 'working'
      ? 'AI is editing…'
      : ai.status === 'done'
        ? ai.summary || 'AI edit applied'
        : ai.status === 'error'
          ? (AI_ERRORS[ai.kind] ?? 'AI edit failed')
          : aiOffReason === 'disabled'
            ? 'AI auto-edit is off in Settings'
            : 'Add a Gemini key in Settings for AI edits';

  return (
    <View style={styles.screen}>
      <View style={[styles.topBar, { marginTop: top }]}>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
          <Text style={styles.topButton}>Close</Text>
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>
          {comparing ? 'Original' : 'Edit'}
        </Text>
        <Pressable
          onPress={() => {
            touched.current = true;
            setParams(NEUTRAL);
          }}
          hitSlop={10}
          accessibilityRole="button"
        >
          <Text style={styles.topButton}>Reset</Text>
        </Pressable>
      </View>

      <Pressable
        style={[styles.previewBox, { height: screenH - top - 48 - panelHeight }]}
        onPressIn={() => setComparing(true)}
        onPressOut={() => setComparing(false)}
        accessibilityLabel="Press and hold to see the original"
      >
        {preview ? (
          <Canvas style={{ width: box.width, height: box.height }}>
            <Rect x={0} y={0} width={box.width} height={box.height}>
              <Shader source={effect} uniforms={uniforms}>
                <ImageShader image={preview} fit="fill" rect={{ x: 0, y: 0, width: box.width, height: box.height }} />
              </Shader>
            </Rect>
          </Canvas>
        ) : loadError ? (
          <Text style={styles.muted}>Could not open the photo</Text>
        ) : (
          <ActivityIndicator color="#fff" />
        )}
      </Pressable>

      <View style={[styles.panel, { height: panelHeight, paddingBottom: panelPad }]}>
        <View style={styles.aiRow}>
          {ai.status === 'working' && <ActivityIndicator size="small" color="#ffd60a" />}
          <Text style={[styles.aiText, ai.status === 'done' && styles.aiDone]} numberOfLines={1}>
            {aiLine}
          </Text>
          {apiKey && (
            <Pressable style={styles.autoButton} onPress={applyAuto} disabled={ai.status === 'working'}>
              <Text style={styles.autoText}>Auto</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.tabs}>
          {GROUPS.map((g) => (
            <Pressable key={g.key} onPress={() => setGroup(g.key)} style={[styles.tab, group === g.key && styles.tabActive]}>
              <Text style={[styles.tabText, group === g.key && styles.tabTextActive]}>{g.label}</Text>
            </Pressable>
          ))}
        </View>

        <ScrollView style={styles.sliders} contentContainerStyle={{ paddingBottom: 6 }}>
          {EDIT_KEYS.filter((k) => EDIT_SPECS[k].group === group).map((k) => (
            <Slider
              key={k}
              label={EDIT_SPECS[k].label}
              value={params[k]}
              min={EDIT_SPECS[k].min}
              max={EDIT_SPECS[k].max}
              display={formatParam(k, params[k])}
              resetValue={ai.status === 'done' ? ai.params[k] : 0}
              onChange={(v) => setParam(k, v)}
            />
          ))}
        </ScrollView>

        <View style={styles.exports}>
          {EXPORTS.map((e) => (
            <Pressable
              key={e.key}
              style={[styles.exportButton, e.key === 'full' && styles.exportPrimary]}
              onPress={() => onExport(e.key)}
              disabled={!image || exporting !== null}
              accessibilityRole="button"
              accessibilityHint={e.hint}
            >
              {exporting === e.key ? (
                <ActivityIndicator color={e.key === 'full' ? '#000' : '#fff'} />
              ) : (
                <>
                  <Text style={[styles.exportText, e.key === 'full' && styles.exportTextPrimary]}>{e.label}</Text>
                  <Text style={[styles.exportHint, e.key === 'full' && styles.exportHintPrimary]}>{e.hint}</Text>
                </>
              )}
            </Pressable>
          ))}
        </View>
      </View>

      {toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </View>
  );
}


const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' },
  topBar: {
    height: 40,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topButton: { color: '#fff', fontSize: 16, fontWeight: '600' },
  topTitle: { color: '#aaa', fontSize: 15, fontWeight: '600' },
  previewBox: { alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  muted: { color: '#888', fontSize: 15 },
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#0d0d0d' },
  aiRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: 12, height: 44 },
  aiText: { flex: 1, color: '#aaa', fontSize: 14, fontWeight: '600' },
  aiDone: { color: '#34c759' },
  autoButton: { backgroundColor: 'rgba(255,214,10,0.18)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 5 },
  autoText: { color: '#ffd60a', fontSize: 14, fontWeight: '700' },
  tabs: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 6 },
  tab: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: 14 },
  tabActive: { backgroundColor: 'rgba(255,255,255,0.12)' },
  tabText: { color: '#888', fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: '#fff' },
  sliders: { flex: 1 },
  exports: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  exportButton: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportPrimary: { backgroundColor: '#ffd60a' },
  exportText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  exportTextPrimary: { color: '#000' },
  exportHint: { color: '#999', fontSize: 11 },
  exportHintPrimary: { color: 'rgba(0,0,0,0.6)' },
  toast: {
    position: 'absolute',
    top: '40%',
    alignSelf: 'center',
    backgroundColor: 'rgba(30,30,30,0.92)',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  toastText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
