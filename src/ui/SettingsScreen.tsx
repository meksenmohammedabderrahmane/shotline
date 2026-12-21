/**
 * Settings: the API key, AI on/off switches, privacy note. Nothing else.
 */
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { GEMINI_MODEL } from '../config';
import { type Prefs, maskKey } from '../storage/settings';
import { LINKS, PRIVACY_NOTE } from './links';

type Props = {
  apiKey: string | null;
  prefs: Prefs;
  onPrefs: (prefs: Prefs) => void;
  onChangeKey: () => void;
  onRemoveKey: () => void;
  onClose: () => void;
};

export function SettingsScreen({ apiKey, prefs, onPrefs, onChangeKey, onRemoveKey, onClose }: Props) {
  const confirmRemove = () =>
    Alert.alert('Remove API key?', 'Shotline will work as a plain camera until you add a key again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: onRemoveKey },
    ]);

  return (
    <View style={styles.screen}>
      <View style={styles.topBar}>
        <Text style={styles.title}>Settings</Text>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
          <Text style={styles.done}>Done</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.section}>Gemini API key</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.label}>Key</Text>
            <Text style={styles.value}>{apiKey ? maskKey(apiKey) : 'Not set'}</Text>
          </View>
          <View style={styles.buttons}>
            <Pressable style={styles.button} onPress={onChangeKey} accessibilityRole="button">
              <Text style={styles.buttonText}>{apiKey ? 'Change key' : 'Add key'}</Text>
            </Pressable>
            {apiKey && (
              <Pressable style={styles.button} onPress={confirmRemove} accessibilityRole="button">
                <Text style={[styles.buttonText, styles.destructive]}>Remove</Text>
              </Pressable>
            )}
          </View>
          <Text style={styles.note}>Stored only on this phone, in the secure keychain.</Text>
        </View>

        <Text style={styles.section}>AI</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.label}>Framing guide</Text>
              <Text style={styles.note}>Tap Scan to get a suggested frame.</Text>
            </View>
            <Switch
              value={prefs.aiFraming}
              onValueChange={(v) => onPrefs({ ...prefs, aiFraming: v })}
              trackColor={{ true: '#ffd60a' }}
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.label}>Auto-edit</Text>
              <Text style={styles.note}>Suggests an edit for each photo you take.</Text>
            </View>
            <Switch
              value={prefs.aiEdit}
              onValueChange={(v) => onPrefs({ ...prefs, aiEdit: v })}
              trackColor={{ true: '#ffd60a' }}
            />
          </View>
          {!apiKey && <Text style={[styles.note, styles.warn]}>Add a key to use AI features.</Text>}
        </View>

        <Text style={styles.section}>Privacy</Text>
        <View style={styles.card}>
          <Text style={styles.body}>{PRIVACY_NOTE}</Text>
          <View style={styles.links}>
            <Text style={styles.link} onPress={() => Linking.openURL(LINKS.geminiTerms)} accessibilityRole="link">
              Gemini API terms
            </Text>
            <Text style={styles.link} onPress={() => Linking.openURL(LINKS.googlePrivacy)} accessibilityRole="link">
              Google privacy policy
            </Text>
          </View>
        </View>

        <Text style={styles.footer}>
          Shotline · open source, MIT license{'\n'}Model: {GEMINI_MODEL}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' },
  topBar: {
    marginTop: 54,
    height: 44,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { color: '#fff', fontSize: 22, fontWeight: '700' },
  done: { color: '#ffd60a', fontSize: 17, fontWeight: '700' },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  section: { color: '#888', fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginTop: 22, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: '#111', borderRadius: 12, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  flex: { flex: 1 },
  label: { color: '#fff', fontSize: 16, fontWeight: '600' },
  value: { color: '#aaa', fontSize: 15, fontVariant: ['tabular-nums'] },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  button: { backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  destructive: { color: '#ff6b5a' },
  note: { color: '#888', fontSize: 13, marginTop: 6 },
  warn: { color: '#ffb340' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#333', marginVertical: 12 },
  body: { color: '#bbb', fontSize: 14, lineHeight: 20 },
  links: { flexDirection: 'row', gap: 18, marginTop: 10 },
  link: { color: '#ffd60a', fontSize: 14, fontWeight: '600' },
  footer: { color: '#666', fontSize: 12, textAlign: 'center', marginTop: 28, lineHeight: 18 },
});
