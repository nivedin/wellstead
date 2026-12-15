/**
 * What a "Log" sentence says about a set, from what speech recognition heard: "Log 80 kilos for 8",
 * "log one twenty five for ten", "Log 12 reps", "log 45 seconds". The weight is in the unit said, or
 * with none said, the person's own.
 */
export type SpokenSet = {
  weight: number | null;
  /** The unit said with the weight, if one was. */
  unit: 'kg' | 'lb' | null;
  reps: number | null;
  seconds: number | null;
};

const ones: Record<string, number> = {
  zero: 0,
  oh: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};

const teens: Record<string, number> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const tens: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

/** A number spoken as words from the start of `words`: its value and how many words it took. */
function spokenNumber(words: string[]): [number, number] | null {
  const twoDigits = (at: number): [number, number] | null => {
    const w = words[at];
    if (w === undefined) return null;
    if (w in teens) return [teens[w], 1];
    if (w in tens) {
      const next = words[at + 1];
      return next !== undefined && next in ones && ones[next] > 0 ? [tens[w] + ones[next], 2] : [tens[w], 1];
    }
    if (/^\d{2}$/.test(w)) return [Number(w), 1];
    return null;
  };

  const first = words[0];
  if (first === undefined) return null;
  // "a hundred", "one hundred and five", "two hundred twenty".
  const hundredAt = first === 'a' || first in ones ? 1 : -1;
  if (hundredAt === 1 && words[1] === 'hundred') {
    const base = (first === 'a' ? 1 : ones[first]) * 100;
    let at = 2;
    if (words[at] === 'and') at++;
    const rest = twoDigits(at) ?? (words[at] !== undefined && words[at] in ones ? ([ones[words[at]], 1] as [number, number]) : null);
    return rest ? [base + rest[0], at + rest[1]] : [base, 2];
  }
  // Gym talk: "one twenty five" is 125, "two oh five" is 205.
  if (first in ones && ones[first] > 0) {
    if (words[1] === 'oh' && words[2] !== undefined && words[2] in ones) {
      return [ones[first] * 100 + ones[words[2]], 3];
    }
    const after = twoDigits(1);
    if (after && after[0] >= 10) return [ones[first] * 100 + after[0], 1 + after[1]];
    return [ones[first], 1];
  }
  return twoDigits(0);
}

/** The words with spoken numbers turned to digits, and "and a half" or "point five" kept as a decimal. */
function withDigits(words: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    const spoken = spokenNumber(words.slice(i));
    if (spoken && !/^\d+(\.\d+)?$/.test(words[i])) {
      out.push(String(spoken[0]));
      i += spoken[1];
    } else {
      out.push(words[i]);
      i++;
    }
    const last = out.length - 1;
    if (!/^\d+(\.\d+)?$/.test(out[last] ?? '')) continue;
    if (words[i] === 'and' && words[i + 1] === 'a' && words[i + 2] === 'half') {
      out[last] = String(Number(out[last]) + 0.5);
      i += 3;
    } else if (words[i] === 'point' && words[i + 1] !== undefined) {
      const decimal = words[i + 1] in ones ? String(ones[words[i + 1]]) : /^\d+$/.test(words[i + 1]) ? words[i + 1] : null;
      if (decimal !== null) {
        out[last] = `${out[last]}.${decimal}`;
        i += 2;
      }
    }
  }
  return out;
}

const kg = new Set(['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms']);
const lb = new Set(['lb', 'lbs', 'pound', 'pounds']);
const repWords = new Set(['rep', 'reps', 'repetitions', 'times']);
const secondWords = new Set(['second', 'seconds', 'sec', 'secs', 's']);
const joiners = new Set(['for', 'by', 'x', 'times', 'at', 'of', 'and']);

const isNumber = (w: string | undefined): w is string => w !== undefined && /^\d+(\.\d+)?$/.test(w);

/** Reps a set could have; past this a number isn't reps. */
const MOST_REPS = 30;

/**
 * Recognition sometimes hears "for" as a 4 run into the numbers around it: "80 kilos for 8" as "80 kilos 48",
 * "60 for 10" as "60 410", "125 for 10" as "125410". A number after the weight that can't be reps, a 4 and then
 * reps, is "for" and reps; so is a number no weight could be, or one with more decimals than a weight has.
 */
