import { useEffect, useEffectEvent, useRef } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

import { TAKES } from '@/lib/onboarding/change';
import type { AiKind } from '@/lib/plus-protocol';
import { plusFeatures } from '@/lib/plus-words';

/** How long a picture stands before its feature does what it does, and how long after that the next one comes, in ms. */
const ACTS = 1000;
const STAYS = 2300;

export type Shown = { feature: AiKind; acts: boolean };

type Options = Shown & {
  /** They're on the page; and it's still, and nothing's over it. */
  here: boolean;
  on: boolean;
  /** Each of the five is shown in turn, once round. Else the one it opened on stays. */
  round: boolean;
  onShow: (shown: Shown, takes: number) => void;
};

/** Plays Plus's pictures, till they tap one: from there it's that one. What comes back shows one. */
export function useReel({ here, on, round, feature, acts, onShow }: Options): (feature: AiKind) => void {
  const still = useReducedMotion();
  const show = useEffectEvent(onShow);
  /** How many are still to come. */
  const left = useRef(0);
  useEffect(() => {
    left.current = here && round && !still ? plusFeatures.length : 0;
  }, [here, round, still]);

  const goOn = useEffectEvent(() => {
    if (!acts) return show({ feature, acts: true }, TAKES.acts);
    left.current -= 1;
    const at = plusFeatures.findIndex(({ kind }) => kind === feature);
    show({ feature: plusFeatures[(at + 1) % plusFeatures.length].kind, acts: false }, TAKES.picture);
  });
  useEffect(() => {
    if (!on || (acts && left.current === 0)) return;
    const timer = setTimeout(() => goOn(), acts ? STAYS : still ? 0 : ACTS);
    return () => clearTimeout(timer);
  }, [on, feature, acts, still]);

  return (kind) => {
    left.current = 0;
    if (kind !== feature) onShow({ feature: kind, acts: still }, TAKES.picture);
  };
}
