/** The questions, in order. The first screen comes before them, and Today after. */
export const steps = [
  'name',
  'goal',
  'years',
  'gear',
  'days',
  'weight',
  'height',
  'protein',
  'night',
  'every',
  'color',
  'save',
] as const;
export type Step = (typeof steps)[number];

/** What decides which are asked. */
export type Known = {
  /** Apple gave their name with the sign-in. */
  named: boolean;
  /** They said what they weigh: without it there's no daily protein to work out. */
  weighed: boolean;
  /** Signed in already, or there's no way to here. */
  saved: boolean;
};

const needsWeight: Step[] = ['height', 'protein', 'night'];

const asked = (step: Step, { named, weighed, saved }: Known) =>
  !(step === 'name' && named) && !(step === 'save' && saved) && (weighed || !needsWeight.includes(step));

/** The questions there are for them. */
export const stepsFor = (known: Known): Step[] => steps.filter((step) => asked(step, known));

/** The one after `step`, or null after the last; from null, the first. */
export const after = (step: Step | null, known: Known): Step | null =>
  steps.slice(step === null ? 0 : steps.indexOf(step) + 1).find((next) => asked(next, known)) ?? null;

/** The one before it, or null for the first screen. */
export const before = (step: Step, known: Known): Step | null =>
  steps.slice(0, steps.indexOf(step)).findLast((last) => asked(last, known)) ?? null;
