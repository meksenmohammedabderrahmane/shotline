/**
 * Draws the framing guide over the preview:
 *  - rule-of-thirds grid (always);
 *  - while scanning, a line sweeping over the frame;
 *  - while guiding, the crop box (the final photo) with the subject name under
 *    it, a "+" at the frame center and a dashed line from the center to the box,
 *    plus a corner handle to resize the box (which changes the final zoom);
 *  - once framed, a level line.
 * Positions are normalized preview coordinates scaled to the preview size.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, Text, View } from 'react-native';

import type { GuideGeometry } from '../camera/guide';
import type { Level } from '../camera/level';
import type { GuidePhase } from '../camera/useGuide';
import { GUIDE } from '../config';

const YELLOW = '#ffd60a';
const GREEN = '#34c759';
const CROSS = 18;
const HANDLE_HIT = 44;
const DASH = 7;
const DASH_GAP = 5;

type Props = {
  width: number;
  height: number;
  phase: GuidePhase;
  geometry: GuideGeometry | null;
  level: Level | null;
  subjectLabel: string | null;
  /** Allowed box half sizes while resizing (from the zoom range). */
  halfRange: [number, number];
  onResizeStart: () => void;
  onResizeEnd: (half: number) => void;
};

export function GuideOverlay(props: Props) {
  const { width, height, phase, geometry, level } = props;
  const showBox = geometry && (phase === 'guiding' || phase === 'zooming');
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={[styles.gridV, { left: width / 3 }]} />
        <View style={[styles.gridV, { left: (2 * width) / 3 }]} />
        <View style={[styles.gridH, { top: height / 3 }]} />
        <View style={[styles.gridH, { top: (2 * height) / 3 }]} />
      </View>

      {phase === 'scanning' && <ScanSweep height={height} />}
      {showBox && <CropBox {...props} geometry={geometry} />}
      {phase === 'framed' && level && <LevelLine width={width} height={height} level={level} />}
    </View>
  );
}

function ScanSweep({ height }: { height: number }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [t]);
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [height * 0.2, height * 0.8] });
  return <Animated.View pointerEvents="none" style={[styles.sweep, { transform: [{ translateY }] }]} />;
}

