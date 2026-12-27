import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { Menu } from '@/components/menu';
import { usePaper } from '@/components/one/paper';
import { words } from '@/components/tabs/parts';
import { reportAnswer } from '@/lib/ai';
import type { ReportReason } from '@/lib/ai-protocol';
import { fadeIn, fadeOut } from '@/lib/motion';
import type { AiKind } from '@/lib/plus-protocol';

const reasons: { reason: ReportReason; title: string }[] = [
  { reason: 'offensive', title: 'Offensive or Inappropriate' },
  { reason: 'unsafe', title: 'Unsafe or Harmful' },
  { reason: 'other', title: 'Something Else' },
];

type Props = { kind: AiKind; answer: object; title: string; style?: StyleProp<ViewStyle> };

/**
 * Report, under what Claude wrote: choosing why sends `answer`, the answer as the screen shows it, and it then says
 * it's reported. Both stores ask that an AI's answers can be reported without leaving the app.
 */
export function AiReport({ kind, answer, title, style }: Props) {
  const paper = usePaper();
  const [confirm, confirmSheet] = useConfirm();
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

  return (
    <View style={[styles.place, style]}>
      {sent ? (
        <Animated.View key="sent" entering={fadeIn(200)} style={styles.row}>
          <Icon ios="checkmark" android="check" size={15} color={paper.dim} />
          <Text style={[words.small, { color: paper.dim }]}>Reported</Text>
        </Animated.View>
      ) : (
        <Animated.View key="report" exiting={fadeOut(150)}>
          <Menu
            title={title}
            label={title}
            actions={reasons.map((r) => ({ title: r.title, onPress: () => send(r.reason) }))}>
            <View style={styles.row}>
              <Icon ios="flag" android="flag" size={15} color={paper.dim} />
              <Text style={[words.small, { color: paper.dim }]}>Report</Text>
            </View>
          </Menu>
        </Animated.View>
      )}
      {confirmSheet}
    </View>
  );
}

const styles = StyleSheet.create({
  place: { alignSelf: 'flex-start' },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7 },
});
