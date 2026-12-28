
import type { Db } from '../db/types';
import { ApiError, callAsAccount, requestSync } from './account';
import {
  checkPasted,
  checkProgram,
  checkReview,
  type PastedProgram,
  type PasteRequest,
  type Program,
  type ProgramRequest,
  type ReportRequest,
  type Review,
  type ReviewRequest,
} from './ai-protocol';
import { inFront, putAway } from './in-front';
import { checkPhoto, type PhotoProblem, type PhotoProgram, type PhotoRequest } from './photo-protocol';
import { checkWorkoutReview, type WorkoutReview, type WorkoutReviewRequest } from './workout-review-protocol';

/** Claude can take a minute to write a program. */
const AI_TIMEOUT = 150_000;

/**
 * What's asked before Claude first reads anything, and what Settings says of it. One answer stands for every feature. It
 * names Anthropic, as the App Store asks of an app whose data another company's AI reads (guideline 5.1.2). Nowhere
 * else does the app say whose AI it is.
 */
export const aiReads =
  'Anthropic’s AI reads your workouts, your exercises, and any text or photo you give it. Never your name or email.';

/**
 * Asks as `callAsAccount` does, and once more when the app was put away meanwhile and no answer came: iOS cuts a
 * request off then. The server counts the same one once.
 */
async function askAi(path: string, request: unknown): Promise<unknown> {
  const away = putAway();
  try {
    return await callAsAccount<unknown>(path, request, AI_TIMEOUT);
  } catch (error) {
    if (error instanceof ApiError || !away.was()) throw error;
    await inFront();
    return await callAsAccount<unknown>(path, request, AI_TIMEOUT);
  } finally {
    away.done();
  }
}

/** A program from the server; throws as `callAsAccount` does, and when what came back isn't one. */
export async function requestProgram(request: ProgramRequest): Promise<Program> {
  const program = checkProgram(await askAi('/ai/program', request), request);
  if (!program) throw new Error('Not a program');
  return program;
}

/** The week's changes from the server, checked again here; throws as `requestProgram` does. */
export async function requestReview(request: ReviewRequest): Promise<Review> {
  const review = checkReview(await askAi('/ai/review', request), request);
  if (!review) throw new Error('Not a review');
  return review;
}

/** A pasted program in the app's form from the server, checked again here; throws as `requestProgram` does. */
export async function requestPasted(request: PasteRequest): Promise<PastedProgram> {
  const pasted = checkPasted(await askAi('/ai/paste', request), request);
  if (!pasted?.workouts.length) throw new Error('Not a program');
  return pasted;
}

/** The workouts in a photo, checked again here, or why there are none; throws as `requestProgram` does. */
export async function requestPhoto(request: PhotoRequest): Promise<PhotoProgram | PhotoProblem> {
  try {
    const read = checkPhoto(await askAi('/ai/photo', request), request);
    if (!read) throw new Error('Not a workout');
    return read;
  } catch (error) {
    if (error instanceof ApiError && (error.code === 'unreadable' || error.code === 'not_program')) return error.code;
    throw error;
  }
}

/** A review of one workout, checked again here; throws as `requestProgram` does. */
export async function requestWorkoutReview(request: WorkoutReviewRequest): Promise<WorkoutReview> {
  const review = checkWorkoutReview(await askAi('/ai/workout', request), request);
  if (!review) throw new Error('Not a review');
  return review;
}

/** Sends an answer someone reported, as the app showed it; throws as `callAsAccount` does. */
export async function reportAnswer(report: ReportRequest): Promise<void> {
  await callAsAccount<null>('/ai/report', report);
}

/** What the app says when Claude is turned off for this account. */
export const aiOff = 'AI is turned off for this account.';

/** What it says when no answer came: the server said it has none, which isn't counted, or nothing came back at all. */
export const aiFailed = {
  answered: 'The AI had a problem. This try didn’t count.',
  silent: 'No answer came back. Check your internet.',
};
export type AiFailure = keyof typeof aiFailed;

/**
 * Which of those an error is. Null when this phone was signed out from another: that's found out here, as syncing does,
 * and the page then asks to sign in.
 */
export async function aiFailure(db: Db, error: unknown): Promise<AiFailure | null> {
  if (!(error instanceof ApiError)) return 'silent';
  if (error.status !== 401) return 'answered';
  await requestSync(db);
  return null;
}

/** Whether the server refused because Claude is turned off for this account. */
export const aiBlocked = (error: unknown): boolean => error instanceof ApiError && error.code === 'blocked';
