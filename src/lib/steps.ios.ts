import {
  AuthorizationRequestStatus,
  getRequestStatusForAuthorization,
  isHealthDataAvailable,
  queryStatisticsCollectionForQuantity,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';

import { addDays, startOfDay } from './days';

/** Where steps stand: readable, or waiting for permission. Apple Health is never missing on an iPhone. */
export type StepsAccess = 'connected' | 'disconnected' | 'install';

export const stepsSource = 'Apple Health';

/** An iPad has no Apple Health. */
export const hasStepsSource = () => isHealthDataAvailable();

const readSteps = { toRead: ['HKQuantityTypeIdentifierStepCount'] } as const;

/**
 * Null where this device has no Apple Health (an iPad). HealthKit hides whether reading was refused, only whether
 * it was asked, so once asked it counts as connected and a refusal reads as no steps.
 */
export async function getStepsAccess(): Promise<StepsAccess | null> {
  if (!isHealthDataAvailable()) return null;
  const status = await getRequestStatusForAuthorization(readSteps);
  return status === AuthorizationRequestStatus.unnecessary ? 'connected' : 'disconnected';
}

/** Asks for steps once; iOS never shows the prompt again, so after that access is changed in the Health app. */
export async function connectSteps(): Promise<boolean> {
  return requestAuthorization(readSteps);
}

/** Steps on each of the `days` days ending with `lastDay`, oldest first. */
export async function readStepsByDay(lastDay: number, days = 7): Promise<{ day: number; value: number }[]> {
  const firstDay = addDays(lastDay, -(days - 1));
  // HealthKit merges overlapping counts, such as an iPhone's and an Apple Watch's.
  const results = await queryStatisticsCollectionForQuantity(
    'HKQuantityTypeIdentifierStepCount',
    ['cumulativeSum'],
    new Date(firstDay),
    { day: 1 },
    { filter: { date: { startDate: new Date(firstDay), endDate: new Date(addDays(lastDay, 1)) } }, unit: 'count' },
  );
  const byDay = new Map(
    results.flatMap((r) => (r.startDate ? [[startOfDay(r.startDate.getTime()), r.sumQuantity?.quantity ?? 0]] : [])),
  );
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(firstDay, i);
    return { day, value: Math.round(byDay.get(day) ?? 0) };
  });
}

/** Steps are read only while the app runs on iPhone: there's nothing to ask for. */
export async function askBackgroundSteps(): Promise<void> {}
