import { File, Paths } from 'expo-file-system';
import { after, type LiveActivity } from 'expo-widgets';
import { AppState } from 'react-native';

import { accents } from '@/constants/accents';
import { hex } from '@/constants/theme';
import { restActivity, type RestActivityProps } from '@/widgets/rest-activity';

/**
 * Rest as a Live Activity, on the Lock Screen and in the Dynamic Island: iOS's twin of Android's
 * notification. iOS counts it down itself, so it runs on with the app suspended. Without push it
 * can't be ended from the background: at its end it goes stale and reads "Rest over", and it goes
 * when the app next comes to the front.
 */

/** How long "Rest over" stays on the Lock Screen when rest ends while the app runs in the background. */
const OVER_FOR = 5 * 60 * 1000;

/** The one shown, and what it shows: ActivityKit can't hand the props back after a relaunch. */
type Shown = { activity: LiveActivity<RestActivityProps>; props: RestActivityProps };

const saved = new File(Paths.document, 'rest-activity.json');

/** On a dark card, as the Dynamic Island is: the accent's dark shade, on the dark theme's page and text. */
let colors = { accent: accents.burgundy.dark, background: hex.dark.background, text: hex.dark.text };
let shown: Shown | null = null;
/** One ended as "Rest over" in the background, still on the Lock Screen. */
let lingering: LiveActivity<RestActivityProps> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Each change takes its turn, so an end never overtakes the start or update before it. */
let queue: Promise<void> = Promise.resolve();

function inTurn(task: () => Promise<void> | void): void {
  // Live Activities may be off in Settings, or unavailable; the in-app rest bar still works.
  queue = queue.then(task).catch(() => {});
}

function remember(next: Shown | null): void {
  shown = next;
  try {
    if (next) {
      saved.create({ overwrite: true });
      saved.write(JSON.stringify({ id: next.activity.getId(), props: next.props }));
    } else if (saved.exists) {
      saved.delete();
    }
  } catch {
    // Only a relaunch needs it, and then the activity is ended rather than kept.
  }
}

/**
 * Whether it's still on screen. One swiped away, or ended by the system, can linger in ActivityKit's
 * list, where an update is accepted and does nothing; `getInstances()` lists only those still up.
 */
function isUp(activity: LiveActivity<RestActivityProps>): boolean {
  const id = activity.getId();
  return restActivity.getInstances().some((a) => a.getId() === id);
}

async function endNow(activity: LiveActivity<RestActivityProps>): Promise<void> {
  try {
    await activity.end('immediate');
  } catch {
    // Already gone: ended, or swiped away.
  }
}

async function dropLingering(): Promise<void> {
  if (lingering) await endNow(lingering);
  lingering = null;
}

/** Ends it at its end: at once with the app open, else as "Rest over" for a few minutes. */
function endAt(endsAt: number): void {
  clearTimeout(timer);
  timer = setTimeout(
    () =>
      inTurn(async () => {
        if (!shown || shown.props.endsAt > Date.now()) return;
        const { activity, props } = shown;
        remember(null);
        if (AppState.currentState === 'active') return endNow(activity);
        await activity.end(after(new Date(Date.now() + OVER_FOR)), { ...props, over: true });
        lingering = activity;
      }),
    Math.max(endsAt - Date.now(), 0),
  );
}

/**
 * Keeps the one still counting, as it was saved, and ends any other: those left from an earlier
 * run, and one whose rest ran out while the app was in the background.
 */
function tidy(): void {
  inTurn(async () => {
    const now = Date.now();
    await dropLingering();
    if (!shown) {
      try {
        if (saved.exists) {
          const last = JSON.parse(saved.textSync()) as { id: string; props: RestActivityProps };
          const activity = restActivity.getInstances().find((a) => a.getId() === last.id);
          if (activity && last.props.endsAt > now && !last.props.over) shown = { activity, props: last.props };
        }
      } catch {
        // Unreadable: whatever is up is ended below.
      }
    }
    if (shown && !isUp(shown.activity)) remember(null);
    if (shown && (shown.props.endsAt <= now || shown.props.over)) {
      const { activity } = shown;
      remember(null);
      await endNow(activity);
    }
    const keep = shown?.activity.getId();
    for (const activity of restActivity.getInstances()) {
      if (activity.getId() !== keep) await endNow(activity);
    }
    if (shown) endAt(shown.props.endsAt);
    else remember(null);
  });
}

tidy();
AppState.addEventListener('change', (state) => {
  if (state === 'active') tidy();
});

/** Counts down to `endsAt` on the Lock Screen, in place of any rest before it. */
export function showRestCountdown(endsAt: number): void {
  inTurn(async () => {
    const now = Date.now();
    if (endsAt <= now) return;
    const last = shown;
    // ±15 moves the end by whole seconds and keeps the start, as the rest bar does; a new rest starts now.
    const adjusted =
      last != null && last.props.endsAt > now && !last.props.over && (endsAt - last.props.endsAt) % 1000 === 0;
    const props: RestActivityProps = { startsAt: adjusted ? last.props.startsAt : now, endsAt, ...colors };
    const staleDate = new Date(endsAt);
    if (last && isUp(last.activity)) {
      try {
        await last.activity.update(props, staleDate);
        remember({ activity: last.activity, props });
        endAt(endsAt);
        return;
      } catch {
        // It ended just now: a new one takes its place.
      }
    }
    remember(null);
    await dropLingering();
    remember({ activity: restActivity.start(props, undefined, staleDate), props });
    endAt(endsAt);
  });
}

export function hideRestCountdown(): void {
  inTurn(async () => {
    clearTimeout(timer);
    remember(null);
    await dropLingering();
    for (const activity of restActivity.getInstances()) await endNow(activity);
  });
}

export function setRestCountdownColor(color: string): void {
  const accent = Object.values(accents).find((a) => a.light === color);
  colors = { ...colors, accent: accent?.dark ?? color };
  inTurn(async () => {
    if (!shown || shown.props.over || shown.props.endsAt <= Date.now() || !isUp(shown.activity)) return;
    const props = { ...shown.props, ...colors };
    await shown.activity.update(props, new Date(props.endsAt));
    remember({ activity: shown.activity, props });
  });
}
