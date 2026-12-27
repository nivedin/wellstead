import * as Haptics from 'expo-haptics';
import { useRef, useState, type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { Menu, type MenuAction } from '@/components/menu';
import { spacing, useColors } from '@/constants/theme';
import { reportAnswer } from '@/lib/ai';
import type { ReportReason } from '@/lib/ai-protocol';
import { fadeIn, fadeOut } from '@/lib/motion';
import type { AiKind } from '@/lib/plus-protocol';

const reasons: { reason: ReportReason; title: string }[] = [
  { reason: 'offensive', title: 'Offensive or Inappropriate' },
  { reason: 'unsafe', title: 'Unsafe or Harmful' },
  { reason: 'other', title: 'Something Else' },
];

/**
 * Reporting what Claude wrote: why, as menu actions, each sending `answer`, the answer as the screen shows it. Both
 * stores ask that an AI's answers can be reported without leaving the app. Render the returned element in the screen.
 */
export function useAiReport(kind: AiKind, answer: object): { sent: boolean; actions: MenuAction[]; sheet: ReactElement } {
  const [confirm, sheet] = useConfirm();
  const [sent, setSent] = useState(false);
  const sending = useRef(false);

  const send = async (reason: ReportReason) => {
    if (sending.current) return;
    sending.current = true;
    try {
      await reportAnswer({ kind, reason, answer });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSent(true);
    } catch {
      await confirm({ title: 'Couldn’t send your report.', action: 'OK', destructive: false, cancel: false });
    } finally {
      sending.current = false;
    }
  };

  return { sent, actions: reasons.map((r) => ({ title: r.title, onPress: () => send(r.reason) })), sheet };
}

/** Report, under what Claude wrote: choosing why sends it, and it then says it's reported. */
export function AiReport({ kind, answer, title }: { kind: AiKind; answer: object; title: string }) {
  const c = useColors();
  const { sent, actions, sheet } = useAiReport(kind, answer);
  return (
    <View style={styles.place}>
      {sent ? (
        <Animated.View key="sent" entering={fadeIn(200)} style={styles.row}>
          <Icon ios="checkmark" android="check" size={15} color={c.textSecondary} />
          <Text style={[styles.label, { color: c.textSecondary }]}>Reported</Text>
        </Animated.View>
      ) : (
        <Animated.View key="report" exiting={fadeOut(150)}>
          <Menu
            title={title}
            label={title}
            actions={actions}>
            <View style={styles.row}>
              <Icon ios="flag" android="flag" size={15} color={c.textSecondary} />
              <Text style={[styles.label, { color: c.textSecondary }]}>Report</Text>
            </View>
          </Menu>
        </Animated.View>
      )}
      {sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  // Close under the answer it reports, inside the screen's wider gap.
  place: { alignSelf: 'flex-start', marginTop: -spacing.md },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md },
  label: { fontSize: 15 },
});
