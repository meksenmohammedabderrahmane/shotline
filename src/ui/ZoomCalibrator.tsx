/**
 * Development tool: sets the raw CameraView `zoom` value (0..1) directly so the
 * zoom table in src/config.ts can be measured against the native Camera app.
 *
 * The track is squared (zoom = position^2) so the low end, where the 0.5x..3x
 * range lives, gets most of the track. The ± buttons step by 0.002.
 */
import { useMemo, useRef } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

const FINE_STEP = 0.002;

type Props = {
  value: number;
  onChange: (zoom: number) => void;
  /** Left edge of the track in window coordinates. */
  left: number;
  width: number;
  bottom: number;
};

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export function ZoomCalibrator({ value, onChange, left, width, bottom }: Props) {
  const trackLeft = left + 44;
  const trackWidth = Math.max(1, width - 88);
  const latest = useRef({ trackLeft, trackWidth, onChange });
  latest.current = { trackLeft, trackWidth, onChange };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const { trackLeft: l, trackWidth: w, onChange: set } = latest.current;
          const p = clamp01((e.nativeEvent.pageX - l) / w);
          set(round3(p * p));
        },
        onPanResponderMove: (_e, g) => {
          const { trackLeft: l, trackWidth: w, onChange: set } = latest.current;
          const p = clamp01((g.moveX - l) / w);
          set(round3(p * p));
        },
      }),
    [],
  );

  const position = Math.sqrt(clamp01(value));

  return (
    <View style={[styles.wrap, { left, width, bottom }]}>
      <Pressable style={styles.step} onPress={() => onChange(round3(clamp01(value - FINE_STEP)))}>
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <View style={styles.track} {...responder.panHandlers}>
        <View style={styles.rail} />
        <View style={[styles.thumb, { left: position * trackWidth - 11 }]} />
      </View>
      <Pressable style={styles.step} onPress={() => onChange(round3(clamp01(value + FINE_STEP)))}>
        <Text style={styles.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', height: 44, flexDirection: 'row', alignItems: 'center' },
  step: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(40,40,40,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { color: '#fff', fontSize: 22, fontWeight: '600' },
  track: { flex: 1, height: 44, justifyContent: 'center' },
  rail: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.5)' },
  thumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#ffd60a',
  },
});
