import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useRef } from 'react';
import { AppState } from 'react-native';

import { readModel } from '@/components/body/body-model';
import type { Live, LiveView, Seen } from '@/components/one/studio/live';
import type { Shoot } from '@/components/one/studio/shoot';
import type { Exercise } from '@/db/types';
import { isThere, whileThere } from '@/lib/gl';
import { inFront } from '@/lib/in-front';
import { useNear } from '@/lib/use-near';

const ANDROID = process.env.EXPO_OS === 'android';
/** How long its shaders are given to be made before they're asked after, in ms: that waits for them, and so would a finger. */
const MADE = 120;

/** The rows the picture goes into the page over, from its foot up, of a picture this high. */
const FADES = { of: 498, rows: [0, 46, 470, 496] } as const;

/** All that a lifter is made with, read once. */
const read = () =>
  Promise.all([
    import('@/components/one/studio/live'),
    import('@/components/one/studio/shoot'),
    import('@/components/one/studio/ink'),
    readModel(),
  ]);

type Done = Pick<Exercise, 'name' | 'muscle'>;
/** What a lifter was made doing, and what gives another lift for them to go on to, made the first time it's asked for. */
export type Made = { doing: Done; shootOf: (exercise: Done) => Shoot | null };

type Props = {
  exercise: Done;
  /** How high its picture is. It doesn't change once it's there. */
  height: number;
  /** Where the picture goes into the page, and what's kept clear in it, other than on an exercise's own page. */
  view?: Omit<LiveView, 'height'>;
  /** Where it's seen from at first, other than its clip's own first view. */
  seen?: Seen;
  /** Whether what a cable and a pull-up bar hang from is there. */
  posts?: boolean;
  /** Told of what draws it each time that's made, and with null once it's let go of. */
  onLive: (live: Live | null, made?: Made) => void;
  /** This phone can't draw it. */
  onFail: () => void;
};

/**
 * What our lifter does a rep on. On Android that goes with the page once it's out of sight, and it's all made again when
 * it's back; and a page that's a few behind the one in front lets go of it anywhere.
 */
export function LiveLifter({ exercise, height, view, seen, posts = true, onLive, onFail }: Props) {
  const focused = useIsFocused();
  const near = useNear(focused);
  const live = useRef<Live | null>(null);
  const on = useRef<ExpoWebGLRenderingContext | null>(null);
  /** Goes up as one is begun or let go of: one that's still being made by then isn't wanted any more. */
  const turn = useRef(0);
  const tell = useRef({ onLive, onFail });
  useEffect(() => {
    tell.current = { onLive, onFail };
  }, [onLive, onFail]);

  const end = () => {
    turn.current += 1;
    if (!live.current) return;
    live.current.dispose();
    live.current = null;
    tell.current.onLive(null);
  };

  const make = async (gl: ExpoWebGLRenderingContext) => {
    end();
    on.current = gl;
    const mine = turn.current;
    const wanted = () => turn.current === mine && isThere(gl);
    try {
      const [{ createLive }, { shootOf }, { printInk }, model] = await read();
      await inFront();
      if (!wanted()) return;
      const shoots = new Map<string, Shoot | null>();
      const lift = (own: Done) => {
        if (!shoots.has(own.name)) shoots.set(own.name, shootOf(own, { posts }));
        return shoots.get(own.name)!;
      };
      const next = whileThere(gl, () => {
        const shoot = lift(exercise);
        const { of, rows } = FADES;
        const [a, b, c, d] = rows.map((row) => (row * height) / of);
        return shoot && createLive(gl, model, printInk(), shoot, { fade: [a, b, c, d], ...view, height }, seen);
      });
      if (!next) return;
      // Has its shaders made while the page goes on.
      gl.endFrameEXP();
      await new Promise((resolve) => setTimeout(resolve, MADE));
      await inFront();
      if (!wanted() || next.ready() !== null) {
        const failed = wanted();
        next.dispose();
        if (failed) tell.current.onFail();
        return;
      }
      live.current = next;
      tell.current.onLive(next, { doing: exercise, shootOf: lift });
    } catch {
      // The page goes on without its picture.
      if (turn.current === mine) tell.current.onFail();
    }
  };

  // Begins to read what it's made with while the page is on its way in.
  useEffect(() => {
    read().catch(() => {});
  }, []);

  const leave = useEffectEvent(end);
  const back = useEffectEvent(() => {
    // A page that was only covered in part has lost nothing.
    if (!live.current && on.current && isThere(on.current)) make(on.current);
  });
  useEffect(() => {
    if (!ANDROID) return;
    if (focused) back();
    else leave();
  }, [focused]);
  useEffect(() => {
    if (!near) leave();
  }, [near]);
  useEffect(() => {
    const change = AppState.addEventListener('change', (state) => {
      if (state === 'active') live.current?.draw();
    });
    return () => {
      change.remove();
      leave();
    };
  }, []);

  if (!near) return null;
  return <GLView style={{ flex: 1 }} onContextCreate={make} />;
}
