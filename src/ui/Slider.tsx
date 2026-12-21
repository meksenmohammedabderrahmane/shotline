/**
 * Horizontal slider for edit values. Drag anywhere on the track to change the
 * value relative to where the drag started; double-tap resets to `resetValue`.
 * The fill starts at 0, so bipolar values (-1..1) fill from the center.
 */
import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  display: string;
  resetValue: number;
  onChange: (value: number) => void;
};

const DOUBLE_TAP_MS = 280;

export function Slider({ label, value, min, max, display, resetValue, onChange }: Props) {
  const [width, setWidth] = useState(1);
  const live = useRef({ value, min, max, width, resetValue, onChange });
  live.current = { value, min, max, width, resetValue, onChange };
  const start = useRef(0);
  const lastTap = useRef(0);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // Horizontal drags only, so the panel can still scroll vertically.
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = live.current.value;
      },
      onPanResponderMove: (_e, g) => {
        const l = live.current;
        const next = start.current + (g.dx / l.width) * (l.max - l.min);
        l.onChange(Math.min(l.max, Math.max(l.min, next)));
      },
      onPanResponderRelease: (_e, g) => {
        if (Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4) return;
        const now = Date.now();
        if (now - lastTap.current < DOUBLE_TAP_MS) {
          live.current.onChange(live.current.resetValue);
          lastTap.current = 0;
        } else {
          lastTap.current = now;
        }
      },
    }),
  ).current;

  const span = max - min || 1;
  const pos = (v: number) => ((v - min) / span) * width;
  const zeroX = pos(Math.min(max, Math.max(min, 0)));
  const x = pos(value);

  return (
    <View style={styles.row}>
      <View style={styles.labels}>
        <Text style={styles.label}>{label}</Text>
        <Text style={[styles.value, Math.abs(value) > 1e-3 && styles.valueChanged]}>{display}</Text>
      </View>
      <View
        style={styles.touch}
        onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
        {...pan.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: display }}
      >
        <View style={styles.track} />
        <View style={[styles.fill, { left: Math.min(zeroX, x), width: Math.abs(x - zeroX) }]} />
        <View style={[styles.zero, { left: zeroX - 1 }]} />
        <View style={[styles.thumb, { left: x - 9 }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 20, paddingVertical: 4 },
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 },
  label: { color: '#ddd', fontSize: 13, fontWeight: '600' },
  value: { color: '#888', fontSize: 13, fontVariant: ['tabular-nums'] },
  valueChanged: { color: '#ffd60a' },
  touch: { height: 30, justifyContent: 'center' },
  track: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)' },
  fill: { position: 'absolute', height: 3, borderRadius: 2, backgroundColor: '#ffd60a', top: 13.5 },
  zero: { position: 'absolute', width: 2, height: 9, top: 10.5, backgroundColor: 'rgba(255,255,255,0.4)' },
  thumb: {
    position: 'absolute',
    top: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#fff',
  },
});