function CropBox({
  width,
  height,
  phase,
  geometry: g,
  subjectLabel,
  halfRange,
  onResizeStart,
  onResizeEnd,
}: Props & { geometry: GuideGeometry }) {
  const [dragHalf, setDragHalf] = useState<number | null>(null);
  const half = dragHalf ?? g.half;
  const cx = g.center.x * width;
  const cy = g.center.y * height;
  const bw = 2 * half * width;
  const bh = 2 * half * height;
  const color = phase === 'zooming' ? GREEN : YELLOW;

  // The pan handler is created once; it reads fresh values through this ref.
  const live = useRef({ cx, cy, bw, bh, width, height, halfRange, onResizeStart, onResizeEnd });
  live.current = { cx, cy, bw, bh, width, height, halfRange, onResizeStart, onResizeEnd };
  const startCorner = useRef({ x: 0, y: 0 });
  const dragValue = useRef<number | null>(null);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const l = live.current;
        startCorner.current = { x: l.cx + l.bw / 2, y: l.cy + l.bh / 2 };
        l.onResizeStart();
      },
      onPanResponderMove: (_e, s) => {
        const l = live.current;
        const x = startCorner.current.x + s.dx;
        const y = startCorner.current.y + s.dy;
        const h = Math.max(Math.abs(x - l.cx) / l.width, Math.abs(y - l.cy) / l.height);
        const clamped = Math.min(l.halfRange[1], Math.max(l.halfRange[0], h));
        dragValue.current = clamped;
        setDragHalf(clamped);
      },
      onPanResponderRelease: () => finish(),
      onPanResponderTerminate: () => finish(),
    }),
  ).current;

  function finish() {
    const h = dragValue.current;
    dragValue.current = null;
    setDragHalf(null);
    // Without a move there is nothing to lock; onResizeEnd also ends the hold-off.
    live.current.onResizeEnd(h ?? -1);
  }

  // Dashed line from the frame center to the box edge, along the line between centers.
  const sx = width / 2;
  const sy = height / 2;
  const vx = cx - sx;
  const vy = cy - sy;
  const toEdge = Math.min(vx !== 0 ? bw / 2 / Math.abs(vx) : Infinity, vy !== 0 ? bh / 2 / Math.abs(vy) : Infinity);
  const centerInBox = toEdge >= 1;
  const dist = Math.hypot(vx, vy);
  const lineLen = centerInBox ? 0 : dist * (1 - toEdge) - CROSS / 2;
  const angle = Math.atan2(vy, vx);
  const lineStart = CROSS / 2;
  const midX = sx + Math.cos(angle) * (lineStart + lineLen / 2);
  const midY = sy + Math.sin(angle) * (lineStart + lineLen / 2);
  const dashes = Math.max(0, Math.floor((lineLen + DASH_GAP) / (DASH + DASH_GAP)));

  return (
    <>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[styles.box, { left: cx - bw / 2, top: cy - bh / 2, width: bw, height: bh, borderColor: color }]} />
        {subjectLabel && phase === 'guiding' && (
          <Text numberOfLines={1} style={[styles.label, { left: cx - 120, top: cy + bh / 2 + 6 }]}>
            {subjectLabel}
          </Text>
        )}
        {dragHalf !== null && (
          <Text style={[styles.label, { left: cx - 120, top: cy - bh / 2 - 26 }]}>Release to lock this size</Text>
        )}
        {lineLen > 4 && (
          <View
            style={{
              position: 'absolute',
              left: midX - lineLen / 2,
              top: midY - 1,
              width: lineLen,
              height: 2,
              transform: [{ rotate: `${angle}rad` }],
            }}
          >
            {Array.from({ length: dashes }, (_, i) => (
              <View key={i} style={[styles.dash, { left: i * (DASH + DASH_GAP), backgroundColor: color }]} />
            ))}
          </View>
        )}
        {phase === 'guiding' && (
          <>
            <View style={[styles.crossH, { left: sx - CROSS / 2, top: sy - 1 }]} />
            <View style={[styles.crossV, { left: sx - 1, top: sy - CROSS / 2 }]} />
          </>
        )}
      </View>
      {phase === 'guiding' && (
        <View
          {...pan.panHandlers}
          hitSlop={8}
          accessibilityLabel="Resize the frame"
          style={[styles.handleHit, { left: cx + bw / 2 - HANDLE_HIT / 2, top: cy + bh / 2 - HANDLE_HIT / 2 }]}
        >
          <View style={[styles.handle, { borderColor: color }]} />
        </View>
      )}
    </>
  );
}

function LevelLine({ width, height, level }: { width: number; height: number; level: Level }) {
  const deg = (level.roll * 180) / Math.PI;
  if (!level.usable || Math.abs(deg) > GUIDE.levelMaxDeg) return null;
  const isLevel = Math.abs(deg) <= GUIDE.levelToleranceDeg;
  const color = isLevel ? GREEN : '#fff';
  const len = width * 0.4;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* A level horizon looks tilted by -roll on a screen tilted by roll. */}
      <View
        style={[
          styles.level,
          { left: width / 2 - len / 2, top: height / 2 - 1, width: len, backgroundColor: color },
          { transform: [{ rotate: `${-level.roll}rad` }] },
        ]}
      />
      {!isLevel && <View style={[styles.levelRef, { left: width / 2 - 24, top: height / 2 - 1 }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  gridV: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.3)' },
  gridH: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.3)' },
  sweep: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 2,
    backgroundColor: YELLOW,
    shadowColor: YELLOW,
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  box: { position: 'absolute', borderWidth: 2, borderRadius: 4 },
  label: {
    position: 'absolute',
    width: 240,
    textAlign: 'center',
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowRadius: 5,
  },
  dash: { position: 'absolute', top: 0, width: DASH, height: 2, borderRadius: 1 },
  crossH: { position: 'absolute', width: CROSS, height: 2, backgroundColor: '#fff' },
  crossV: { position: 'absolute', width: 2, height: CROSS, backgroundColor: '#fff' },
  handleHit: { position: 'absolute', width: HANDLE_HIT, height: HANDLE_HIT, alignItems: 'center', justifyContent: 'center' },
  handle: {
    width: 18,
    height: 18,
    borderRightWidth: 4,
    borderBottomWidth: 4,
    borderBottomRightRadius: 4,
    // Bottom-right corner of the bracket on the box corner (the hit area's center).
    transform: [{ translateX: -7 }, { translateY: -7 }],
  },
  level: { position: 'absolute', height: 2, borderRadius: 1 },
  levelRef: { position: 'absolute', width: 48, height: 2, backgroundColor: 'rgba(255,255,255,0.45)' },
});
