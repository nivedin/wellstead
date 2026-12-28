import * as Haptics from 'expo-haptics';

import { useDb } from '@/db/use-db';
import { useActiveWorkout } from '@/db/use-query';
import { openWorkout } from '@/lib/open-workout';
import { formatDuration } from '@/lib/units';
import { useNow } from '@/lib/use-now';

import { BarWord } from './page';

/** What's left of a rest, for a page that has its own button where the rest's bar would be. It goes to the workout. */
export function BarRest() {
  const db = useDb();
  const active = useActiveWorkout();
  const endsAt = active?.rest_ends_at ?? null;
  const now = useNow(endsAt !== null, 250);
  if (!active || endsAt === null) return null;
  const left = formatDuration(Math.max(0, Math.ceil((endsAt - now) / 1000)));
  return (
    <BarWord
      lit
      title={left}
      label={`Rest ${left}, Resume ${active.name}`}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        openWorkout(db);
      }}
    />
  );
}
