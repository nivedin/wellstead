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
  if (first === 'zero') return [0, 1];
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
const minuteWords = new Set(['minute', 'minutes', 'min', 'mins']);
const joiners = new Set(['for', 'by', 'x', 'times', 'at', 'of', 'and']);

const isNumber = (w: string | undefined): w is string => w !== undefined && /^\d+(\.\d+)?$/.test(w);
const isIn = (words: Set<string>, w: string | undefined) => w !== undefined && words.has(w);

/** Reps a number alone could be; past this it's a weight. */
const MOST_REPS = 30;
/** Reps a number said to be them could be: "40 reps", "for 40". */
const MOST_SAID_REPS = 100;

/** "A minute" is one. */
const aMinute = (words: string[]) =>
  words.map((w, i) => (w === 'a' && isIn(minuteWords, words[i + 1]) ? 'one' : w));

/**
 * The time that starts at a number: "90 seconds", "2 minutes", "1 minute 30", "a minute and a half". Its seconds, and
 * how many words it took; null when the number isn't a time.
 */
function timeAt(said: string[], at: number): [number, number] | null {
  if (!isNumber(said[at])) return null;
  if (isIn(secondWords, said[at + 1])) return [Number(said[at]), 2];
  if (!isIn(minuteWords, said[at + 1])) return null;
  const seconds = Number(said[at]) * 60;
  const rest = said.slice(at + 2);
  if (rest[0] === 'and' && rest[1] === 'a' && rest[2] === 'half') return [seconds + 30, 5];
  const and = rest[0] === 'and' ? 1 : 0;
  const more = rest[and];
  const unit = rest[and + 1];
  if (!isNumber(more) || Number(more) >= 60 || (unit !== undefined && !secondWords.has(unit))) return [seconds, 2];
  return [seconds + Number(more), 2 + and + (unit === undefined ? 1 : 2)];
}

/**
 * Recognition sometimes hears "for" as a 4 run into the numbers around it: "80 kilos for 8" as "80 kilos 48",
 * "60 for 10" as "60 410", "125 for 10" as "125410". A number after the weight that can't be reps, a 4 and then
 * reps, is "for" and reps; so is a number no weight could be, or one with more decimals than a weight has.
 */
