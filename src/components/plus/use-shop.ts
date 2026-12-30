import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactElement } from 'react';

import { useConfirm } from '@/components/confirm';
import { ApiError } from '@/lib/account';
import type { Says } from '@/lib/onboarding/facts';
import { buyPlus, NotConfirmed, restorePlus, usePlus } from '@/lib/plus';
import { LIFETIME, plusProducts, type PlusProduct, type PlusStatus } from '@/lib/plus-protocol';
import { planWords } from '@/lib/plus-words';
import { canBuy, storeProducts, storeWords } from '@/lib/store';

import type { StoreProducts } from './prices';

const inUse = `This ${storeWords.account}’s Plus belongs to another Wellstead account. Sign in to that one to use it.`;
const isInUse = (error: unknown) => error instanceof ApiError && error.code === 'in_use';

export type Shop = {
  /** Plus as the account that's signed in has it: null signed out, undefined till the server has said. */
  status: PlusStatus | null | undefined;
  /** What the store asks for each plan: undefined till it has said, null when it can't, or sells none of them. */
  products: StoreProducts | null | undefined;
  plans: readonly PlusProduct[];
  picked: PlusProduct;
  pick: (plan: PlusProduct) => void;
  /** What the main button says, for the plan that's picked, or to ask the store again. */
  says: Says;
  retry: () => void;
  /** Buys the plan that's picked, or finds the Plus this phone's store account pays for. False when it isn't theirs, once that has been said. */
  buy: () => Promise<boolean>;
  restore: () => Promise<boolean>;
  /** Where that's said. */
  sheet: ReactElement;
};

/** Plus in this phone's store: the plans there are, and what comes of buying one. For someone who has one, only Lifetime. */
export function useShop(): Shop {
  const known = usePlus();
  /** As it was when that was first known: buying changes it before the page does. */
  const [had, setHad] = useState(known);
  if (!had && known) setHad(known);
  /** What was bought, for where the server can't be asked again. */
  const [bought, setBought] = useState<PlusStatus | null>(null);
  const [sold, setSold] = useState<StoreProducts | null | undefined>(canBuy ? undefined : null);
  const [tries, setTries] = useState(0);
  const [wanted, setWanted] = useState<PlusProduct>(LIFETIME);
  const [confirm, sheet] = useConfirm();
  useEffect(() => {
    if (!canBuy) return;
    let gone = false;
    storeProducts(plusProducts)
      .catch(() => null)
      .then((found) => {
        if (!gone) setSold(found && Object.fromEntries(found.map((product) => [product.id, product])));
      });
    return () => {
      gone = true;
    };
  }, [tries]);

  const offered: readonly PlusProduct[] = had?.plus ? [LIFETIME] : plusProducts;
  // Those the store doesn't sell here go once it has said so.
  const plans = sold ? offered.filter((plan) => sold[plan]) : offered;
  const products = plans.length > 0 ? sold : null;
  const picked = plans.includes(wanted) ? wanted : (plans[0] ?? wanted);

  const say = async (title: string) => {
    await confirm({ title, action: 'OK', destructive: false, cancel: false });
    return false;
  };
  const theirs = (status: PlusStatus) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setBought(status);
    return true;
  };

  return {
    status: known ?? bought ?? known,
    products,
    plans,
    picked,
    pick: setWanted,
    says:
      products === null
        ? { title: 'Try Again' }
        : // Where there's nothing to pick from, what it costs is said there.
          { title: planWords[picked].buy, detail: plans.length === 1 ? products?.[picked]?.displayPrice : undefined },
    retry: () => {
      setSold(undefined);
      setTries((n) => n + 1);
    },
    buy: async () => {
      try {
        const purchase = await buyPlus(picked);
        switch (purchase.status) {
          case 'bought':
            return theirs(purchase.plus);
          case 'pending':
            return await say('Waiting for approval. Plus turns on once the purchase is approved.');
          case 'unreachable':
            return await say('Couldn’t reach Wellstead. Check your connection and try again.');
          case 'cancelled':
            return false;
        }
      } catch (error) {
        if (!(error instanceof NotConfirmed)) return say('Couldn’t complete the purchase. Try again.');
        return say(isInUse(error.reason) ? inUse : 'Your purchase went through, but Wellstead couldn’t confirm it yet. Tap Restore in a moment.');
      }
    },
    restore: async () => {
      try {
        const restored = await restorePlus();
        return restored ? theirs(restored) : await say(`There’s no Plus on this ${storeWords.account}.`);
      } catch (error) {
        return say(isInUse(error) ? inUse : 'Couldn’t restore. Try again.');
      }
    },
    sheet,
  };
}
