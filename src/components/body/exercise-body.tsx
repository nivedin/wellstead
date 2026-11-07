import { useMemo, useState } from 'react';

import { bodyMuscles, facingWorked, type WorkedMuscle } from '@/lib/muscle-progress';

import { useBodyLook } from './body-look';
import { BodyView } from './body-view';

/** It comes round to face you. */
const TURN_IN = 0.6;

/** The muscles one exercise trains, on a body you can turn. Helpers show at half. */
export function ExerciseBody({ worked, height }: { worked: WorkedMuscle[]; height: number }) {
  const look = useBodyLook();
  const [facing, setFacing] = useState<{ radians: number } | null>(null);
  const side = facingWorked(worked);
  const tints = useMemo(() => {
    const most = worked[0]?.sets ?? 1;
    return bodyMuscles.map((muscle) => ({
      heat: (worked.find((w) => w.muscle === muscle)?.sets ?? 0) / most,
      faded: false,
    }));
  }, [worked]);

  return (
    <BodyView
      look={look}
      muscles={tints}
      facing={facing}
      startAt={side - TURN_IN}
      onPick={() => {}}
      onReady={() => setFacing({ radians: side })}
      style={{ height }}
    />
  );
}
