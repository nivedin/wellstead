import * as band from './library/band';
import * as barbell from './library/barbell';
import * as bodyweight from './library/bodyweight';
import * as cable from './library/cable';
import * as dumbbell from './library/dumbbell';
import * as kettlebell from './library/kettlebell';
import * as machine from './library/machine';
import type { Clip } from './pose';

export * from './pose';

/** Every exercise's rep. Each is pose code; see `pose.ts` for what a pose can say. */
export const clips: readonly Clip[] = [barbell, dumbbell, bodyweight, cable, machine, kettlebell, band].flatMap((family) => Object.values(family));
