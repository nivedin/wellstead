import { Fragment, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import type { AccentId } from '@/constants/accents';
import type { Unit } from '@/db/types';
import { handover, type Handover, type SceneKind } from '@/lib/one/handover';
import { barLeft, lowered, type Ends } from '@/lib/one/hot-bar';
import type { Order } from '@/lib/one/orders';
import { BLEED, isLift, type Fit, type Glow, type Look } from '@/lib/one/scenes';

import { DrawnScene, standsDown } from './drawn-scene';
import { FigureScene } from './figure-scene';
import { LiftScene, LOWER, standsLower } from './lift-scene';
import { RestScene } from './rest-scene';
import { usePrints, type Prints } from './studio/darkroom';

/** What the stage shows. Another `key` is another scene, which takes over from this one; the same one changes in place. */
export type Showing = { key: string; glow: Glow } & (
  | {
      kind: 'set';
      look: Exclude<Look, 'drawn'> | Order;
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

/** A scene, how it comes in, and where the one before left its bar. */
type Held = { id: number; showing: Showing; into: Handover | null; bar: Ends | null };
type Leaving = Held & { out: Handover };

/** The order of a scene that's drawn on the phone. */
const orderOf = (s: Showing): Order | null => (s.kind === 'set' && typeof s.look === 'object' ? s.look : null);

/** A scene that can be seen doing a rep is a lift; of a drawn one, `prints` is what's drawn. */
function kindOf(s: Showing, prints: Prints | null): SceneKind {
  if (s.kind === 'rest') return 'rest';
  return s.kind === 'set' && (typeof s.look === 'object' ? prints?.rep : isLift(s.look)) ? 'lift' : 'figure';
}

function barOf(s: Showing, prints: Prints | null, dark: boolean): Ends | null {
  if (s.kind !== 'set') return null;
  if (typeof s.look === 'object') {
    if (!prints?.barbell) return null;
    return lowered(prints.barbell.ends, standsDown(prints, s.look.exercise.name, s.figures));
  }
  return isLift(s.look) ? lowered(barLeft(s.look), standsLower(s.look, s.figures, dark) ? LOWER : 0) : null;
}

/** A scene that's gone is only taken down this much later, in ms: that takes a moment, and by then nothing moves. */
const TAKEN_DOWN = 1000;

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
  const [held, setHeld] = useState<Held>({ id: 0, showing, into: null, bar: null });
  const [leaving, setLeaving] = useState<Leaving[]>([]);
  const prints = usePrints(orderOf(held.showing));
  if (held.showing !== showing) {
    const before = held.showing;
    if (before.key === showing.key) {
      setHeld({ ...held, showing });
    } else {
      const done = before.kind === 'set' && before.key === logged;
      const passing = handover(kindOf(before, prints), kindOf(showing, null), done, still);
      setLeaving([...leaving, { ...held, out: passing }]);
      setHeld({ id: held.id + 1, showing, into: passing, bar: barOf(before, prints, dark) });
    }
  }

  const first = leaving[0];
  useEffect(() => {
    if (!first) return;
    const timer = setTimeout(() => setLeaving((all) => all.filter((s) => s !== first)), first.out.gone + TAKEN_DOWN);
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

function Scene({ showing: s, into, bar, out, ...common }: SceneProps) {
  const passing = { into, out, glow: s.glow, ...common };
  if (s.kind === 'rest') return <RestScene {...passing} from={bar} endsAt={s.endsAt} total={s.total} />;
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
  if (typeof s.look === 'object') {
    const { fit, accent } = common;
    const hand = { changing: s.changing, typing: s.typing };
    return <DrawnScene {...number} {...hand} order={s.look} fit={fit} accent={accent} into={into} out={out} />;
  }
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
