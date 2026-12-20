import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { hex, spacing } from '@/constants/theme';

export type Snippet = { title: string; text: string };

/** The workout as text: snippets to copy, and the one picked to share. */
export function ShareText({ snippets, fill, bottom }: { snippets: Snippet[]; fill: string; bottom: number }) {
  const [picked, setPicked] = useState(0);
  const [copied, setCopied] = useState<number | null>(null);

  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), 1000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async (index: number) => {
    await Clipboard.setStringAsync(snippets[index].text);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopied(index);
  };

  return (
    <View style={styles.page}>
      <ScrollView contentContainerStyle={styles.list}>
        {snippets.map((snippet, index) => (
          <Pressable
            key={snippet.title}
            accessibilityRole="radio"
            accessibilityState={{ selected: picked === index }}
            accessibilityLabel={snippet.title}
            onPress={() => {
              if (picked !== index) Haptics.selectionAsync();
              setPicked(index);
            }}
            style={[styles.snippet, picked === index && styles.picked]}>
            <View style={styles.head}>
              <Text style={styles.title}>{snippet.title}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Copy ${snippet.title}`}
                hitSlop={8}
                onPress={() => copy(index)}
                style={({ pressed }) => [styles.copy, { opacity: pressed ? 0.6 : 1 }]}>
                <Icon
                  ios={copied === index ? 'checkmark' : 'doc.on.doc'}
                  android={copied === index ? 'check' : 'content_copy'}
                  size={15}
                  color={hex.dark.text}
                  weight="semibold"
                />
              </Pressable>
            </View>
            <Text style={styles.text} numberOfLines={14} selectable>
              {snippet.text}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: bottom }]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => Share.share({ message: snippets[picked].text })}
          style={({ pressed }) => [styles.share, { backgroundColor: fill, opacity: pressed ? 0.8 : 1 }]}>
          <Icon ios="square.and.arrow.up" android="share" size={18} color="#FFFFFF" weight="semibold" />
          <Text style={styles.shareText}>Share</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  list: { paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.md, gap: 12 },
  snippet: {
    backgroundColor: hex.dark.surface,
    borderRadius: 18,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  picked: { borderColor: hex.dark.text },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 13, fontWeight: '600', color: hex.dark.textSecondary },
  copy: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#2C2C2E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { marginTop: spacing.sm, fontSize: 15, lineHeight: 22, color: hex.dark.text, fontVariant: ['tabular-nums'] },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  share: {
    height: 54,
    borderRadius: 27,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareText: { fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
});
