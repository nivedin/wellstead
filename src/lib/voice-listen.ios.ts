import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

import type { Listening } from './voice-listen';
import { quietDetector } from './voice-quiet';

/** See voice-listen.ts. iOS 26 and later: the module says it isn't available before that. */
const VoiceLog = requireOptionalNativeModule<{
  isAvailable(): Promise<boolean>;
  prepare(): Promise<'ready' | 'denied' | 'unavailable'>;
  start(): Promise<void>;
  stop(): Promise<void>;
  speak(text: string): Promise<void>;
  finalize(): Promise<void>;
  addListener(event: 'onHeard', listener: (event: { text: string; final: boolean }) => void): EventSubscription;
  addListener(event: 'onStopped', listener: () => void): EventSubscription;
  addListener(event: 'onLevel', listener: (event: { level: number; at: number }) => void): EventSubscription;
}>('VoiceLog');

export async function voiceAvailable(): Promise<boolean> {
  return (await VoiceLog?.isAvailable()) ?? false;
}

export async function prepareVoice(): Promise<boolean | 'denied'> {
  const result = await VoiceLog?.prepare();
  return result === 'denied' ? 'denied' : result === 'ready';
}

export function listen(on: Listening): () => void {
  if (!VoiceLog) return () => {};
  // Speech 12 dB over the room. Once it's quiet, the transcriber finishes what it heard instead of waiting to be sure.
  const level = quietDetector(12, {
    speech: on.speech,
    level: on.level,
    quiet: (at) => {
      on.quiet(at);
      VoiceLog.finalize().catch(() => {});
    },
  });
  const subscriptions = [
    VoiceLog.addListener('onHeard', (event) => on.heard(event.text, event.final)),
    VoiceLog.addListener('onStopped', on.stopped),
    VoiceLog.addListener('onLevel', (event) => level(event.level, event.at)),
  ];
  // Starting and stopping are queued, so a stop that comes before the start has finished still stops it.
  let queue = VoiceLog.start().catch(on.stopped);
  return () => {
    subscriptions.forEach((s) => s.remove());
    queue = queue.then(() => VoiceLog.stop());
  };
}

export function speakBack(text: string): void {
  VoiceLog?.speak(text).catch(() => {});
}
