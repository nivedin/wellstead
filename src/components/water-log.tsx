import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import type { AccessibilityActionEvent } from 'react-native';

import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';
import type { Unit } from '@/db/types';
import { hasLoggedWater, logWater } from '@/db/water';
import { sameTimeOn } from '@/lib/days';
import { fromDisplayWater, waterUnit } from '@/lib/units';
import { scheduleWaterReminders } from '@/lib/water-reminders';

/** The amounts a long-press on + Glass offers, in the display unit. */
const amounts = { ml: [100, 200, 250, 330, 500, 750, 1000], 'fl oz': [4, 6, 8, 12, 16, 20, 24, 32] };

/** Now, or this time of day on a past `day`. */
const timeToLog = (day: number | undefined) => (day === undefined ? Date.now() : sameTimeOn(day, Date.now()));

/**
 * Logging water: `log` an amount in ml, or `chooseAmount` from a sheet. Render `amountSheet`, and
 * spread `otherAmounts` on the button that long-presses for it. A past `day` is logged to at this
 * time of day.
 */
export function useWaterLog(unit: Unit, day?: number) {
  const db = useSQLiteContext();
  const [open, setOpen] = useState(false);
  const water = waterUnit(unit);

  const log = async (ml: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const first = !(await hasLoggedWater(db));
    await logWater(db, ml, timeToLog(day));
    // The first drink is when reminders ask for permission.
    scheduleWaterReminders(db, { ask: first });
  };

  const amountSheet = (
    <Sheet visible={open} onClose={() => setOpen(false)} title="Add Water">
      <SheetGroup>
        {amounts[water].map((amount, i) => (
          <SheetRow
            key={amount}
            title={`${amount.toLocaleString()} ${water}`}
            separator={i > 0}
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
