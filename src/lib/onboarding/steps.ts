/**
 * The pages, from the logo to Today. Three are only come to from another: `signin` from the first, `back` by who has an
 * account that holds something, and `yours` by buying Plus.
 */
export const steps = [
  'welcome',
  'signin',
  'goal',
  'years',
  'gear',
  'days',
  'health',
  'weight',
  'height',
  'protein',
  'daily',
  'tells',
  'color',
  'save',
  'back',
  'plus',
  'yours',
  'name',
  'today',
] as const;
export type Step = (typeof steps)[number];

/** What decides which are asked. */
export type Known = {
  /** This phone keeps health data: an iPad doesn't. */
  healthy: boolean;
  /** They said what they weigh, or Health did: without it there's no daily protein to work out. */
  weighed: boolean;
  /** Signed in already, or there's no way to here. */
  saved: boolean;
  /** Plus can be sold to them: this phone's store has it, and they haven't. */
  sells: boolean;
  /** They've bought it here. */
  bought: boolean;
  /** An account gave their name. */
  named: boolean;
};

function asked(step: Step, { healthy, weighed, saved, sells, bought, named }: Known): boolean {
  switch (step) {
    case 'signin':
    case 'back':
      return false;
    case 'health':
      return healthy;
    case 'height':
    case 'protein':
      return weighed;
    case 'save':
      return !saved;
    case 'plus':
      return sells;
    case 'yours':
      return bought;
    case 'name':
      return !named;
    default:
      return true;
  }
}

/** The pages there are for them. */
export const stepsFor = (known: Known): Step[] => steps.filter((step) => asked(step, known));

/** The one after `step`. Today is the last. */
export const after = (step: Step, known: Known): Step =>
  steps.slice(steps.indexOf(step) + 1).find((next) => asked(next, known)) ?? 'today';

/** The one before it. The logo is the first. */
export const before = (step: Step, known: Known): Step =>
  steps.slice(0, steps.indexOf(step)).findLast((last) => asked(last, known)) ?? 'welcome';
