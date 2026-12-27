import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { Question } from '@/components/confirm';
import { FormSwitch } from '@/components/form';
import { Sheet, SheetButton } from '@/components/sheet';
import { getSettings, updateSetting } from '@/db/settings';
import { aiReads } from '@/lib/ai';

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
      heading={asked && <Question title={asked.title} message={aiReads} />}>
      {asked?.heart && (
        <View style={styles.heart}>
          <FormSwitch label="Heart Rate" detail={heartReads} value={heart} onChange={setHeart} />
        </View>
      )}
      <SheetButton title="Always Allow" tone="accent" onPress={() => allow(true)} />
      <SheetButton title="Allow Once" tone="quiet" onPress={() => allow(false)} />
    </Sheet>
  );
  return [ask, sheet];
}

const styles = StyleSheet.create({ heart: { marginBottom: 12 } });
