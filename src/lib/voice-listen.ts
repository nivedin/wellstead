/**
 * Hearing what's said during a workout, on the phone itself: Apple's SpeechAnalyzer on iPhone, Google's
 * offline recognizer on Android. Nothing here, where neither is.
 *
 * `voiceAvailable` says whether this phone can at all; `prepareVoice` asks for the microphone and gets the
 * speech model, true once both are there, 'denied' when the microphone was refused for good; `listen` hears until
 * the function it returns is called, handing over early guesses at what's being said and then its final text, or
 * until `onStopped` says it lost the microphone.
 */
export async function voiceAvailable(): Promise<boolean> {
  return false;
}

export async function prepareVoice(): Promise<boolean | 'denied'> {
  return false;
}

export function listen(_onHeard: (text: string, final: boolean) => void, _onStopped: () => void): () => void {
  return () => {};
}

/** Says what a command did, for when the screen isn't showing it; the listening doesn't hear it. */
export function speakBack(_text: string): void {}
