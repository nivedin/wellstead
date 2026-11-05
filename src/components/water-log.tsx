import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';

import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';
import type { Unit } from '@/db/types';
import { logWater } from '@/db/water';
import { fromDisplayWater, waterUnit } from '@/lib/units';
import { scheduleWaterReminders } from '@/lib/water-reminders';

/** The amounts a long-press on + Glass offers, in the display unit. */
const amounts = { ml: [100, 200, 250, 330, 500, 750, 1000], 'fl oz': [4, 6, 8, 12, 16, 20, 24, 32] };

/** Logging water: `log` an amount in ml, or `chooseAmount` from a sheet. Render `amountSheet`. */
export function useWaterLog(unit: Unit) {
  const db = useSQLiteContext();
  const [open, setOpen] = useState(false);
  const water = waterUnit(unit);

  const log = async (ml: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await logWater(db, ml);
    // The first drink is when reminders ask for permission.
    scheduleWaterReminders(db, { ask: true });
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

  return { log, chooseAmount: () => setOpen(true), amountSheet };
}
