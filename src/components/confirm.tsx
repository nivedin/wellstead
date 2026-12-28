import * as Haptics from 'expo-haptics';
import { useRef, useState, type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { Sheet, SHEET_SCALE, SheetButton } from '@/components/sheet';
import { SlideToConfirm } from '@/components/slide-to-confirm';
import { HEADING_SCALE, words } from '@/components/tabs/parts';

type ConfirmOptions = {
  title: string;
  /** A line under the title. */
  message?: string;
  /** The button that confirms, e.g. "Delete". */
  action: string;
  /** A red button and a warning haptic. Defaults to true. */
  destructive?: boolean;
  /** The label of the button that backs out, or false for none. Defaults to "Cancel". */
  cancel?: string | false;
  /** Confirmed by sliding the action to the end rather than a tap, for what can't be undone. */
  slide?: boolean;
};

type Request = { options: ConfirmOptions; resolve: (confirmed: boolean) => void };

/**
 * Asks a question in a sheet. Render the returned element anywhere in the screen;
 * `confirm` resolves once the sheet has closed, true if the action was chosen. The last takes the question with this
 * title back, if it's the one that's up: there's nothing to ask any more.
 */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, ReactElement, (title: string) => void] {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);
  const confirmed = useRef(false);

  const confirm = (options: ConfirmOptions) =>
    new Promise<boolean>((resolve) => {
      confirmed.current = false;
      setRequest({ options, resolve });
      setOpen(true);
    });

  const options = request?.options;
  const destructive = options?.destructive ?? true;
  const cancel = options?.cancel ?? 'Cancel';

  const element = (
    <Sheet
      visible={open}
      onClose={() => setOpen(false)}
      onClosed={() => request?.resolve(confirmed.current)}
      heading={options && <Question title={options.title} message={options.message} />}>
      {options?.slide && (
        <SlideToConfirm
          title={options.action}
          onConfirm={() => {
            confirmed.current = true;
            setOpen(false);
          }}
        />
      )}
      {options && !options.slide && (
        <SheetButton
          title={options.action}
          tone={destructive ? 'destructive' : 'accent'}
          onPress={() => {
            if (destructive) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            confirmed.current = true;
            setOpen(false);
          }}
        />
      )}
      {cancel !== false && <SheetButton title={cancel} tone="cancel" onPress={() => setOpen(false)} />}
    </Sheet>
  );

  const takeBack = (title: string) => {
    if (options?.title === title) setOpen(false);
  };

  return [confirm, element, takeBack];
}

/** Up to so many characters a question is as large as a page's name; a longer one is still a heading. */
const SHORT = 34;

/** What a sheet asks before its answers. */
export function Question({ title, message }: { title: string; message?: string }) {
  const paper = usePaper();
  return (
    <View style={styles.question}>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={HEADING_SCALE}
        style={[title.length <= SHORT ? styles.title : styles.long, { color: paper.ink }]}>
        {title}
      </Text>
      {message !== undefined && (
        <Text maxFontSizeMultiplier={SHEET_SCALE} style={[words.text, { color: paper.dim }]}>
          {message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  question: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 14, gap: 6 },
  title: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -1.1 },
  long: { fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.6 },
});
