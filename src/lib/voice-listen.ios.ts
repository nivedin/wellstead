import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

/** See voice-listen.ts. iOS 26 and later: the module says it isn't available before that. */
const VoiceLog = requireOptionalNativeModule<{
  isAvailable(): Promise<boolean>;
  prepare(): Promise<'ready' | 'denied' | 'unavailable'>;
  start(): Promise<void>;
  stop(): Promise<void>;
  speak(text: string): Promise<void>;
  addListener(event: 'onHeard', listener: (event: { text: string; final: boolean }) => void): EventSubscription;
  addListener(event: 'onStopped', listener: () => void): EventSubscription;
}>('VoiceLog');

export async function voiceAvailable(): Promise<boolean> {
  return (await VoiceLog?.isAvailable()) ?? false;
}

export async function prepareVoice(): Promise<boolean | 'denied'> {
  const result = await VoiceLog?.prepare();
  return result === 'denied' ? 'denied' : result === 'ready';
}

export function listen(onHeard: (text: string, final: boolean) => void, onStopped: () => void): () => void {
  if (!VoiceLog) return () => {};
  const subscriptions = [
    VoiceLog.addListener('onHeard', (event) => onHeard(event.text, event.final)),
    VoiceLog.addListener('onStopped', onStopped),
  ];
  // Starting and stopping are queued, so a stop that comes before the start has finished still stops it.
  let queue = VoiceLog.start().catch(onStopped);
  return () => {
    subscriptions.forEach((s) => s.remove());
    queue = queue.then(() => VoiceLog.stop());
  };
}

export function speakBack(text: string): void {
  VoiceLog?.speak(text).catch(() => {});
}
