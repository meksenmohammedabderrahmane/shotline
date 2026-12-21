import { File } from 'expo-file-system';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { setAndroidMaxZoom } from './src/camera/zoom';

import {
  DEFAULT_PREFS,
  type Prefs,
  deleteApiKey,
  loadApiKey,
  loadPrefs,
  saveApiKey,
  savePrefs,
} from './src/storage/settings';
import { CameraScreen } from './src/ui/CameraScreen';
import { EditorScreen, type Photo } from './src/ui/EditorScreen';
import { KeyScreen } from './src/ui/KeyScreen';
import { SettingsScreen } from './src/ui/SettingsScreen';

type Overlay = null | 'settings' | { key: 'onboarding' | 'change' };

/** After the key screen: back to Settings if it was opened from there. */
function afterKey(o: Overlay): Overlay {
  return o !== null && o !== 'settings' && o.key === 'change' ? 'settings' : null;
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULT_PREFS);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);

  useEffect(() => {
    Promise.all([loadApiKey(), loadPrefs()]).then(([key, p]) => {
      setApiKey(key);
      setAndroidMaxZoom(p.androidMaxZoom);
      setPrefsState(p);
      if (!key && !p.onboarded) setOverlay({ key: 'onboarding' });
      setReady(true);
    });
  }, []);

  const setPrefs = useCallback((p: Prefs) => {
    setAndroidMaxZoom(p.androidMaxZoom);
    setPrefsState(p);
    savePrefs(p).catch(() => undefined);
  }, []);

  const keySaved = useCallback(
    async (key: string) => {
      await saveApiKey(key);
      setApiKey(key);
      setPrefs({ ...prefs, onboarded: true });
      setOverlay(afterKey);
    },
    [prefs, setPrefs],
  );

  const keyDismissed = useCallback(() => {
    setPrefs({ ...prefs, onboarded: true });
    setOverlay(afterKey);
  }, [prefs, setPrefs]);

  const removeKey = useCallback(() => {
    deleteApiKey().catch(() => undefined);
    setApiKey(null);
  }, []);

  const closeEditor = useCallback(() => {
    if (photo) {
      try {
        // The library has its own copies; drop the cached working file.
        new File(photo.uri).delete();
      } catch {
        // Already gone.
      }
    }
    setPhoto(null);
  }, [photo]);

  // Android back button: close the top screen instead of leaving the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (overlay !== null && overlay !== 'settings' && overlay.key === 'change') {
        keyDismissed();
        return true;
      }
      if (overlay === 'settings') {
        setOverlay(null);
        return true;
      }
      if (photo) {
        closeEditor();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [overlay, photo, keyDismissed, closeEditor]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: '#000' }} />;

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <CameraScreen
          paused={photo !== null || overlay !== null}
          onPhoto={setPhoto}
          apiKey={apiKey}
          aiFraming={prefs.aiFraming}
          onToggleFraming={() => setPrefs({ ...prefs, aiFraming: !prefs.aiFraming })}
          onOpenSettings={() => setOverlay('settings')}
        />
        {photo && (
          <EditorScreen
            photo={photo}
            apiKey={prefs.aiEdit ? apiKey : null}
            aiOffReason={apiKey ? 'disabled' : 'no_key'}
            onClose={closeEditor}
          />
        )}
        {overlay === 'settings' && (
          <SettingsScreen
            apiKey={apiKey}
            prefs={prefs}
            onPrefs={setPrefs}
            onChangeKey={() => setOverlay({ key: 'change' })}
            onRemoveKey={removeKey}
            onClose={() => setOverlay(null)}
          />
        )}
        {overlay !== null && overlay !== 'settings' && (
          <KeyScreen mode={overlay.key} onSaved={keySaved} onDismiss={keyDismissed} />
        )}
        <StatusBar style="light" />
      </View>
    </SafeAreaProvider>
  );
}
