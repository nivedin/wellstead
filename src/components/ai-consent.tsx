import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState, type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getSettings, updateSetting } from '@/db/settings';
import { aiReads } from '@/lib/ai';

import { GoButton } from './one/controls';
import { usePaper } from './one/paper';
import { QuietButton } from './quiet-button';
import { Sheet } from './sheet';
import { SwitchRow } from './switch-row';

/** What heart rate Claude is told of: said where it's turned on, and in Settings. */
export const heartReads = 'Average, highest, before each set';

/** What was allowed: heart rate too, or not. */
export type Allowed = { heart: boolean };

type Asked = { title: string; heart: boolean; resolve: (allowed: Allowed | null) => void };

/**
 * Asks before Claude reads anything, until it's always allowed: `ask` answers straight away once it is, and null when
 * the sheet was closed. `heart` when there's heart rate that could go with it. Render the returned element in the screen.
 */
export function useAiConsent(): [
  ask: (title: string, options?: { heart?: boolean }) => Promise<Allowed | null>,
  sheet: ReactElement,
] {
  const db = useSQLiteContext();
  const paper = usePaper();
  const [asked, setAsked] = useState<Asked | null>(null);
  const [open, setOpen] = useState(false);
  const [heart, setHeart] = useState(false);
  const answer = useRef<Allowed | null>(null);

  const ask = async (title: string, { heart: offered = false }: { heart?: boolean } = {}): Promise<Allowed | null> => {
    // As stored: carrying on after the paywall runs this again from the render it began in.
    const { ai_allow, ai_heart } = await getSettings(db);
    if (ai_allow) return { heart: ai_heart };
    answer.current = null;
    setHeart(offered && ai_heart);
    return new Promise((resolve) => {
      setAsked({ title, heart: offered, resolve });
      setOpen(true);
    });
  };

  const allow = async (always: boolean) => {
    answer.current = { heart };
    if (always) {
      await updateSetting(db, 'ai_allow', true);
      if (asked?.heart) await updateSetting(db, 'ai_heart', heart);
    }
    setOpen(false);
  };

  const sheet = (
    <Sheet
      visible={open}
      onClose={() => setOpen(false)}
      onClosed={() => asked?.resolve(answer.current)}
      surface={{ color: paper.sheet, radius: 36 }}>
      <View style={styles.words}>
        <Text accessibilityRole="header" style={[styles.title, { color: paper.ink }]}>
          {asked?.title}
        </Text>
        <Text style={[styles.reads, { color: paper.dim }]}>{aiReads}</Text>
        {asked?.heart && <SwitchRow title="Heart Rate" detail={heartReads} value={heart} onChange={setHeart} />}
      </View>
      <View style={styles.buttons}>
        <GoButton kind="allow" title="Always Allow" onPress={() => allow(true)} />
        <QuietButton title="Allow Once" onPress={() => allow(false)} />
      </View>
    </Sheet>
  );
  return [ask, sheet];
}

const styles = StyleSheet.create({
  words: { paddingHorizontal: 8, paddingTop: 8, gap: 8 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.4 },
  reads: { fontSize: 17, lineHeight: 22 },
  buttons: { gap: 12, paddingHorizontal: 4, paddingTop: 8 },
});
