import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

/**
 * Called once, as the app starts, for all its sounds: they play over the person's music without pausing it, and
 * on silent too. It isn't set again while the app runs, as on iPhone setting it under Voice Logging's microphone
 * can stop the microphone.
 */
export function setUpSounds(): void {
  setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(() => {});
}

const tick = createAudioPlayer(require('../../assets/sounds/tick.wav'));
const ring = createAudioPlayer(require('../../assets/sounds/beep.wav'));

/** A set ticked off. */
export function playTick(): void {
  tick.seekTo(0);
  tick.play();
}

/** The sound of rest ending with the app open. In the background, the notification rings instead. */
export function ringRestOver(): void {
  for (const delay of [0, 320]) {
    setTimeout(() => {
      ring.seekTo(0);
      ring.play();
    }, delay);
  }
}
