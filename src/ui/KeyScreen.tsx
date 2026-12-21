/**
 * Key screen: shown on first launch and from Settings. Explains how to get a
 * free Gemini API key, checks the pasted key with Google, and stores it on the
 * device only. Includes the privacy note.
 */
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { checkApiKey } from '../ai/gemini';
import { toAnalyzerError } from '../ai/types';
import { normalizeKey } from '../storage/settings';
import { useEdges } from './edges';
import { LINKS, PRIVACY_NOTE } from './links';

type Props = {
  /** First launch offers "Skip"; from Settings it offers "Cancel". */
  mode: 'onboarding' | 'change';
  onSaved: (key: string) => Promise<void>;
  onDismiss: () => void;
};

function errorMessage(kind: string): string {
  switch (kind) {
    case 'auth':
      return 'Google rejected this key. Copy it again from AI Studio.';
    case 'network':
      return 'No connection. Check your internet and try again.';
    case 'timeout':
    case 'aborted':
      return 'Google did not answer in time. Try again.';
    default:
      return 'Could not check this key. Try again in a moment.';
  }
}

export function KeyScreen({ mode, onSaved, onDismiss }: Props) {
  const edges = useEdges();
  const [input, setInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const save = async () => {
    const key = normalizeKey(input);
    if (!key || checking) return;
    setChecking(true);
    setError(null);
    const controller = new AbortController();
    abort.current = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      await checkApiKey(key, controller.signal);
      await onSaved(key);
    } catch (e) {
      const err = toAnalyzerError(e);
      if (err.kind === 'rate_limit') {
        // The key is real; Google is only asking to slow down.
        await onSaved(key);
      } else {
        setError(errorMessage(err.kind));
      }
    } finally {
      clearTimeout(timeout);
      setChecking(false);
    }
  };

  const dismiss = () => {
    abort.current?.abort();
    onDismiss();
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior="padding">
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: edges.top(80, 32), paddingBottom: edges.bottom(48, 24) }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Bring your own free AI key</Text>
        <Text style={styles.body}>
          Shotline uses Google Gemini to find your shot and edit your photos. You use your own free API key. It is
          stored only on this phone.
        </Text>

        <View style={styles.steps}>
          <Text style={styles.step}>1. Open Google AI Studio and sign in with a Google account.</Text>
          <Text style={styles.step}>2. Tap "Create API key" and copy the key.</Text>
          <Text style={styles.step}>3. Paste it below.</Text>
        </View>

        <Pressable style={styles.linkButton} onPress={() => Linking.openURL(LINKS.aiStudioKeys)} accessibilityRole="link">
          <Text style={styles.linkButtonText}>Open Google AI Studio</Text>
        </Pressable>

        <TextInput
          style={styles.input}
          value={input}
          onChangeText={(t) => {
            setInput(t);
            setError(null);
          }}
          placeholder="Paste your API key"
          placeholderTextColor="#666"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          secureTextEntry
          textContentType="none"
          autoComplete="off"
          returnKeyType="done"
          onSubmitEditing={save}
          editable={!checking}
          accessibilityLabel="Gemini API key"
        />
        {error && <Text style={styles.error}>{error}</Text>}

        <Pressable
          style={[styles.primary, (!normalizeKey(input) || checking) && styles.primaryDisabled]}
          onPress={save}
          disabled={!normalizeKey(input) || checking}
          accessibilityRole="button"
        >
          {checking ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryText}>Save key</Text>}
        </Pressable>

        <Pressable style={styles.secondary} onPress={dismiss} accessibilityRole="button">
          <Text style={styles.secondaryText}>{mode === 'onboarding' ? 'Skip, use as a plain camera' : 'Cancel'}</Text>
        </Pressable>

        <View style={styles.privacy}>
          <Text style={styles.privacyTitle}>Privacy</Text>
          <Text style={styles.privacyText}>
            {PRIVACY_NOTE}
          </Text>
          <View style={styles.privacyLinks}>
            <Text style={styles.link} onPress={() => Linking.openURL(LINKS.geminiTerms)} accessibilityRole="link">
              Gemini API terms
            </Text>
            <Text style={styles.link} onPress={() => Linking.openURL(LINKS.googlePrivacy)} accessibilityRole="link">
              Google privacy policy
            </Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' },
  content: { paddingHorizontal: 24 },
  title: { color: '#fff', fontSize: 26, fontWeight: '700', marginBottom: 12 },
  body: { color: '#bbb', fontSize: 16, lineHeight: 22 },
  steps: { marginTop: 20, gap: 8 },
  step: { color: '#ddd', fontSize: 15, lineHeight: 21 },
  linkButton: {
    marginTop: 16,
    alignSelf: 'flex-start',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#ffd60a',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  linkButtonText: { color: '#ffd60a', fontSize: 15, fontWeight: '600' },
  input: {
    marginTop: 24,
    height: 50,
    borderRadius: 12,
    backgroundColor: '#1a1a1a',
    color: '#fff',
    fontSize: 16,
    paddingHorizontal: 14,
  },
  error: { color: '#ff6b5a', fontSize: 14, marginTop: 8 },
  primary: {
    marginTop: 16,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#ffd60a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryDisabled: { opacity: 0.4 },
  primaryText: { color: '#000', fontSize: 17, fontWeight: '700' },
  secondary: { marginTop: 8, height: 44, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: '#aaa', fontSize: 15, fontWeight: '600' },
  privacy: { marginTop: 28, borderRadius: 12, backgroundColor: '#111', padding: 16 },
  privacyTitle: { color: '#fff', fontSize: 15, fontWeight: '700', marginBottom: 6 },
  privacyText: { color: '#aaa', fontSize: 14, lineHeight: 20 },
  privacyLinks: { flexDirection: 'row', gap: 18, marginTop: 10 },
  link: { color: '#ffd60a', fontSize: 14, fontWeight: '600' },
});
