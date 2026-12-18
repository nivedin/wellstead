import * as Speak from 'expo-speech';
import { ExpoSpeechRecognitionModule as Speech } from 'expo-speech-recognition';
import { Platform } from 'react-native';

import type { Listening } from './voice-listen';
import { quietDetector } from './voice-quiet';

/**
 * See voice-listen.ts. Android 13 and later, through Android System Intelligence, Google's offline
 * recognizer: before 13 it can't listen without a beep each time it starts, and without that app it
 * would send what's said to Google.
 */
const SERVICE = 'com.google.android.as';
const LANG = 'en-US';

/** Whether a language the recognizer lists is the one it's asked to hear. */
const isLang = (locale: string) => locale.replace('_', '-').toLowerCase() === LANG.toLowerCase();

/** Asks Android for the offline model, in its own dialog: true once it's there. Android 13 only opens the dialog. */
async function downloadModel(): Promise<boolean> {
  try {
    const { status } = await Speech.androidTriggerOfflineModelDownload({ locale: LANG });
    return status === 'download_success';
  } catch {
    return false;
  }
}

/** Whether a missing model was asked for in this run, so a refused download isn't asked again at every start. */
let modelAsked = false;
/**
 * That download while it runs. Android's dialog for it sends the app behind, which stops listening; on coming back,
 * listening waits for it.
 */
let modelDownload: Promise<boolean> | null = null;

export async function voiceAvailable(): Promise<boolean> {
  return (
    typeof Platform.Version === 'number' &&
    Platform.Version >= 33 &&
    Speech.supportsOnDeviceRecognition() &&
    Speech.getSpeechRecognitionServices().includes(SERVICE)
  );
}

export async function prepareVoice(): Promise<boolean | 'denied'> {
  if (!(await voiceAvailable())) return false;
  const permission = await Speech.requestPermissionsAsync();
  if (!permission.granted) return permission.canAskAgain ? false : 'denied';
  // Asked of the phone's on-device recognizer, the one `listen` uses, and for its very language: another English
  // model, such as the phone's own English (India), doesn't hear en-US.
  const { installedLocales } = await Speech.getSupportedLocales({}).catch(() => ({ installedLocales: [] }));
  if (installedLocales.some(isLang)) return true;
  // Android shows its own dialog for the download; it can finish later, and then turning it on works.
  return downloadModel();
}

export function listen(on: Listening): () => void {
  let wanted = true;
  // Android's loudness runs from -2 to 10; speech is a few steps over the room.
  const level = quietDetector(3, { speech: on.speech, quiet: on.quiet, level: on.level });
  let restart: ReturnType<typeof setTimeout> | undefined;
  // While a missing model downloads, an ended session doesn't start again: it starts once the model is there.
  let downloading = false;
  const start = () =>
    Speech.start({
      lang: LANG,
      continuous: true,
      interimResults: true,
      requiresOnDeviceRecognition: true,
      // Punctuation is formatting for quality, which Android says costs time; the commands don't need it.
      addsPunctuation: false,
      androidRecognitionServicePackage: SERVICE,
      volumeChangeEventOptions: { enabled: true, intervalMillis: 50 },
      contextualStrings: ['log', 'just log', 'skip', 'skip rest', 'next exercise', 'undo', 'RPE', 'kg', 'kilos', 'reps'],
    });
  // Starts now, or once a missing model's download is done.
  const begin = () => {
    const download = modelDownload;
    if (!download) return start();
    downloading = true;
    download.then((ready) => {
      downloading = false;
      if (!wanted) return;
      if (ready) start();
      else {
        wanted = false;
        on.stopped();
      }
    });
  };
  const subscriptions = [
    Speech.addListener('result', (event) => {
      // Not what the phone itself says back.
      if (speaking || Date.now() < deafUntil) return;
      const text = event.results[0]?.transcript?.trim();
      if (text) on.heard(text, event.isFinal);
    }),
    Speech.addListener('volumechange', (event) => level(event.value, Date.now())),
    // It stops by itself now and then, after a long silence or an error: it starts again while wanted.
    Speech.addListener('end', () => {
      if (wanted && !downloading) restart = setTimeout(start, 500);
    }),
    Speech.addListener('error', (event) => {
      // The model isn't on the phone, or went: Android asks to download it, and then this listens.
      if (event.error === 'language-not-supported' && !modelAsked) {
        modelAsked = true;
        // Asked once the session that failed has let go of the recognizer: asked while it closes, Android refuses.
        modelDownload = new Promise((resolve) => setTimeout(resolve, 1000))
          .then(downloadModel)
          .finally(() => {
            modelDownload = null;
          });
        begin();
        return;
      }
      if (event.error === 'not-allowed' || event.error === 'language-not-supported' || event.error === 'audio-capture') {
        wanted = false;
        on.stopped();
      }
    }),
  ];
  begin();
  return () => {
    wanted = false;
    clearTimeout(restart);
    subscriptions.forEach((s) => s.remove());
    Speech.abort();
  };
}

let speaking = false;
/** A moment past the read-back, for the room's echo of it. */
let deafUntil = 0;

export function speakBack(text: string): void {
  const over = () => {
    speaking = false;
    deafUntil = Date.now() + 300;
  };
  speaking = true;
  Speak.speak(text, { language: LANG, onDone: over, onStopped: over, onError: over });
}