function splitFor(said: string[]): string[] {
  const out: string[] = [];
  for (const w of said) {
    const afterNumber = out.some(isNumber);
    const reps = w.match(/^4(\d{1,2})$/);
    if (afterNumber && reps && Number(w) > MOST_REPS && Number(reps[1]) >= 1 && Number(reps[1]) <= MOST_REPS) {
      out.push('for', reps[1]);
      continue;
    }
    const run = w.match(/^(\d+(?:\.\d)?)4(\d{1,2})$/);
    if (run && (w.replace('.', '').length >= 5 || /\.\d{2,}/.test(w)) && Number(run[2]) >= 1 && Number(run[2]) <= MOST_REPS) {
      out.push(run[1], 'for', run[2]);
      continue;
    }
    out.push(w);
  }
  return out;
}

/** Weights past this aren't lifted: a number this big was misheard. */
const MOST_WEIGHT = 700;

/**
 * What recognition writes for "log" in a noisy room. Taken for it only when a number comes straight after and
 * the words go on like a set does, so talk nearby ("a long 20 minutes") isn't logged.
 */
const soundsLikeLog = new Set(['lot', 'lock', 'locked', 'lob', 'lodge', 'long', 'love', 'loved', 'large', 'logs']);
const setWords = new Set([...kg, ...lb, ...repWords, ...secondWords, 'for', 'x']);

/** What a sentence heard during a workout asks for: everything a hand does on the workout page. */
export type VoiceCommand =
  /** "Log 80 kilos for 8" fills the next set and checks it; "Just log", with no set said, checks it as it is. */
  | { type: 'log'; set: SpokenSet | null; rpe: number | null }
  /** "Add 90 kg", "Add a set": a set more for the exercise, not checked. */
  | { type: 'add-set'; set: SpokenSet | null }
  /** "Add bench press". */
  | { type: 'add-exercise'; name: string }
  /** "Change to 7 reps", "Make it 85", "RPE 8": the set checked last. */
  | { type: 'change'; set: SpokenSet | null; rpe: number | null }
  | { type: 'next-exercise' }
  /** "Remove set": the exercise's last set. */
  | { type: 'remove-set' }
  | { type: 'skip-rest' }
  /** "Rest 2 minutes" starts a rest that long, as the header's rest timer does. */
  | { type: 'rest'; seconds: number }
  | { type: 'undo' }
  | { type: 'finish' };

/**
 * The command in the last sentence that has one, from the last command word in it on; null when nothing said is
 * a command. Each starts with its word, so talk nearby isn't taken for one.
 */
export function parseVoiceCommand(transcript: string): VoiceCommand | null {
  // What's said after the last command is talk. Recognition also ends a sentence where one pauses mid-command,
  // "Log. 10 kg 6.", so a command that says more with the sentences after it is read with them.
  const sentences = transcript.split(/(?<=[.?!])\s+/);
  for (let i = sentences.length - 1; i >= 0; i--) {
    const alone = commandIn(wordsOf(sentences[i]));
    if (!alone) continue;
    if (i === sentences.length - 1) return alone;
    // Only a set left without its reps or time, or one whose unit begins the next: "Log 10. Kg 6."
    const set = 'set' in alone ? alone.set : null;
    const short = set == null || (set.reps == null && set.seconds == null);
    if (!short && !/^\s*(kg|kgs|kilos?|kilograms?|lbs?|pounds?)\b/i.test(sentences[i + 1])) return alone;
    const joined = commandIn(wordsOf(sentences.slice(i).join(' ')));
    return joined && joined.type === alone.type && said(joined) > said(alone) ? joined : alone;
  }
  return null;
}

/** How much of a set a command says. */
function said(command: VoiceCommand): number {
  const set = 'set' in command ? command.set : null;
  const rpe = 'rpe' in command && command.rpe != null ? 1 : 0;
  return rpe + (set ? [set.weight, set.reps, set.seconds].filter((v) => v != null).length : 0);
}

/** The set a transcript logs: a "Log" command that says one. */
export function parseSpokenSet(transcript: string): SpokenSet | null {
  const command = parseVoiceCommand(transcript);
  return command?.type === 'log' ? command.set : null;
}

