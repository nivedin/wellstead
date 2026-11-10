import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { radius, spacing, useColors } from '@/constants/theme';
import { createFolder, listFolders, renameFolder } from '@/db/templates';
import { useQuery } from '@/db/use-query';

/** Create a template folder, or rename one with `?id=`. */
export default function FolderScreen() {
  const db = useSQLiteContext();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const folders = useQuery(listFolders, []);
  const current = folders?.find((f) => f.id === id);
  const [name, setName] = useState<string | null>(null);
  const value = name ?? current?.name ?? '';

  const save = async () => {
    if (id) await renameFolder(db, id, value);
    else await createFolder(db, value);
    router.back();
  };

  if (id && !current) return null;

  return (
    <View style={[styles.content, { paddingBottom: spacing.md + insets.bottom }]}>
      {/* The sheet's own background, so its rounded corners show. */}
      <Stack.Screen options={{ headerShown: false, contentStyle: { backgroundColor: c.sheet } }} />
      <TextInput
        value={value}
        onChangeText={setName}
        placeholder="Folder Name"
        placeholderTextColor={c.textSecondary}
        autoFocus
        selectTextOnFocus
        returnKeyType="done"
        onSubmitEditing={() => value.trim() && save()}
        style={[styles.input, { color: c.text, backgroundColor: c.sheetGroup }]}
      />
      <Button title={id ? 'Rename' : 'Create Folder'} disabled={!value.trim()} onPress={save} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingTop: spacing.lg, gap: spacing.md },
  input: {
    height: 50,
    borderRadius: radius.input,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    fontSize: 17,
  },
});
