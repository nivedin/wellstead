import type { VoiceCommand } from './voice-command';

/** What a command did, for a later, surer hearing to take back. */
type Undoable = { undo: () => Promise<void> } | null;

/** How long an early guess with numbers in it holds still before it's acted on: "6" may become "60". */
export const HOLD = 250;

/** How long a final that may go on, "Log", "Log 10 kg", "Add bench", waits for the rest before it's done. */
export const SETTLE = 800;

/** "Just log", "Log it": nothing more is coming. */
const justLog = (text: string) => /\b(just\s+(log(ged)?|lock|look)|log\s+(it|this|that))\W*$/i.test(text);

/**
 * How long an early guess holds still before it's acted on, or null to wait for the final text. Commands with
 * nothing after them go at once. "Log 1" may be the start of "Log 10 kg 6" and "Add bench" of "Add bench press",
 * so a set needs its weight and reps, or its time; "Undo" and "Finish workout" aren't ones to take back.
 */
function early(command: VoiceCommand, text: string): number | null {
  if (['skip-rest', 'next-exercise', 'remove-set'].includes(command.type)) return 0;
  if (command.type === 'log' && command.set == null) return justLog(text) ? 0 : null;
  // "Add a set": one more, empty.
  if (command.type === 'add-set' && command.set == null) return HOLD;
  if (command.type === 'log' || command.type === 'add-set') {
    const { set } = command;
    return set != null && ((set.weight != null && set.reps != null) || set.seconds != null) ? HOLD : null;
  }
  return ['change', 'rest'].includes(command.type) ? HOLD : null;
}

/** Text as compared for being the start of other text: "Log 80." starts "log 80 for 8". */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** A final that may be only the start of what's being said. */
const unfinished = (command: VoiceCommand | undefined, text: string) =>
  command === undefined ||
  (command.type === 'log' && command.set?.reps == null && command.set?.seconds == null && !justLog(text)) ||
  command.type === 'add-exercise';

/**
 * Turns what recognition hears, early guesses and then the final text, into commands, one at a time. Recognition
 * finalises a phrase in pieces where one pauses, "Log." then "10 kg 6.", so the pieces are read together until
 * they make a command. A guess that's a whole command and holds still for `HOLD` is acted on at once; the final
 * text then leaves it if it says the same, or takes it back and does what it says instead. A phrase with several,
 * "Log 80 for 8, next exercise", has them all done, in order.
 */
export function hearing(
  parse: (text: string) => VoiceCommand[],
  run: (command: VoiceCommand) => Promise<Undoable>,
): {
  heard: (text: string, final: boolean) => void;
  /** The microphone heard speech start, or go quiet: a guess waiting to hold still goes once it's quiet. */
  speech: () => void;
  quiet: () => void;
  stop: () => void;
} {
  let queue = Promise.resolve();
  const inTurn = (task: () => Promise<void>) => {
    queue = queue.then(task).catch(() => {});
  };
  // The pieces of what's being said that recognition has finalised.
  let said = '';
  // What it has been acted on as, so far, in order, and the text that was.
  let acted: { key: string; done: Undoable }[] = [];
  let actedOn: { commands: VoiceCommand[]; text: string } | null = null;
  let guess: ReturnType<typeof setTimeout> | undefined;
  // The guess waiting to hold still, to go at once when the speaker stops.
  let pending: { key: string; act: () => void } | null = null;
  let wait: ReturnType<typeof setTimeout> | undefined;
  let silent = false;

  /** Does these commands, leaving what's done of them already, and taking back what turned out to be something else. */
  const act = async (commands: VoiceCommand[]) => {
    const keys = commands.map((command) => JSON.stringify(command));
    let same = 0;
    while (same < acted.length && acted[same].key === keys[same]) same++;
    for (const one of acted.splice(same).reverse()) await one.done?.undo();
    for (let i = same; i < commands.length; i++) acted.push({ key: keys[i], done: await run(commands[i]) });
  };

  const done = (commands: VoiceCommand[]) => {
    said = '';
    actedOn = null;
    inTurn(async () => {
      await act(commands).finally(() => {
        acted = [];
      });
    });
  };

  const heard = (text: string, final: boolean) => {
    clearTimeout(wait);
    const whole = said ? `${said} ${text}` : text;
    const commands = parse(whole);
    const command = commands.at(-1);
    const key = command ? JSON.stringify(commands) : null;
    if (!final) {
      // The same command again, only written differently ("log 80" as "Log 80."): it's still holding still.
      if (key != null && key === pending?.key) return;
      clearTimeout(guess);
      pending = null;
      const hold = command && early(command, whole);
      if (!command || hold == null) return;
      const go = () => {
        clearTimeout(guess);
        pending = null;
        actedOn = { commands, text: whole };
        inTurn(() => act(commands));
      };
      // Heard after the speaker stopped: nothing more is coming.
      if (hold === 0 || silent) return go();
      pending = { key: key!, act: go };
      guess = setTimeout(go, hold);
      return;
    }
    clearTimeout(guess);
    pending = null;
    // Talk that goes on without a command keeps only its end.
    said = whole.split(' ').slice(-24).join(' ');
    // Only the first piece of what was acted on, "Log 80." of "Log 80 for 8": the rest is still to come, and if
    // it doesn't, the longer guess stands.
    const before = actedOn;
    if (before && JSON.stringify(before.commands) !== key && plain(before.text).startsWith(plain(whole))) {
      wait = setTimeout(() => done(before.commands), SETTLE);
      return;
    }
    if (unfinished(command, whole)) wait = setTimeout(() => done(commands), SETTLE);
    else done(commands);
  };

  return {
    heard,
    speech: () => {
      silent = false;
    },
    quiet: () => {
      silent = true;
      pending?.act();
    },
    stop: () => {
      clearTimeout(guess);
      clearTimeout(wait);
    },
  };
}
