import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import type { AccessibilityActionEvent } from 'react-native';

import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';
import type { Db, Unit } from '@/db/types';
import { hasLoggedWater, logWater } from '@/db/water';
import { sameTimeOn } from '@/lib/days';
import { fromDisplayWater, waterUnit } from '@/lib/units';
import { scheduleWaterReminders } from '@/lib/water-reminders';

/** The amounts a long-press on + Glass offers, in the display unit. */
const amounts = { ml: [100, 200, 250, 330, 500, 750, 1000], 'fl oz': [4, 6, 8, 12, 16, 20, 24, 32] };

/** Logs a drink, now or at this time of day on a past `day`. Returns its id. */
export async function logDrink(db: Db, ml: number, day?: number): Promise<string> {
  const first = !(await hasLoggedWater(db));
  const id = await logWater(db, ml, day === undefined ? Date.now() : sameTimeOn(day, Date.now()));
  // The first drink is when reminders ask for permission.
  if (first) scheduleWaterReminders(db, { ask: true });
  return id;
}

/**
 * Logging water now: `log` an amount in ml, or `chooseAmount` from a sheet. Render `amountSheet`, and spread
 * `otherAmounts` on the button that long-presses for it.
 */
export function useWaterLog(unit: Unit) {
  const db = useSQLiteContext();
  const [open, setOpen] = useState(false);
  const water = waterUnit(unit);

  const log = async (ml: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await logDrink(db, ml);
  };

  const amountSheet = (
    <Sheet visible={open} onClose={() => setOpen(false)} title="Add Water">
      <SheetGroup>
        {amounts[water].map((amount, i) => (
          <SheetRow
            key={amount}
            title={`${amount.toLocaleString()} ${water}`}
            onPress={() => {
              setOpen(false);
              log(fromDisplayWater(amount, unit));
            }}
          />
        ))}
      </SheetGroup>
    </Sheet>
  );

  const chooseAmount = () => setOpen(true);
  // A long-press has no name a screen reader can say, so the same thing is offered as an action.
  const otherAmounts = {
    accessibilityActions: [{ name: 'amounts', label: 'Other Amounts' }],
    onAccessibilityAction: (e: AccessibilityActionEvent) => {
      if (e.nativeEvent.actionName === 'amounts') chooseAmount();
    },
  };

  return { log, chooseAmount, otherAmounts, amountSheet };
}
