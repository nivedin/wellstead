import { requireNativeModule } from 'expo';
import { Asset } from 'expo-asset';
import { setAudioModeAsync } from 'expo-audio';

// Android's player for sound effects (`modules/sound-effects`): unlike a media player, it leaves the headset's
// play and pause buttons with the music, and plays from the first time.
const SoundEffects = requireNativeModule<{
  load(name: string, uri: string): void;
  play(name: string): void;
}>('SoundEffects');

const files = {
  tick: require('../../assets/sounds/tick.wav'),
  rest: require('../../assets/sounds/beep.wav'),
};

/** Called once, as the app starts. */
export function setUpSounds(): void {
  // The interval timer's sounds still play through expo-audio: over the person's music, without pausing it.
  setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(() => {});
  for (const [name, file] of Object.entries(files)) {
    Asset.fromModule(file)
      .downloadAsync()
      .then((asset) => asset.localUri && SoundEffects.load(name, asset.localUri))
      .catch(() => {});
  }
}

/** A set ticked off. */
export function playTick(): void {
  SoundEffects.play('tick');
}

/** The sound of rest ending with the app open. In the background, the notification rings instead. */
export function ringRestOver(): void {
  for (const delay of [0, 320]) setTimeout(() => SoundEffects.play('rest'), delay);
}
