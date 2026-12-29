import { createPicture, type SkPicture } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import { useFrameCallback, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { onReturn } from '@/lib/in-front';
import { say } from '@/lib/onboarding/counter';
import type { Place, Turned } from '@/lib/onboarding/pieces';
import { answer, beat, letGo, newRun, pull, putOn, restate, tick, turnPage, turnTo, type Dial, type Run, type Show } from '@/lib/onboarding/run';

import { drawCounter, drawMarks, wordsFont, type Stand } from './figures';
import { paint, type Drawing } from './stage/pieces-view';

/** What a page's words fade by: which page goes and which comes, how far through that is, and how much of the first was there. */
export type Words = {
  from: SharedValue<Place>;
  to: SharedValue<Place>;
  p: SharedValue<number>;
  base: SharedValue<number>;
};

/** A finger across the page: how far it has taken the next one, and once it's gone, whether it was far enough. */
export type Finger = { p: number; lets: boolean | null };

/** What the pages hear of what moves. */
export type Heard =
  /** The first picture is on the screen. */
  | { what: 'shown' }
  /** Everything has come to rest, on this page. */
  | { what: 'settled'; on: Place; turn: number }
  /** A hand turned something on to another mark; and it came to rest on this one. */
  | { what: 'mark' | 'rest'; dial: Dial; at: number };

/** A frame that comes later than this is taken for so long: what moves waits for it. */
const LONGEST = 48;
const FRAME = 16;
/** A picture is on the screen so many frames after it's drawn. */
const SEEN = 4;
/** Marks that go by nearer together than this, in ms, are felt as one: they'd run into each other. */
const FELT = 40;
const nothing = createPicture(() => {});

type Begins = { show: Show; turned: Turned };

/** Runs everything that moves on the pages, on the animation thread. They open on `first`. */
export function useRun(first: Begins, stand: Stand, width: number, heard: (heard: Heard) => void) {
  const still = useReducedMotion();
  const run = useSharedValue<Run | null>(null);
  const drawing = useSharedValue<Drawing | null>(null);
  const finger = useSharedValue<Finger>({ p: 0, lets: null });
  const from = useSharedValue<Place>(first.show.place);
  const to = useSharedValue<Place>(first.show.place);
  const p = useSharedValue(1);
  const base = useSharedValue(1);
  const words: Words = useMemo(() => ({ from, to, p, base }), [from, to, p, base]);
  const number = useSharedValue<SkPicture>(nothing);
  const weight = useSharedValue<SkPicture>(nothing);
  const height = useSharedValue<SkPicture>(nothing);
  /** They're to be drawn again whether anything moved or not: the pieces, and the numbers. */
  const again = useSharedValue(true);
  const anew = useSharedValue(true);
  /** What was last drawn on, how long ago, and how many frames ago the first was. */
  const last = useSharedValue({ on: -1, ago: 0, seen: 0 });
  /** The mark that's under it on the page they're on. */
  const marked = useSharedValue(NaN);
  /** iOS puts nothing on the screen while the app's behind something of its own, and would all at once after. */
  const awake = useSharedValue(true);
  const beside = useMemo(() => wordsFont(stand.text), [stand.text]);

  /** How many times they've gone on to a page, here and there: what's heard of one they've left since is late. */
  const turnsRef = useRef(0);
  const turns = useSharedValue(0);
  /** When that last was, and when a mark was last felt. */
  const wentRef = useRef(0);
  const feltRef = useRef(0);

  const heardRef = useRef(heard);
  useEffect(() => {
    heardRef.current = heard;
  });
  const tell = useCallback((what: Heard) => {
    if (what.what === 'settled' && what.turn !== turnsRef.current) return;
    if (what.what === 'mark' && Date.now() - feltRef.current > FELT) {
      feltRef.current = Date.now();
      Haptics.selectionAsync();
    }
    heardRef.current(what);
  }, []);

  // Once: from there on it's told what changes.
  const begin = useEffectEvent(() => {
    const { show, turned } = first;
    scheduleOnUI(() => {
      const made = newRun(show, turned, still);
      say(made.counter, show.figure.text, true);
      run.set(made);
    });
  });
  useEffect(() => begin(), []);
  useEffect(() => {
    scheduleOnUI(() => {
      const now = run.get();
      if (now) now.still = still;
    });
  }, [still, run]);
  useEffect(() => {
    anew.set(true);
  }, [stand, width, anew]);
  useEffect(() => {
    if (process.env.EXPO_OS === 'android') {
      return onReturn(() => {
        again.set(true);
        anew.set(true);
      });
    }
    const changes = AppState.addEventListener('change', (state) => awake.set(state === 'active'));
    return () => changes.remove();
  }, [awake, again, anew]);

  useFrameCallback(({ timeSincePreviousFrame }) => {
    const now = run.get();
    if (!now) return;
    const ms = Math.min(LONGEST, timeSincePreviousFrame ?? FRAME);
    if (now.held) {
      const { p: far, lets } = finger.get();
      if (lets === null) pull(now, far);
      else letGo(now, lets);
    }
    const told = tick(now, ms);
    if (told.words) {
      p.set(now.changing ? now.p : 1);
      if (!now.changing) {
        from.set(now.show.place);
        to.set(now.show.place);
      }
    }

    const given = drawing.get();
    const was = last.get();
    was.ago += ms;
    if (given && given.context !== was.on) {
      was.on = given.context;
      again.set(true);
    }
    if (given && awake.get() && (told.pieces || again.get())) {
      const rests = !now.changing && !now.move.on;
      // One that's left out is drawn with the next, and where they come to rest always is.
      const due = rests || (given.chip && was.ago > given.gap);
      again.set(!due);
      if (due) {
        paint(given, now, Math.random());
        was.ago = 0;
        was.seen = Math.max(1, was.seen);
      }
    } else if (told.pieces) again.set(true);
    if (was.seen > 0 && was.seen < SEEN) {
      was.seen += 1;
      if (was.seen === SEEN) scheduleOnRN(tell, { what: 'shown' });
    }

    const renewed = anew.get();
    if (renewed) anew.set(false);
    if (told.number || renewed) number.set(drawCounter(now.counter, now.beside, stand, beside));
    const { place } = now.show;
    if (told.dial === 'weight' || (renewed && place === 'weight')) weight.set(drawMarks(now.show, now.turned, width));
    if (told.dial === 'height' || (renewed && place === 'height')) height.set(drawMarks(now.show, now.turned, width));

    const { dial } = now.show.figure;
    if (dial) {
      const at = Math.round(now.turned[dial]);
      if (at !== marked.get()) {
        marked.set(at);
        if (told.dial && told.byHand) scheduleOnRN(tell, { what: 'mark', dial, at });
      }
    }
    if (told.rested) scheduleOnRN(tell, { what: 'rest', dial: told.rested, at: now.turned[told.rested] });
    if (told.settled) scheduleOnRN(tell, { what: 'settled', on: place, turn: turns.get() });
  });

  /** Has something done to it on the animation thread, and draws what comes of that. */
  const act = (does: (now: Run) => void) =>
    scheduleOnUI(() => {
      'worklet';
      const now = run.get();
      if (!now) return;
      does(now);
      anew.set(true);
    });

  return {
    run,
    drawing,
    finger,
    words,
    number,
    marks: { weight, height },
    /** On to a page, where what's turned is on this. `held`, a finger takes it there. */
    go: (show: Show, turned: Turned, held = false) => {
      wentRef.current = Date.now();
      turnsRef.current += 1;
      act((now) => {
        'worklet';
        turns.set(turns.get() + 1);
        turnPage(now, show, held, turned);
        from.set(now.was.place);
        to.set(show.place);
        base.set(now.base);
        p.set(0);
      });
    },
    /** How long ago they went on to the page they're on, in ms. */
    since: () => Date.now() - wentRef.current,
    /** The page they're on with another answer: the pieces take so long to it, or no time at all. `put`, what's turned is there. */
    answer: (show: Show, takes: number, put?: Partial<Turned>, exact = false) =>
      act((now) => {
        'worklet';
        answer(now, show, takes, put);
        now.exact = exact;
      }),
    /** The same page, only with something else said. */
    restate: (show: Show) =>
      act((now) => {
        'worklet';
        restate(now, show);
      }),
    /** One of the dials is on this at once, or turns there by itself after `wait`. */
    putOn: (dial: Dial, at: number) =>
      act((now) => {
        'worklet';
        putOn(now, dial, at);
      }),
    turnTo: (dial: Dial, at: number, wait: number, takes: number) =>
      act((now) => {
        'worklet';
        turnTo(now, dial, at, wait, takes);
      }),
    beat: () =>
      act((now) => {
        'worklet';
        beat(now);
      }),
  };
}

export type Running = ReturnType<typeof useRun>;
