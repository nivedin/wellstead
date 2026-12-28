import type { Exercise } from '../db/types';
import type { KeptReview } from '../db/workout-review';

import { facingWorked, workedMuscles } from './muscle-progress';
import { exerciseGlow, glowOf, legs, lookOf, type Figure, type Glow } from './one/scenes';
import type { ExerciseWork } from './recommend';
import { formatDuration } from './units';
import { against, type BriefPart, type BriefSentence, type ReviewedExercise } from './workout-review-protocol';

/** How an exercise went against the last time: "+2.5 kg", "−5 reps", "Same". `better` is null with nothing to beat, or the same. */
export function liftChange(e: Pick<ReviewedExercise, 'kind' | 'unit' | 'sets' | 'before'>): { text: string; better: boolean | null } {
  const [last] = e.before;
  if (!last) return { text: 'First time', better: null };
  const { weight, reps, seconds } = against(e.sets, last.sets);
  const by = (n: number, text: string) => ({ text: `${n > 0 ? '+' : '−'}${text}`, better: n > 0 });
  if (e.kind === 'duration') return seconds === 0 ? { text: 'Same', better: null } : by(seconds, formatDuration(Math.abs(seconds)));
  if (weight !== 0) return by(weight, `${Math.abs(weight)} ${e.unit}`);
  if (reps !== 0) return by(reps, `${Math.abs(reps)} ${Math.abs(reps) === 1 ? 'rep' : 'reps'}`);
  return { text: 'Same', better: null };
}

/** A set's work in a word: its reps, or how long it was held. */
export const setAmount = (s: { reps: number | null; seconds: number | null }) =>
  s.reps === null && s.seconds !== null ? formatDuration(s.seconds) : String(s.reps ?? 0);

/** A word of the brief, in pieces where it changes from fact to not, and the sentence it's in. */
export type BriefWord = { pieces: BriefPart[]; sentence: number };

/** What comes after a number that must stay beside it. */
const UNIT = /^(?:kg|lb|kilos?|pounds?|reps?|sets?|seconds?|minutes?|min|weeks?|days?|bpm)\b/i;

/** The brief's words in order. A number and what it counts are one, so a line never ends between them. */
export function briefWords(sentences: BriefSentence[]): BriefWord[] {
  const words: BriefWord[] = [];
  for (const [sentence, { parts }] of sentences.entries()) {
    let fresh = true;
    for (const [i, { text, kind }] of parts.entries()) {
      // Pieces run together with a space, but for one that starts with its punctuation.
      if (i > 0 && !/^[,.;:!?)’%]/.test(text)) fresh = true;
      for (const token of text.trim().split(/\s+/)) {
        const last = words.at(-1);
        if (fresh && last?.sentence === sentence && UNIT.test(token) && /\d$/.test(wordText(last))) {
          last.pieces.push({ text: `\u00A0${token}`, kind });
        } else if (fresh || !last) {
          words.push({ pieces: [{ text: token, kind }], sentence });
        } else {
          last.pieces.push({ text: token, kind });
        }
        fresh = true;
      }
      fresh = false;
    }
  }
  return words;
}

export const wordText = (word: BriefWord) => word.pieces.map((p) => p.text).join('');

/** A review as its page shows it, each exercise by its name: what a report sends. */
export function shownReview({ review, exercises, from }: Pick<KeptReview, 'review' | 'exercises' | 'from'>) {
  const name = (i: number | null) => (i === null ? null : (exercises[i]?.name ?? null));
  const said = briefWords(review.sentences);
  return {
    sentences: review.sentences.map(({ exercise }, i) => ({
      text: said.filter((word) => word.sentence === i).map(wordText).join(' '),
      exercise: name(exercise),
    })),
    changes: review.changes.map(({ kind, exercise, to }, i) => ({ kind, exercise: name(exercise), from: from[i], to })),
  };
}

/** What the body shows for something: from which side, and what's lit on it. */
export type Shown = { figure: Figure; glow: Glow };

/** The body for one exercise, its muscles lit. */
export function showExercise({ name, muscle }: Pick<Exercise, 'name' | 'muscle'>): Shown {
  const look = lookOf({ name, muscle }, false);
  // The lifts with scenes of their own are seen on the body here, like the rest.
  const figure = look === 'bench' || look === 'plank' ? 'front' : look === 'row' ? 'back' : look;
  return { figure, glow: exerciseGlow({ name, muscle }) };
}

/** The body for the whole workout, from the side most of its work is on. */
export function showWorkout(work: ExerciseWork[]): Shown {
  const worked = workedMuscles(work);
  const behind = facingWorked(worked) > 0;
  const low = worked[0] !== undefined && legs.includes(worked[0].muscle);
  return { figure: low ? (behind ? 'legsback' : 'legs') : behind ? 'back' : 'front', glow: glowOf(worked) };
}

/** A change as it's offered: "Incline Press rest", "1:30" and "2:00"; "Lateral Raise", "3 sets" and "4 sets". */
export function changeWords(kind: 'rest' | 'sets', name: string, from: number | null, to: number) {
  if (kind === 'rest') return { title: `${name} rest`, from: from === null ? 'Off' : formatDuration(from), to: formatDuration(to) };
  const sets = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'}`;
  return { title: name, from: sets(from ?? 0), to: sets(to) };
}
