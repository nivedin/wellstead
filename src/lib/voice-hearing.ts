import type { VoiceCommand } from './voice-command';

/** What a command did, for a later, surer hearing to take back. */
type Undoable = { undo: () => Promise<void> } | null;

/** How long an early guess holds still before it's acted on. */
export const HOLD = 400;

/**
 * Commands acted on from an early guess. The rest wait for the final text: "Log" may be the start of "Log 80 for
 * 8", "Add bench" of "Add bench press", and "Undo" and "Finish workout" aren't ones to take back.
 */
const early = (command: VoiceCommand) =>
  ((command.type === 'log' || command.type === 'add-set') && command.set !== null) ||
  ['change', 'rest', 'skip-rest', 'next-exercise', 'remove-set'].includes(command.type);

/**
 * Turns what recognition hears, early guesses and then the final text of each thing said, into commands, one at a
 * time. A guess that's a whole command and holds still for `HOLD` is acted on at once; the final text then
 * leaves it if it says the same, or takes it back and does what it says instead.
 */
export function hearing(
  parse: (text: string) => VoiceCommand | null,
  run: (command: VoiceCommand) => Promise<Undoable>,
): { heard: (text: string, final: boolean) => void; stop: () => void } {
  let queue = Promise.resolve();
  const inTurn = (task: () => Promise<void>) => {
    queue = queue.then(task).catch(() => {});
  };
  // What this thing said has been acted on as, so far.
  let acted: { key: string; done: Undoable } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const heard = (text: string, final: boolean) => {
    clearTimeout(timer);
    const command = parse(text);
    const key = command ? JSON.stringify(command) : null;
    if (!final) {
      if (!command || !early(command)) return;
      timer = setTimeout(
        () =>
          inTurn(async () => {
            if (acted?.key === key) return;
            await acted?.done?.undo();
            acted = { key: key!, done: await run(command) };
          }),
        HOLD,
      );
      return;
    }
    inTurn(async () => {
      const before = acted;
      acted = null;
      if (before && before.key === key) return;
      await before?.done?.undo();
      if (command) await run(command);
    });
  };

  return { heard, stop: () => clearTimeout(timer) };
}
