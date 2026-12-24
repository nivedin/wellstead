import * as barbell from './library/barbell';
import * as bodyweight from './library/bodyweight';
import * as cable from './library/cable';
import * as dumbbell from './library/dumbbell';
import * as machine from './library/machine';
import type { Clip } from './pose';

export * from './pose';

/** Every exercise's rep. Each is pose code; see `pose.ts` for what a pose can say. */
export const clips: readonly Clip[] = [...Object.values(barbell), ...Object.values(dumbbell), ...Object.values(bodyweight), ...Object.values(cable), ...Object.values(machine)];