function wordsOf(sentence: string): string[] {
  return sentence
    .toLowerCase()
    .replace(/(\d)\s*(?:1\/2|½)/g, '$1.5')
    // Recognition writes "185 pounds" as "£185".
    .replace(/£\s*(\d+(?:\.\d+)?)/g, '$1 pounds')
    .replace(/(\d)\s*[x×]\s*(\d)/g, '$1 x $2')
    .replace(/\b(\d{1,2}):(\d{2})\b/g, '$1 minutes $2 seconds')
    .replace(/\br\.?\s*p\.?\s*e\b\.?/g, 'rpe')
    .replace(/(\d)(kg|kgs|lbs?|s)\b/g, '$1 $2')
    // "6x": 6 reps.
    .replace(/(\d)x\b/g, '$1 x')
    // What recognition makes of the commands: "Add asset", "At a set", "Undue", "RP 9", "Just lock".
    .replace(/\basset\b/g, 'a set')
    .replace(/\b(?:add|at|had|and|ad|odd)\s+(a\s+|another\s+|one more\s+)?(?:set|sad|said|sat)\b/g, 'add $1set')
    .replace(/\b(?:1|one) more\b/g, 'another')
    .replace(/\b(?:undue|un do)\b/g, 'undo')
    .replace(/\b(?:rp|our pe|are pe|arpe)\s+(?=\d|one|two|three|four|five|six|seven|eight|nine|ten)/g, 'rpe ')
    .replace(/\bjust (?:lock|look|blog|lug)\b/g, 'just log')
    // "10kg6", "10 KG6".
    .replace(/(\d)\s*(kgs?|lbs?)(\d)/g, '$1 $2 $3')
    .replace(/[^a-z0-9.\s-]/g, ' ')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/\.$/, ''))
    .filter(Boolean);
}

/** Words that say nothing about what a command does: "log it", "add another set", "skip the rest". */
const filler = new Set(['it', 'that', 'this', 'the', 'a', 'an', 'please', 'now', 'just', 'set', 'last', 'to', 'another', 'more']);
const onlyFiller = (words: string[]) => words.every((w) => filler.has(w));

function commandIn(words: string[]): VoiceCommand | null {
  for (let i = words.length - 1; i >= 0; i--) {
    const command = commandAt(words, i);
    if (command) return command;
  }
  // "RPE 8" alone: the set checked last.
  const { rpe } = rpeIn(words);
  return rpe !== null && words[0] === 'rpe' ? { type: 'change', set: null, rpe } : null;
}

function commandAt(words: string[], i: number): VoiceCommand | null {
  const word = words[i];
  const after = words.slice(i + 1);
  switch (word) {
    case 'undo':
      return after.length <= 2 ? { type: 'undo' } : null;
    case 'skip':
      // "Skip" alone too: it does nothing unless a rest is counting.
      return after.every((w) => filler.has(w) || w === 'rest' || w === 'timer' || w === 'skip')
        ? { type: 'skip-rest' }
        : null;
    case 'rest': {
      const seconds = restIn(after);
      return seconds !== null ? { type: 'rest', seconds } : null;
    }
    case 'next':
      // "Next", "Next one", "Next exercise".
      return after.length <= 2 && after.every((w) => ['exercise', 'exercises', 'one', 'please', 'movement'].includes(w))
        ? { type: 'next-exercise' }
        : null;
    case 'finish':
    case 'end':
    case 'complete':
      return after.slice(0, 3).includes('workout') ? { type: 'finish' } : null;
    case 'remove':
    case 'delete':
      return after.includes('set') && after.length <= 4 ? { type: 'remove-set' } : null;
    case 'change':
    case 'correct':
    case 'fix':
    case 'make': {
      if (word === 'make' && after[0] !== 'it' && after[0] !== 'that') return null;
      const { rpe, rest } = rpeIn(after);
      const set = setIn(rest.filter((w) => !['it', 'that', 'to', 'the', 'last', 'set'].includes(w)));
      return set || rpe !== null ? { type: 'change', set, rpe } : null;
    }
    case 'add': {
      if (after.length === 0) return null;
      // Before numbers are read, so "one more set" isn't a set of 1.
      if (after.every((w) => filler.has(w) || w === 'one')) {
        return after.includes('set') || after.includes('another') ? { type: 'add-set', set: null } : null;
      }
      const set = setIn(after);
      if (set) return { type: 'add-set', set };
      const name = after.filter((w, at) => !(at === 0 && ['a', 'an', 'the', 'some'].includes(w)) && w !== 'please' && w !== 'exercise');
      return name.some((w) => w.length >= 3) ? { type: 'add-exercise', name: name.join(' ') } : null;
    }
    case 'log':
    case 'logged': {
      const { rpe, rest } = rpeIn(after);
      const set = setIn(rest);
      if (set) return { type: 'log', set, rpe };
      return onlyFiller(rest) ? { type: 'log', set: null, rpe } : null;
    }
  }
  if (soundsLikeLog.has(word)) {
    const said = splitFor(withDigits(after));
    const set = isNumber(said[0]) && said.some((w) => setWords.has(w)) ? setIn(after) : null;
    if (set) return { type: 'log', set, rpe: null };
  }
  return null;
}

