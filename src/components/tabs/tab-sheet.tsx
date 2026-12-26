import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { Sheet } from '@/components/sheet';
import { hex } from '@/constants/theme';

import { HEADING_SCALE, words } from './parts';

/** How far a sheet's own words follow the phone's text size: twice as large, and still a sheet. */
export const SHEET_SCALE = 2;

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
    <Sheet
      {...sheet}
      heading={heading}
      surface={{ color: paper.sheet, radius: 36, handle: hex[paper.dark ? 'dark' : 'light'].textSecondary }}>
      <View style={styles.inside}>{children}</View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // The sheet's own padding is 16; its words stand as far in as the tabs', and start close under the heading.
  inside: { paddingHorizontal: 4, marginTop: -10 },
  heading: { zIndex: 1, paddingHorizontal: 20, paddingTop: 16 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: -14, height: 14 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
});
