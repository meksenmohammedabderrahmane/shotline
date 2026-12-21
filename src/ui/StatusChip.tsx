/**
 * Small, non-blocking chip that says what the framing guide is doing:
 * the next step, which way to move, or why the last scan failed.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { AnalyzerErrorKind } from '../ai/types';
import type { GuideStatus } from '../camera/useGuide';

const ERROR_LABELS: Record<AnalyzerErrorKind, string> = {
  no_key: 'No API key',
  auth: 'API key rejected',
  rate_limit: 'Rate limited',
  network: 'Offline',
  timeout: 'AI too slow',
  server: 'AI unavailable',
  invalid_response: 'Bad AI reply',
  aborted: 'Stopped',
  unknown: 'AI error',
};

export function formatZoom(multiplier: number): string {
  return `${Math.round(multiplier * 10) / 10}x`;
}

export function statusLabel(status: GuideStatus, now: number): string {
  if (status.error && status.phase === 'idle') {
    const label = ERROR_LABELS[status.error];
    if (status.retryAt !== undefined && status.retryAt > now) {
      return `${label} · wait ${Math.ceil((status.retryAt - now) / 1000)}s`;
    }
    return `${label} · tap Scan to retry`;
  }
  if (status.error && status.phase === 'off') return ERROR_LABELS[status.error];
  switch (status.phase) {
    case 'off':
      return 'AI off';
    case 'idle':
      return 'Tap Scan to find a shot';
    case 'scanning':
      return 'Looking for a shot…';
    case 'guiding':
      return status.hint ?? 'Hold it there…';
    case 'zooming':
      return status.finalZoom ? `Centered. Zooming to ${formatZoom(status.finalZoom)}` : 'Centered. Zooming…';
    case 'framed':
      return 'Framed. Take the shot';
    default:
      return '';
  }
}

export function StatusChip({ status }: { status: GuideStatus }) {
  const [now, setNow] = useState(Date.now());
  const counting = status.retryAt !== undefined;

  useEffect(() => {
    if (!counting) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [counting, status.retryAt]);

  const warn = status.error !== undefined && (status.phase === 'idle' || status.phase === 'off');
  const good = status.phase === 'framed';
  return (
    <View
      style={[styles.chip, warn && styles.warn, good && styles.good]}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.text}>{statusLabel(status, now)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    backgroundColor: 'rgba(40,40,40,0.75)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  warn: { backgroundColor: 'rgba(160,70,20,0.85)' },
  good: { backgroundColor: 'rgba(40,140,70,0.85)' },
  text: { color: '#fff', fontSize: 14, fontWeight: '600' },
});