/** An RPE said with a set, "RPE 8" or "at RPE 8.5", and the words without it. */
function rpeIn(words: string[]): { rpe: number | null; rest: string[] } {
  const at = words.indexOf('rpe');
  if (at < 0) return { rpe: null, rest: words };
  const next = withDigits(words.slice(at + 1, at + 4));
  const value = isNumber(next[0]) ? Number(next[0]) : null;
  const rpe = value !== null && value >= 1 && value <= 10 && Number.isInteger(value * 2) ? value : null;
  const before = words.slice(0, at);
  if (before.at(-1) === 'at') before.pop();
  if (rpe === null) return { rpe, rest: [...before, ...words.slice(at + 1)] };
  // How many words the number took: "8", "eight", "eight point five".
  let taken = 1;
  for (let n = 2; n <= 3; n++) {
    const read = withDigits(words.slice(at + 1, at + 1 + n));
    if (read.length === 1 && Number(read[0]) === rpe) taken = n;
  }
  return { rpe, rest: [...before, ...words.slice(at + 1 + taken)] };
}

const minuteWords = new Set(['minute', 'minutes', 'min', 'mins']);

/** The rest a "Rest" asks for, in seconds: "2 minutes", "90 seconds", "a minute and a half", "1:30". */
function restIn(words: string[]): number | null {
  const said = withDigits(
    words.filter((w) => w !== 'for').map((w, i, all) => (w === 'a' && minuteWords.has(all[i + 1] ?? '') ? 'one' : w)),
  );
  let seconds = 0;
  let found = false;
  for (let i = 0; i < said.length; i++) {
    if (!isNumber(said[i])) continue;
    const value = Number(said[i]);
    const next = said[i + 1];
    if (next !== undefined && minuteWords.has(next)) {
      seconds += value * 60;
      found = true;
      i++;
      // "a minute and a half".
      if (said[i + 1] === 'and' && said[i + 2] === 'a' && said[i + 3] === 'half') seconds += 30;
    } else if (next !== undefined && secondWords.has(next)) {
      seconds += value;
      found = true;
      i++;
    } else if (!found) {
      // "Rest 2" is minutes; "Rest 90", seconds.
      seconds += value <= 10 ? value * 60 : value;
      found = true;
    }
  }
  return found && seconds >= 5 && seconds <= 300 ? Math.round(seconds / 5) * 5 : null;
}

/** The set the words after a command say; null when they say none. */
function setIn(words: string[]): SpokenSet | null {
  const said = splitFor(withDigits(words));

  const set: SpokenSet = { weight: null, unit: null, reps: null, seconds: null };
  for (let i = 0; i < said.length; i++) {
    const w = said[i];
    if (!isNumber(w)) continue;
    const value = Number(w);
    const next = said[i + 1];
    if (next !== undefined && (kg.has(next) || lb.has(next))) {
      set.weight ??= value;
      set.unit ??= kg.has(next) ? 'kg' : 'lb';
      i++;
    } else if (next !== undefined && secondWords.has(next)) {
      set.seconds ??= value;
      i++;
    } else if (next !== undefined && repWords.has(next) && !isNumber(said[i + 2])) {
      if (value <= MOST_REPS) set.reps ??= value;
      i++;
    } else if (set.weight === null && set.reps === null && (joiners.has(next ?? '') || isNumber(next))) {
      // "80 for 8", "80 x 8", "80 8": the first is the weight.
      set.weight = value;
    } else if (set.reps === null && Number.isInteger(value) && value <= MOST_REPS) {
      set.reps = value;
    } else if (set.weight === null) {
      set.weight = value;
    }
  }
  if (set.weight !== null && set.weight > MOST_WEIGHT) set.weight = set.unit = null;
  if (set.weight === null && set.reps === null && set.seconds === null) return null;
  return set;
}
