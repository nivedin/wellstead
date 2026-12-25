import { Fragment, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import type { AccentId } from '@/constants/accents';
import type { Unit } from '@/db/types';
import { handover, type Handover, type SceneKind } from '@/lib/one/handover';
import { BLEED, isLift, type Fit, type Glow, type Look } from '@/lib/one/scenes';

import { FigureScene } from './figure-scene';
import { LiftScene, LOWER, standsLower } from './lift-scene';
import { RestScene } from './rest-scene';

/** What the stage shows. Another `key` is another scene, which takes over from this one; the same one changes in place. */
export type Showing = { key: string; glow: Glow } & (
  | {
      kind: 'set';
      look: Look;
      /** The big number, its unit, which way it last went, and whether it's been said. */
      figures: string;
      word: string;
      by: number;
      known: boolean;
      /** The weight is being changed by steps. */
      changing: boolean;
      typing: 'weight' | 'other' | null;
      plates: number[];
      unit: Unit;
      /** A timed set: its clock, since it was started, and the time to hold for. */
      hold: { startedAt: number | null; goal: number } | null;
    }
  | { kind: 'rest'; endsAt: number; total: number }
  | { kind: 'end'; figures: string; word: string }
  /** A workout with nothing in it: the body, with nothing lit. */
  | { kind: 'empty' }
);

type Held = { id: number; showing: Showing; into: Handover | null; after: Showing | null };
type Leaving = Held & { out: Handover };

const kindOf = (s: Showing): SceneKind =>
  s.kind === 'rest' ? 'rest' : s.kind === 'set' && isLift(s.look) ? 'lift' : 'figure';

type Props = {
  showing: Showing;
  /** The key of the set checked last: leaving for another scene, it's seen being done. */
  logged: string | null;
  fit: Fit;
  dark: boolean;
  accent: AccentId;
  /** The page's colour, which the pictures fade into on a screen wider than they are. */
  page: string;
};

/** The room everything happens in. One scene gives way to the next, both there for as long as that takes. */
export function Stage({ showing, logged, fit, dark, accent, page }: Props) {
  const still = useReducedMotion();
  const [held, setHeld] = useState<Held>({ id: 0, showing, into: null, after: null });
  const [leaving, setLeaving] = useState<Leaving[]>([]);
  if (held.showing !== showing) {
    const before = held.showing;
    if (before.key === showing.key) {
      setHeld({ ...held, showing });
    } else {
      const passing = handover(kindOf(before), kindOf(showing), before.kind === 'set' && before.key === logged, still);
      setLeaving([...leaving, { ...held, out: passing }]);
      setHeld({ id: held.id + 1, showing, into: passing, after: before });
    }
  }

  const first = leaving[0];
  useEffect(() => {
    if (!first) return;
    const timer = setTimeout(() => setLeaving((all) => all.filter((s) => s !== first)), first.out.gone + 60);
    return () => clearTimeout(timer);
  }, [first]);

  const common = { fit, dark, accent };
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}>
      {/* In one list, so a scene that starts to leave is still the same one. */}
      {[...leaving, { ...held, out: null }].map((scene) => (
        <Scene key={scene.id} {...scene} {...common} />
      ))}
      {fit.x > BLEED * fit.k + 1 && <Sides fit={fit} page={page} />}
    </View>
  );
}

type SceneProps = Held & { out: Handover | null; fit: Fit; dark: boolean; accent: AccentId };

function Scene({ showing: s, into, after, out, ...common }: SceneProps) {
  const passing = { into, out, glow: s.glow, ...common };
  if (s.kind === 'rest') {
    const lift = after?.kind === 'set' && isLift(after.look) ? after : null;
    const from = lift && isLift(lift.look) ? lift.look : null;
    const lower = lift && from && standsLower(from, lift.figures, common.dark) ? LOWER : 0;
    return <RestScene {...passing} from={from} lower={lower} endsAt={s.endsAt} total={s.total} />;
  }
  if (s.kind === 'end') {
    return (
      <FigureScene
        {...passing}
        look="front"
        figures={s.figures}
        word={s.word}
        by={0}
        known
        clock={false}
        roomy={false}
        typing={false}
        lighting="end"
      />
    );
  }
  if (s.kind === 'empty') {
    return (
      <FigureScene
        {...passing}
        look="front"
        figures=""
        word=""
        by={0}
        known
        clock={false}
        roomy={false}
        typing={false}
        lighting="set"
      />
    );
  }
  const number = { figures: s.figures, word: s.word, by: s.by, known: s.known };
  if (isLift(s.look)) {
    return (
      <LiftScene
        {...common}
        {...number}
        into={into}
        out={out}
        lift={s.look}
        plates={s.plates}
        unit={s.unit}
        changing={s.changing}
        typing={s.typing}
      />
    );
  }
  return (
    <FigureScene
      {...passing}
      {...number}
      look={s.look}
      // Its own figures while it's typed; else a clock.
      clock={s.hold !== null && s.typing === null}
      roomy={s.changing || s.typing === 'weight'}
      typing={s.typing !== null}
      lighting={s.hold ?? 'set'}
    />
  );
}

/** Where the sides start to fade and where they've done so, on the stage: under the number, which has the whole width. */
const FADES = [280, 330];

/** On a screen wider than the pictures, such as an open foldable's, they end in the page and not at an edge. */
function Sides({ fit, page }: { fit: Fit; page: string }) {
  const [top, foot] = FADES.map((y) => Math.round(fit.y + y * fit.k));
  const bare = fit.x - BLEED * fit.k;
  const width = bare + 44 * fit.k;
  const height = foot - top;
  const stops = `${page}, ${page} ${Math.round((bare / width) * 100)}%, ${page}00`;
  return (['left', 'right'] as const).map((side) => {
    const [edge, inward] = side === 'left' ? [0, 'right'] : [width, 'left'];
    const round = `radial-gradient(${width}px ${height}px at ${edge}px ${height}px, ${stops})`;
    return (
      <Fragment key={side}>
        <View style={[styles.side, { [side]: 0, width, top, height, experimental_backgroundImage: round }]} />
        <View
          style={[
            styles.side,
            { [side]: 0, width, top: foot, bottom: 0, experimental_backgroundImage: `linear-gradient(to ${inward}, ${stops})` },
          ]}
        />
      </Fragment>
    );
  });
}

const styles = StyleSheet.create({ side: { position: 'absolute' } });
