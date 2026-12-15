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
  const { installedLocales } = await Speech.getSupportedLocales({ androidRecognitionServicePackage: SERVICE });
  if (installedLocales.some((locale) => locale.toLowerCase().startsWith('en'))) return true;
  // Android shows its own dialog for the download; it can finish later, and then turning it on works.
  try {
    const { status } = await Speech.androidTriggerOfflineModelDownload({ locale: LANG });
    return status === 'download_success';
  } catch {
    return false;
  }
}

export function listen(on: Listening): () => void {
  let wanted = true;
  // Android's loudness runs from -2 to 10; speech is a few steps over the room.
  const level = quietDetector(3, { speech: on.speech, quiet: on.quiet, level: on.level });
  let restart: ReturnType<typeof setTimeout> | undefined;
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
  const subscriptions = [
    Speech.addListener('result', (event) => {
      // Not what the phone itself says back.
      if (speaking || Date.now() < deafUntil) return;
      const text = event.results[0]?.transcript?.trim();
      if (text) on.heard(text, event.isFinal);
    }),
    // It stops by itself now and then, after a long silence or an error: it starts again while wanted.
    Speech.addListener('volumechange', (event) => level(event.value, Date.now())),
    Speech.addListener('end', () => {
      if (wanted) restart = setTimeout(start, 500);
    }),
    Speech.addListener('error', (event) => {
      if (event.error === 'not-allowed' || event.error === 'language-not-supported' || event.error === 'audio-capture') {
        wanted = false;
        on.stopped();
      }
    }),
  ];
  start();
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
