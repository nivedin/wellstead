import { File, Paths } from 'expo-file-system';
import * as Notifications from 'expo-notifications';

import { short } from '@/components/tabs/prints';
import { smallOf } from '@/components/widgets/notes';
import { noteFile } from '@/components/widgets/pictures';
import { accents, type AccentId } from '@/constants/accents';

import type { Note } from './shown';

type Request = Notifications.NotificationRequestInput;
/** A notification to come, and what it opens to. */
export type Reminder = Request & { note?: Note };

/** What a reminder shows: small beside its words, and all of it once it's opened. */
async function pictureOf(note: Note, accent: AccentId) {
  try {
    return { file: await noteFile(note, accent), small: smallOf(note) };
  } catch (error) {
    // Without one there's still all the words say.
    console.warn('Could not draw a picture for a reminder', error);
  }
}
type Picture = Awaited<ReturnType<typeof pictureOf>>;

const withData = (request: Request, data: Record<string, unknown>): Request => ({
  ...request,
  content: { ...request.content, data: { ...request.content.data, ...data } },
});

/** For Android, whose `RemindersReceiver.kt` in modules/home-widgets puts the picture there as the reminder comes. */
const forAndroid = (request: Request, picture: Picture): Request =>
  picture ? withData(request, { picture: picture.file.name, small: picture.small }) : request;

/** What tells whether a reminder that's set is still as it would be set now. A widget that changes one takes it off. */
const markOf = (request: Request, picture: Picture) => short(JSON.stringify([request, picture?.file.name, picture?.small]));

function forIPhone(request: Request, picture: Picture): Request {
  const marked = withData(request, { mark: markOf(request, picture) });
  if (!picture) return marked;
  // The phone takes the file it's given, and keeps two that are the same as one, which goes with the first of them:
  // no two are, with this after its end, where no one looks.
  const own = new File(Paths.cache, `${request.identifier}.jpg`);
  picture.file.copySync(own, { overwrite: true });
  own.writeSync(`${request.identifier} ${Date.now()}`, { append: true });
  const attachments = [{ identifier: 'picture', url: own.uri, type: null, thumbnailClipArea: picture.small }];
  return { ...marked, content: { ...marked.content, attachments } };
}

/**
 * Sets reminders in place of the ones there are whose names begin with `prefix`. Their pictures are drawn before any of
 * those go, so an app that's shut meanwhile has the old ones still.
 */
export async function replaceReminders(prefix: string, reminders: Reminder[], accent: AccentId): Promise<void> {
  const wanted: { request: Request; picture: Picture }[] = [];
  // The colour is Android's, behind the app's mark.
  const color = accents[accent].dark;
  for (const { note, ...request } of reminders)
    wanted.push({
      request: { ...request, content: { ...request.content, color } },
      picture: note && (await pictureOf(note, accent)),
    });

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const marks = new Map(
    scheduled.filter(({ identifier }) => identifier.startsWith(prefix)).map(({ identifier, content }) => [identifier, content.data?.mark]),
  );
  const names = new Set(wanted.map(({ request }) => request.identifier));
  await Promise.all([...marks.keys()].filter((name) => !names.has(name)).map(Notifications.cancelScheduledNotificationAsync));
  // One set again takes the place of the one by its name. Taken back first, an iPhone would keep the old one's picture for
  // good. Android sets them all: stopping an app there loses its alarms, not what they were for.
  const requests =
    process.env.EXPO_OS === 'ios'
      ? wanted
          .filter(({ request, picture }) => marks.get(request.identifier!) !== markOf(request, picture))
          .map(({ request, picture }) => forIPhone(request, picture))
      : wanted.map(({ request, picture }) => forAndroid(request, picture));
  await Promise.all(requests.map((request) => Notifications.scheduleNotificationAsync(request)));
}
