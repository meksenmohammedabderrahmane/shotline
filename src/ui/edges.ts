/**
 * Screen edges. The layouts were tuned on iPhone with fixed spacing, which
 * already clears the Dynamic Island and the home indicator; those values stay
 * as they are on iOS. Android draws the app under the status bar and the
 * navigation bar (edge-to-edge), and their sizes vary by phone and by
 * navigation mode, so there the spacing is the real inset plus a small gap.
 */
import { useMemo } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function useEdges() {
  const insets = useSafeAreaInsets();
  return useMemo(() => {
    const android = Platform.OS === 'android';
    return {
      /** Distance from the top: iosValue on iOS, status bar + gap on Android. */
      top: (iosValue: number, gap: number) => (android ? insets.top + gap : iosValue),
      /** Distance from the bottom: iosValue on iOS, navigation bar + gap on Android. */
      bottom: (iosValue: number, gap: number) => (android ? insets.bottom + gap : iosValue),
      /** System bar sizes to keep clear on Android; zero on iOS. */
      bars: android ? { top: insets.top, bottom: insets.bottom } : { top: 0, bottom: 0 },
    };
  }, [insets.top, insets.bottom]);
}
