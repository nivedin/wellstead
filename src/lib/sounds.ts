import { requireNativeModule } from 'expo';
import { Asset } from 'expo-asset';
import { setAudioModeAsync } from 'expo-audio';

// The app's short sounds (`modules/sound-effects`). Each plays from its start the moment it's asked, every time,
// and on Android it leaves the headset's play and pause buttons with the music.
const SoundEffects = requireNativeModule<{
  load(name: string, uri: string): void;
  play(name: string): void;
}>('SoundEffects');

const files = {
  tick: require('../../assets/sounds/tick.wav'),
  beep: require('../../assets/sounds/beep.wav'),
};

/**
 * Called once, as the app starts: the sounds play over the person's music without pausing it, and on silent too.
 * It isn't set again while the app runs, as on iPhone setting it under Voice Logging's microphone can stop the
 * microphone.
 */
export function setUpSounds(): void {
  setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' })
    .catch(() => {})
    // Loaded once that's set: on iPhone, readying a sound can start audio in whatever mode is set then.
    .then(() =>
      Promise.all(
        Object.entries(files).map(async ([name, file]) => {
          const asset = await Asset.fromModule(file).downloadAsync();
          if (asset.localUri) SoundEffects.load(name, asset.localUri);
        }),
      ),
    )
    .catch(() => {});
}

/** A set ticked off. */
export function playTick(): void {
  SoundEffects.play('tick');
}

/** The interval timer's change of phase. */
export function playBeep(): void {
  SoundEffects.play('beep');
}

/** The sound of rest ending with the app open. In the background, the notification rings instead. */
export function ringRestOver(): void {
  for (const delay of [0, 320]) setTimeout(playBeep, delay);
}
