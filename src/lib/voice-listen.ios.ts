import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

/** See voice-listen.ts. iOS 26 and later: the module says it isn't available before that. */
const VoiceLog = requireOptionalNativeModule<{
  isAvailable(): Promise<boolean>;
  prepare(): Promise<'ready' | 'denied' | 'unavailable'>;
  start(): Promise<void>;
  stop(): Promise<void>;
  addListener(event: 'onHeard', listener: (event: { text: string }) => void): EventSubscription;
}>('VoiceLog');

export async function voiceAvailable(): Promise<boolean> {
  return (await VoiceLog?.isAvailable()) ?? false;
}

export async function prepareVoice(): Promise<boolean | 'denied'> {
  const result = await VoiceLog?.prepare();
  return result === 'denied' ? 'denied' : result === 'ready';
}

export function listen(onHeard: (text: string) => void): () => void {
  if (!VoiceLog) return () => {};
  const subscription = VoiceLog.addListener('onHeard', (event) => onHeard(event.text));
  // Starting and stopping are queued, so a stop that comes before the start has finished still stops it.
  let queue = VoiceLog.start().catch(() => {});
  return () => {
    subscription.remove();
    queue = queue.then(() => VoiceLog.stop());
  };
}
