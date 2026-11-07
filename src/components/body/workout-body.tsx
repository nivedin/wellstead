import { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';

import { BodyView } from '@/components/body/body-view';
import { useColors } from '@/constants/theme';
import { bodyMuscles, facingWorked, type BodyMuscle, type WorkedMuscle } from '@/lib/muscle-progress';

/** The muscle that did least still shows clearly; the one that did most is fully lit. */
const LEAST_HEAT = 0.35;
/** It comes round to face you. */
const TURN_IN = 0.7;
/** Below white, so the light still has room to show the muscle's shape. */
const LIT = '#D6D6D6';
/** The untrained body is the page colour at this brightness. */
const SHADE = 0.42;

function shaded(color: string) {
  const channel = (at: number) => Math.round(parseInt(color.slice(at, at + 2), 16) * SHADE);
  return `rgb(${channel(1)}, ${channel(3)}, ${channel(5)})`;
}

type Props = {
  worked: WorkedMuscle[];
  selected: BodyMuscle | null;
  onSelect: (muscle: BodyMuscle | null) => void;
  onReady: () => void;
};

/** One workout on the body, for the accent-filled finish screen. The muscles light as it turns in. */
export function WorkoutBody({ worked, selected, onSelect, onReady }: Props) {
  const c = useColors();
  const [lit, setLit] = useState(false);
  const [facing, setFacing] = useState<{ radians: number } | null>(null);
  const side = facingWorked(worked);

  const page = c.accentFill as string;
  const look = useMemo(() => ({ clay: shaded(page), accent: LIT, background: page, lift: 0.35 }), [page]);
  const tints = useMemo(() => {
    const most = worked[0]?.sets ?? 1;
    return bodyMuscles.map((muscle) => {
      const sets = worked.find((w) => w.muscle === muscle)?.sets ?? 0;
      return {
        heat: lit && sets > 0 ? LEAST_HEAT + (1 - LEAST_HEAT) * (sets / most) : 0,
        faded: selected !== null && muscle !== selected,
      };
    });
  }, [worked, lit, selected]);

  return (
    <BodyView
      look={look}
      muscles={tints}
      facing={facing}
      startAt={side - TURN_IN}
      onPick={(id) => {
        const muscle = bodyMuscles[id - 1];
        onSelect(worked.some((w) => w.muscle === muscle) ? muscle : null);
      }}
      onReady={() => {
        setLit(true);
        setFacing({ radians: side });
        onReady();
      }}
      style={StyleSheet.absoluteFill}
    />
  );
}
