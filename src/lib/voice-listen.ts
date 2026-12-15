/**
 * Hearing what's said during a workout, on the phone itself: Apple's SpeechAnalyzer on iPhone, Google's
 * offline recognizer on Android. Nothing here, where neither is.
 *
 * `voiceAvailable` says whether this phone can at all; `prepareVoice` asks for the microphone and gets the
 * speech model, true once both are there, 'denied' when the microphone was refused for good; `listen` hears until
 * the function it returns is called, handing over early guesses at what's being said and then its final text, or
 * until `stopped` says it lost the microphone. It also says when the microphone hears speech start and go quiet,
 * sooner than recognition decides a phrase is over, and on iPhone has recognition finish what it heard then.
 */
export async function voiceAvailable(): Promise<boolean> {
  return false;
}

export async function prepareVoice(): Promise<boolean | 'denied'> {
  return false;
}

export type Listening = {
  heard: (text: string, final: boolean) => void;
  stopped: () => void;
  speech: () => void;
  /** At when the speech ended, in ms since 1970. */
  quiet: (at: number) => void;
  /** How loud it is over the room, 0 to 1, many times a second. */
  level: (value: number) => void;
};

export function listen(_on: Listening): () => void {
  return () => {};
}

/** Says what a command did, for when the screen isn't showing it; the listening doesn't hear it. */
export function speakBack(_text: string): void {}
