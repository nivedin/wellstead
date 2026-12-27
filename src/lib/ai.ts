import type { TrainingGoal } from '@/db/types';

import { ApiError, callAsAccount } from './account';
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
 * As the server's told it. Until its next deploy it refuses the goal of losing fat, which it knows from then on: this
 * says strength, which has the same sets a week, and can go once that's out.
 */
const asTold = <T extends { goal: TrainingGoal }>(request: T): T =>
  request.goal === 'lean' ? { ...request, goal: 'strength' } : request;

/** A program from the server; throws as `callAsAccount` does, and when what came back isn't one. */
export async function requestProgram(request: ProgramRequest): Promise<Program> {
  const program = checkProgram(await callAsAccount<unknown>('/ai/program', asTold(request), AI_TIMEOUT), request);
  if (!program) throw new Error('Not a program');
  return program;
}

/** The week's changes from the server, checked again here; throws as `requestProgram` does. */
export async function requestReview(request: ReviewRequest): Promise<Review> {
  const review = checkReview(await callAsAccount<unknown>('/ai/review', asTold(request), AI_TIMEOUT), request);
  if (!review) throw new Error('Not a review');
  return review;
}

/** A pasted program in the app's form from the server, checked again here; throws as `requestProgram` does. */
export async function requestPasted(request: PasteRequest): Promise<PastedProgram> {
  const pasted = checkPasted(await callAsAccount<unknown>('/ai/paste', request, AI_TIMEOUT), request);
  if (!pasted?.workouts.length) throw new Error('Not a program');
  return pasted;
}

/** The workouts in a photo, checked again here, or why there are none; throws as `requestProgram` does. */
export async function requestPhoto(request: PhotoRequest): Promise<PhotoProgram | PhotoProblem> {
  try {
    const read = checkPhoto(await callAsAccount<unknown>('/ai/photo', request, AI_TIMEOUT), request);
    if (!read) throw new Error('Not a workout');
    return read;
  } catch (error) {
    if (error instanceof ApiError && (error.code === 'unreadable' || error.code === 'not_program')) return error.code;
    throw error;
  }
}

/** A review of one workout, checked again here; throws as `requestProgram` does. */
export async function requestWorkoutReview(request: WorkoutReviewRequest): Promise<WorkoutReview> {
  const review = checkWorkoutReview(await callAsAccount<unknown>('/ai/workout', request, AI_TIMEOUT), request);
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

/** Whether the server refused because Claude is turned off for this account. */
export const aiBlocked = (error: unknown): boolean => error instanceof ApiError && error.code === 'blocked';
