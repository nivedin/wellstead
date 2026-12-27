import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { createFolder, listFolders, renameFolder } from '@/db/templates';
import { useQuery } from '@/db/use-query';
import { useWindowInsets } from '@/lib/window-insets';

/** Create a template folder, or rename one with `?id=`. */
export default function FolderScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const paper = usePaper();
  const insets = useWindowInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const folders = useQuery(listFolders, []);
  const current = folders?.find((f) => f.id === id);
  const [name, setName] = useState<string | null>(null);
  const value = name ?? current?.name ?? '';

  // Return and the button, or two taps, make one folder.
  const saving = useRef(false);
  const save = async () => {
    if (saving.current || !value.trim()) return;
    saving.current = true;
    if (id) await renameFolder(db, id, value);
    else await createFolder(db, value);
    router.back();
  };

  if (id && !current) return null;

  return (
    <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + OVER_KEYS, EDGE) }]}>
      {/* The sheet's own colour, so its rounded corners show. */}
      <Stack.Screen options={{ contentStyle: { backgroundColor: paper.sheet } }} />
      <View style={[styles.grabber, { backgroundColor: paper.off }]} />
      <Text accessibilityRole="header" maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.dim }]}>
        {id ? 'Rename Folder' : 'New Folder'}
      </Text>
      <TextInput
        value={value}
        onChangeText={setName}
        placeholder="Folder Name"
        accessibilityLabel="Folder Name"
        placeholderTextColor={paper.faint}
        selectionColor={c.accent}
        keyboardAppearance={paper.dark ? 'dark' : 'light'}
        autoFocus
        selectTextOnFocus
        autoCapitalize="words"
        returnKeyType="done"
        onSubmitEditing={save}
        maxFontSizeMultiplier={HEADING_SCALE}
        style={[styles.name, { color: paper.ink }]}
      />
      <GoButton kind="save" title={id ? 'Rename' : 'Create Folder'} disabled={!value.trim()} onPress={save} />
    </View>
  );
}

/** On Android the keyboard comes up over the room for the phone's own bar: so much more is seen between the two. */
const OVER_KEYS = process.env.EXPO_OS === 'android' ? 14 : 6;

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: EDGE },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: 10, marginBottom: 22 },
  name: {
    marginTop: 2,
    marginBottom: 30,
    paddingVertical: 0,
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -1.1,
    includeFontPadding: false,
  },
});
