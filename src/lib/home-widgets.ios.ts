import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

import { thisWeek } from '@/widgets/this-week';
import { upNext } from '@/widgets/up-next';

import type { WidgetData } from './widget-data';
import { mergeSteps, widgetTimeline, type StepsReading } from './widget-timeline';

const START_KEY = 'widget-start-key';

/** The last steps read, kept apart so a write before they're read again leaves them be. */
const saved = new File(Paths.document, 'widget-steps.json');

let key: string | null = null;

function lastSteps(): StepsReading | null {
  try {
    return saved.exists ? (JSON.parse(saved.textSync()) as StepsReading) : null;
  } catch {
    return null;
  }
}

function keepSteps(steps: StepsReading | null): void {
  if (steps) {
    saved.create({ overwrite: true });
    saved.write(JSON.stringify(steps));
  } else if (saved.exists) {
    saved.delete();
  }
}

/**
 * Hands the widgets their next two weeks. They can't read the database themselves, and iOS only
 * redraws them at the times they're given.
 */
export function updateHomeWidgets(data: WidgetData): void {
  try {
    const now = Date.now();
    const last = lastSteps();
    const steps = mergeSteps(last, data.week, now);
    if (steps !== last) keepSteps(steps);
    const timeline = widgetTimeline(data, steps, now, widgetStartKey());
    upNext.updateTimeline(timeline.upNext);
    thisWeek.updateTimeline(timeline.thisWeek);
  } catch (error) {
    console.warn('Could not update the widgets', error);
  }
}

/** Only Android asks for anything once This Week is placed. */
export function isWeekWidgetPlaced(): boolean {
  return false;
}

/**
 * What Up Next adds to its link, and nothing else knows: `/start` takes no link without it. It's kept
 * in the Keychain and reaches the widget only through the App Group, which only this app and its
 * extension can read.
 */
export function widgetStartKey(): string {
  if (key) return key;
  const stored = SecureStore.getItem(START_KEY);
  if (stored) return (key = stored);
  const made = randomUUID();
  SecureStore.setItem(START_KEY, made, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  return (key = made);
}
