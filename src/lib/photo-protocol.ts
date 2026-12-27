/**
 * From a Photo: what the phone and the server exchange to turn a picture of a workout, on a gym's board or a page,
 * into the app's form. Claude copies what's written, as for a pasted program, and says where each line of it is.
 */
import type { Unit } from '../db/enums';
import {
  checkCopied,
  isAiExercise,
  isObject,
  isText,
  isWhole,
  MAX_EXERCISES,
  oneOf,
  type AiExercise,
  type PastedExercise,
  type PastedProgram,
  type PastedSet,
} from './ai-protocol';

/** The longest side a photo is sent at, in pixels: read as it is, never made smaller, so places in it stay where they are. */
export const PHOTO_SIDE = 1800;
/** The most of a photo that's sent, as base64. */
const PHOTO_LENGTH = 4 * 1024 * 1024;
/** The most the server reads of a photo's request. */
export const PHOTO_BYTES = PHOTO_LENGTH + 64 * 1024;

export type PhotoRequest = {
  /** A JPEG, in base64. */
  photo: string;
  width: number;
  height: number;
  /** The unit a weight written without one is in. */
  unit: Unit;
  /** The whole library, for matching. */
  exercises: AiExercise[];
};

/** Part of a photo, each number a share of its width or height, from 0 to 1. */
export type Box = { x: number; y: number; width: number; height: number };

export const unsureKinds = ['sets', 'reps', 'weight', 'exercise'] as const;
/** What can't be made out for certain: `other` is what it might be instead, a weight in kg, an exercise by its place. */
export type Unsure = { what: (typeof unsureKinds)[number]; other: number; box: Box | null };

export type PhotoExercise = PastedExercise & { box: Box | null; unsure: Unsure | null };
export type PhotoWorkout = { name: string; exercises: PhotoExercise[]; box: Box | null };
export type PhotoProgram = Omit<PastedProgram, 'workouts'> & { workouts: PhotoWorkout[] };

/** Why nothing came of a photo: it's too blurred, dark or far away, or there's no workout in it. */
export const photoProblems = ['unreadable', 'not_program'] as const;
export type PhotoProblem = (typeof photoProblems)[number];

/** Whether the server takes `body` as a photo of a program. A JPEG's first bytes are always the same. */
export function isPhotoRequest(body: unknown): body is PhotoRequest {
  return (
    isObject(body) &&
    isText(body.photo, PHOTO_LENGTH) &&
    body.photo.startsWith('/9j/') &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(body.photo) &&
    isWhole(body.width, 1, PHOTO_SIDE) &&
    isWhole(body.height, 1, PHOTO_SIDE) &&
    (body.unit === 'kg' || body.unit === 'lb') &&
    Array.isArray(body.exercises) &&
    body.exercises.length > 0 &&
    body.exercises.length <= MAX_EXERCISES &&
    body.exercises.every(isAiExercise)
  );
}

const LB = 0.45359237;
const share = (n: number) => Math.min(1, Math.max(0, Math.round(n * 10_000) / 10_000));

/** Where something is: corners in the photo's pixels as Claude writes them, or a `Box` as the server sends it on. */
function checkBox(v: unknown, { width, height }: Pick<PhotoRequest, 'width' | 'height'>): Box | null {
  let edges: unknown[];
  if (Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number')) {
    edges = [v[0] / width, v[1] / height, v[2] / width, v[3] / height];
  } else if (isObject(v)) {
    edges = [v.x, v.y, Number(v.x) + Number(v.width), Number(v.y) + Number(v.height)];
  } else {
    return null;
  }
  if (!edges.every((n): n is number => typeof n === 'number' && Number.isFinite(n))) return null;
  const [x1, y1, x2, y2] = edges.map(share);
  // Too small to be a line of writing.
  if (x2 - x1 < 0.01 || y2 - y1 < 0.004) return null;
  return { x: x1, y: y1, width: share(x2 - x1), height: share(y2 - y1) };
}

/** Its sets that aren't warm-ups, all with the same of `what`: what a doubt can be about. */
const alike = (sets: PastedSet[], what: 'reps' | 'weight_kg') => {
  const working = sets.filter((s) => s.tag !== 'warmup');
  const value = working[0]?.[what] ?? null;
  return working.every((s) => s[what] === value) ? value : null;
};

function checkUnsure(v: unknown, exercise: PastedExercise, request: PhotoRequest): Unsure | null {
  if (!isObject(v) || !oneOf(unsureKinds, v.what) || typeof v.other !== 'number') return null;
  const box = checkBox(v.box, request);
  const { what } = v;
  if (what === 'exercise') {
    const other = isWhole(v.other, 0, request.exercises.length - 1) ? v.other : null;
    return other === null || exercise.exercise === null || other === exercise.exercise ? null : { what, other, box };
  }
  if (what === 'weight') {
    // As Claude wrote it, in the unit beside it; or on its way through the phone, already in kg.
    const kg = v.unit === undefined ? v.other : (v.unit ?? request.unit) === 'lb' ? v.other * LB : v.other;
    const other = Math.round(kg * 100) / 100;
    const now = alike(exercise.sets, 'weight_kg');
    return now === null || other <= 0 || other >= 1000 || other === now ? null : { what, other, box };
  }
  if (!isWhole(v.other, 1, what === 'sets' ? 12 : 100)) return null;
  const now = what === 'reps' ? alike(exercise.sets, 'reps') : exercise.sets.filter((s) => s.tag !== 'warmup').length;
  return now === null || now === v.other ? null : { what, other: v.other, box };
}

/**
 * Claude's answer as the workouts in the photo, or why there are none; null when it isn't an answer. What it says of
 * places and doubts is dropped where it makes no sense, never the workout with it.
 */
export function checkPhoto(value: unknown, request: PhotoRequest): PhotoProgram | PhotoProblem | null {
  if (isObject(value) && oneOf(photoProblems, value.problem)) return value.problem;
  const program = checkCopied(value, request, {
    exercise: (exercise, written): PhotoExercise => ({
      ...exercise,
      box: checkBox(written.box, request),
      unsure: checkUnsure(written.unsure, exercise, request),
    }),
    workout: (workout, written): PhotoWorkout => ({ ...workout, box: checkBox(written.box, request) }),
  });
  return program && program.workouts.length === 0 ? 'not_program' : program;
}

/** The exercise with its doubt settled the other way: Claude's second reading in place of its first. */
export function readOtherwise(exercise: PhotoExercise): PhotoExercise {
  const { unsure } = exercise;
  if (!unsure) return exercise;
  const { what, other } = unsure;
  if (what === 'exercise') return { ...exercise, exercise: other };
  if (what === 'sets') {
    const warmups = exercise.sets.filter((s) => s.tag === 'warmup');
    const working = exercise.sets.filter((s) => s.tag !== 'warmup');
    const sets = Array.from({ length: other }, (_, i) => working[i] ?? working[working.length - 1]);
    return { ...exercise, sets: [...warmups, ...sets] };
  }
  const change = what === 'reps' ? { reps: other, reps_high: null } : { weight_kg: other };
  return { ...exercise, sets: exercise.sets.map((s) => (s.tag === 'warmup' ? s : { ...s, ...change })) };
}