function splitFor(said: string[]): string[] {
  const out: string[] = [];
  for (const [i, w] of said.entries()) {
    const afterNumber = out.some(isNumber);
    // "80 kilos 4 8".
    if (afterNumber && w === '4' && isNumber(said[i + 1])) {
      out.push('for');
      continue;
    }
    // "For 45", and "45 seconds", are what they say.
    if (out.at(-1) === 'for' || isIn(secondWords, said[i + 1]) || isIn(minuteWords, said[i + 1])) {
      out.push(w);
      continue;
    }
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
  /** "Add 90 kg", "Add a set": a set more for the exercise, not checked. "Add 2 more sets": so many. */
  | { type: 'add-set'; set: SpokenSet | null; count?: number }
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
 * The commands said, in order: "Log 80 for 8, next exercise" is two. Each starts with its word, so talk nearby isn't
 * taken for one, and ends where the next begins. One said again straight after itself is a correction: "Log 80 for 8,
 * log 85 for 8" is the last of them.
 */
export function parseVoiceCommands(transcript: string): VoiceCommand[] {
  // Recognition also ends a sentence where one pauses mid-command, "Log. 10 kg 6.", so a command that says more with
  // the sentences after it is read with them. What's left after a command is talk.
  const sentences = transcript.split(/(?<=[.?!])\s+/);
  const all: VoiceCommand[] = [];
  let end = sentences.length;
  for (let i = sentences.length - 1; i >= 0; i--) {
    let found = commandsIn(wordsOf(sentences[i]));
    const last = found.at(-1);
    if (!last) continue;
    if (i + 1 < end) {
      // Only a set left without its reps or time, or one whose unit begins the next: "Log 10. Kg 6."
      const set = 'set' in last ? last.set : null;
      const short = set == null || (set.reps == null && set.seconds == null);
      if (short || /^\s*(kg|kgs|kilos?|kilograms?|lbs?|pounds?)\b/i.test(sentences[i + 1])) {
        const joined = commandsIn(wordsOf(sentences.slice(i, end).join(' ')));
        const more = joined.at(-1);
        if (more && more.type === last.type && said(more) > said(last)) found = joined;
      }
    }
    all.unshift(...found);
    end = i;
  }
  return all.filter((command, i) => command.type !== all[i + 1]?.type);
}

/** The last of them; null when nothing said is a command. */
export const parseVoiceCommand = (transcript: string): VoiceCommand | null => parseVoiceCommands(transcript).at(-1) ?? null;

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
    .replace(/\b(?:add|at|had|and|ad|odd)\s+(a\s+|another\s+|one more\s+)?(?:set|sad|said|sat)\b(?!\s+(?:the|my|a)\b)/g, 'add $1set')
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

/** The commands in a sentence: each goes from its word to where the next one starts. */
function commandsIn(words: string[]): VoiceCommand[] {
  const found: VoiceCommand[] = [];
  let end = words.length;
  for (let i = words.length - 1; i >= 0; i--) {
    const command = commandAt(words.slice(0, end), i);
    if (!command) continue;
    found.unshift(command);
    end = i;
  }
  if (found.length > 0) return found;
  // "RPE 8" alone: the set checked last.
  const { rpe } = rpeIn(words);
  return rpe !== null && words[0] === 'rpe' ? [{ type: 'change', set: null, rpe }] : [];
}

function commandAt(words: string[], i: number): VoiceCommand | null {
  const word = words[i];
  const after = words.slice(i + 1);
  switch (word) {
    case 'undo':
      return after.length <= 2 || onlyFiller(after) ? { type: 'undo' } : null;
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
      const set = setIn(inReps(rest).filter((w) => !['it', 'that', 'to', 'the', 'last', 'set'].includes(w)));
      return set || rpe !== null ? { type: 'change', set, rpe } : null;
    }
    case 'add': {
      if (after.length === 0) return null;
      // Before numbers are read, so "one more set" isn't a set of 1.
      if (after.every((w) => filler.has(w) || w === 'one' || w === '1')) {
        return after.includes('set') || after.includes('another') ? { type: 'add-set', set: null } : null;
      }
      const { count, rest } = setsIn(after);
      const said = rest.findIndex((_, at) => isNumber(withDigits(rest.slice(at))[0]));
      const name = (said < 0 ? rest : rest.slice(0, said)).filter(
        (w, at) => !(at === 0 && ['a', 'an', 'the', 'some'].includes(w)) && w !== 'please' && w !== 'exercise',
      );
      const named = name.some((w) => w.length >= 3 && !filler.has(w) && !joiners.has(w) && w !== 'with');
      // "Add bench press 80 for 8" is the exercise: its sets come as they were last time.
      const set = named && !after.includes('set') ? null : setIn(rest);
      if (set || count > 1) return { type: 'add-set', set, ...(count > 1 && { count }) };
      return named || name.some((w) => w.length >= 3) ? { type: 'add-exercise', name: name.join(' ') } : null;
    }
    case 'log':
    case 'logged': {
      const { rpe, rest } = rpeIn(after);
      const set = setIn(inReps(rest));
      if (set) return { type: 'log', set, rpe };
      return onlyFiller(rest) ? { type: 'log', set: null, rpe } : null;
    }
  }
  if (soundsLikeLog.has(word)) {
    const said = splitFor(withDigits(after));
    const set = isNumber(said[0]) && said.some((w) => setWords.has(w)) ? setIn(after) : null;
    if (set && (set.reps ?? 0) <= MOST_REPS) return { type: 'log', set, rpe: null };
  }
  return null;
}

/** An RPE said with a set, "RPE 8" or "at RPE 8.5", and the words without it. */
function rpeIn(words: string[]): { rpe: number | null; rest: string[] } {
  const at = words.indexOf('rpe');
  if (at < 0) return { rpe: null, rest: words };
  const next = withDigits(words.slice(at + 1, at + 5));
  const value = isNumber(next[0]) ? Number(next[0]) : null;
  const rpe = value !== null && value >= 1 && value <= 10 && Number.isInteger(value * 2) ? value : null;
  const before = words.slice(0, at);
  if (before.at(-1) === 'at') before.pop();
  if (rpe === null) return { rpe, rest: [...before, ...words.slice(at + 1)] };
  // How many words the number took: "8", "eight point five", "eight and a half".
  let taken = 1;
  for (let n = 2; n <= 4; n++) {
    const read = withDigits(words.slice(at + 1, at + 1 + n));
    if (read.length === 1 && Number(read[0]) === rpe) taken = n;
  }
  return { rpe, rest: [...before, ...words.slice(at + 1 + taken)] };
}

/** The rest a "Rest" asks for, in seconds: "2 minutes", "90 seconds", "1 minute 30", "a minute and a half", "1:30". */
function restIn(words: string[]): number | null {
  const said = withDigits(aMinute(words.filter((w) => w !== 'for')));
  const at = said.findIndex(isNumber);
  if (at < 0) return null;
  const value = Number(said[at]);
  // "Rest 2" is minutes; "Rest 90", seconds.
  const seconds = timeAt(said, at)?.[0] ?? (value <= 10 ? value * 60 : value);
  return seconds >= 5 && seconds <= 300 ? Math.round(seconds / 5) * 5 : null;
}

/** "Add 2 more sets of 8": how many sets, and the words without that. */
function setsIn(words: string[]): { count: number; rest: string[] } {
  const said = withDigits(words);
  const at = said.findIndex((w, i) => isNumber(w) && /^sets?$/.test((said[i + 1] === 'more' ? said[i + 2] : said[i + 1]) ?? ''));
  const count = at < 0 ? 1 : Number(said[at]);
  if (!Number.isInteger(count) || count < 1 || count > MOST_SETS) return { count: 1, rest: words };
  return { count, rest: at < 0 ? words : [...said.slice(0, at), 'set', ...said.slice(at + (said[at + 1] === 'more' ? 3 : 2))] };
}

/** More sets than this at once are a mishearing. */
const MOST_SETS = 10;

/** What a "single" is of, and no rep: "single arm row". */
const limbs = new Set(['arm', 'arms', 'leg', 'legs', 'hand', 'side', 'dumbbell', 'kettlebell']);

/** "A single at 100" is one rep, "a triple", three, unless the reps are said as well: "single arm row 30 for 10". */
const inReps = (words: string[]) =>
  withDigits(words).filter(isNumber).length > 1
    ? words
    : words.flatMap(
        (w, i) =>
          (isIn(limbs, words[i + 1]) ? null : { single: ['1', 'reps'], double: ['2', 'reps'], triple: ['3', 'reps'] }[w]) ?? [w],
      );

/** The set the words after a command say; null when they say none. */
function setIn(words: string[]): SpokenSet | null {
  const said = splitFor(withDigits(aMinute(words)));
  const isUnit = (w: string | undefined) => isIn(kg, w) || isIn(lb, w);
  // With a unit on one number, "5 at 100 kilos", that's the weight and no other is.
  const weighed = said.some((w, i) => isNumber(w) && isUnit(said[i + 1]));
  // "Two plates" says a weight, but not how much. "A 25 kilo plate" does.
  if (!weighed && words.some((w) => w === 'plate' || w === 'plates')) return null;

  const set: SpokenSet = { weight: null, unit: null, reps: null, seconds: null };
  for (let i = 0; i < said.length; i++) {
    const w = said[i];
    if (!isNumber(w)) continue;
    const value = Number(w);
    const next = said[i + 1];
    const before = said[i - 1];
    const time = timeAt(said, i);
    const reps = Number.isInteger(value) && value <= MOST_REPS;
    // "80 for 8", "80 x 8", "80 8": the first is the weight. In "8 at 80" it's the second.
    const leads = isNumber(next) || (isIn(joiners, next) && said.slice(i + 2).some(isNumber));
    const upTo = reps && ((next === 'at' && isNumber(said[i + 2]) && !isIn(repWords, said[i + 3])) || weighed);
    if (time) {
      set.seconds ??= time[0];
      i += time[1] - 1;
    } else if (isUnit(next)) {
      set.weight ??= value;
      set.unit ??= isIn(kg, next) ? 'kg' : 'lb';
      i++;
    } else if (isIn(repWords, next) && !isNumber(said[i + 2])) {
      if (value <= MOST_SAID_REPS) set.reps ??= value;
      i++;
    } else if (before === 'weight' && said[i - 2] !== 'body') {
      // "Change weight to 25".
      set.weight ??= value;
    } else if ((before === 'reps' && set.reps === null) || (before === 'for' && set.weight !== null)) {
      if (value <= MOST_SAID_REPS) set.reps ??= value;
    } else if (set.weight === null && set.reps === null && leads && !upTo) {
      set.weight = value;
    } else if (set.reps === null && reps) {
      set.reps = value;
    } else if (set.weight === null && !weighed) {
      set.weight = value;
    }
  }
  if (set.weight !== null && set.weight > MOST_WEIGHT) set.weight = set.unit = null;
  // The half of a rep isn't one, and a set holds whole seconds.
  if (set.reps !== null) set.reps = Math.floor(set.reps);
  if (set.seconds !== null) set.seconds = Math.floor(set.seconds);
  if (set.weight === null && set.reps === null && set.seconds === null) return null;
  return set;
}
