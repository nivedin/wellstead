import { useRef, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppleButton } from '@/components/apple-button';
import { GoogleButton } from '@/components/google-button';
import { LegalNotice } from '@/components/legal';
import { usePaper } from '@/components/one/paper';
import { SheetButton } from '@/components/sheet';
import { HEADING_SCALE } from '@/components/tabs/parts';
import { TabSheet } from '@/components/tabs/tab-sheet';
import { signInProviders } from '@/lib/account';
import { GO } from '@/lib/onboarding/layout';
import type { Provider } from '@/lib/sync-protocol';

const titles = { buys: 'Sign in to buy Plus', finds: 'Sign in to restore Plus' };
export type Why = keyof typeof titles;

/** Asks how they'd sign in, for Plus to be kept with their account. It's answered once the sheet has gone: null, they'd rather not. */
export function useSignInSheet(): [(why: Why) => Promise<Provider | null>, ReactElement] {
  const [asked, setAsked] = useState<{ why: Why; resolve: (way: Provider | null) => void } | null>(null);
  const [open, setOpen] = useState(false);
  const way = useRef<Provider | null>(null);
  const ask = (why: Why) =>
    new Promise<Provider | null>((resolve) => {
      way.current = null;
      setAsked({ why, resolve });
      setOpen(true);
    });
  const choose = (provider: Provider) => {
    way.current = provider;
    setOpen(false);
  };
  const [first] = signInProviders.toReversed();
  const sheet = (
    <TabSheet
      visible={open}
      onClose={() => setOpen(false)}
      onClosed={() => asked?.resolve(way.current)}
      title={asked ? titles[asked.why] : ''}
      detail="It’s kept with your account.">
      <View style={styles.ways}>
        {signInProviders.toReversed().map((provider) =>
          provider === 'google' ? (
            // White where it's the main button.
            <GoogleButton
              key={provider}
              dark={provider !== first}
              maxFontSizeMultiplier={HEADING_SCALE}
              onPress={() => choose(provider)}
              style={styles.google}
            />
          ) : (
            <AppleButton key={provider} dark height={GO} onPress={() => choose(provider)} />
          ),
        )}
        <Agrees />
        <SheetButton title="Cancel" tone="cancel" onPress={() => setOpen(false)} />
      </View>
    </TabSheet>
  );
  return [ask, sheet];
}

/** On its own, to take its colours from the sheet it's on: that's dark whatever the phone's own setting. */
function Agrees() {
  const paper = usePaper();
  return <LegalNotice maxFontSizeMultiplier={HEADING_SCALE} colors={{ text: paper.dim, link: paper.ink }} />;
}

const styles = StyleSheet.create({
  ways: { gap: 12, paddingTop: 24 },
  google: { minHeight: GO },
});
