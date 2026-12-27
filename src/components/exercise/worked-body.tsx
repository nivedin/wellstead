import { useMemo } from 'react';
import { View } from 'react-native';

import { Worked } from '@/components/tabs/turntable';
import type { Muscle } from '@/db/types';
import { muscleLabel } from '@/lib/labels';
import { exerciseMuscles } from '@/lib/muscle-progress';
import { named, standOf } from '@/lib/tabs/stand';
import { PAST } from '@/lib/tabs/turntable';

type Props = {
  /** Its helpers are lit too, for an exercise that's known by its name. */
  name?: string;
  muscle: Muscle;
  /** As large as this has room for, and no larger than it's drawn. */
  height?: number;
};

/** The body with what an exercise is for lit on it, turning to that. A finger along it turns it. */
export function WorkedBody({ name = '', muscle, height = PAST.height }: Props) {
  const stand = useMemo(() => standOf([{ name, muscle, sets: 1 }], named), [name, muscle]);
  const facing = useMemo(() => ({ radians: stand.facing }), [stand]);
  const worked = exerciseMuscles(name, muscle).map((w) => muscleLabel[w.muscle]);
  const k = Math.min(1, height / PAST.height);
  return (
    <View style={{ height: PAST.height * k }}>
      <Worked
        as="past"
        glow={stand.glow}
        facing={facing}
        framing={stand.framing}
        label={worked.length > 0 ? worked.join(', ') : muscleLabel[muscle]}
        style={{ transform: [{ scale: k }], transformOrigin: 'top' }}
      />
    </View>
  );
}
