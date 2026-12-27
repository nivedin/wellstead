import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { Sheet, SHEET_SCALE } from '@/components/sheet';

import { EDGE, HEADING_SCALE, words } from './parts';

type Props = {
  visible: boolean;
  onClose: () => void;
  onClosed?: () => void;
  title: string;
  /** Said more quietly under the title. */
  detail?: string;
  footer?: ReactNode;
  children: ReactNode;
};

/** A sheet over a tab, in the tabs' own look: a large heading that stays, and what's in it on the sheet itself. */
export function TabSheet({ title, detail, children, ...sheet }: Props) {
  const paper = usePaper();
  const heading = (
    <View style={styles.heading}>
      <Text
        accessibilityRole="header"
        numberOfLines={2}
        maxFontSizeMultiplier={HEADING_SCALE}
        style={[styles.title, { color: paper.ink }]}>
        {title}
      </Text>
      {detail !== undefined && (
        <Text maxFontSizeMultiplier={SHEET_SCALE} style={[words.text, { color: paper.dim }]}>
          {detail}
        </Text>
      )}
      {/* What scrolls fades out under it. */}
      <View
        pointerEvents="none"
        style={[styles.fade, { experimental_backgroundImage: `linear-gradient(${paper.sheet}, ${paper.sheet}00)` }]}
      />
    </View>
  );
  return (
    <Sheet {...sheet} heading={heading}>
      <View style={styles.inside}>{children}</View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // What's in it starts close under the heading.
  inside: { marginTop: -10 },
  heading: { zIndex: 1, paddingHorizontal: EDGE, paddingTop: 16 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: -14, height: 14 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
});
