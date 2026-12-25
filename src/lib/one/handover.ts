/** What the stage shows: a set to do, by its look, the rest, or the end. */
export type SceneKind = 'lift' | 'figure' | 'rest';

/** A fade: how long until it starts, and how long it takes. */
export type Fade = { wait: number; ms: number };

/** How one scene gives way to the next, in ms from the moment it does. */
export type Handover = {
  /** How long what's logged is seen being done first: a rep, or for the body alone, its muscles flaring. */
  rep: number;
  out: { scene: Fade; number: Fade };
  into: { scene: Fade; number: Fade };
  /** When nothing's left of the one before. */
  gone: number;
};

/** One rep's way down and back up. */
export const REP = { down: 300, up: 380 };
/** The next scene starts in while the last of the rep's way up is still to go. */
const REP_SHOWN = 640;
const FLARE = 260;

/** The rest's own parts coming in, after the rep: the bar heating, swinging over, the lifter sitting, the clock. */
export const restIn = {
  heat: { wait: -120, ms: 700 },
  swing: { wait: 220, ms: 720 },
  lifter: { wait: 420, ms: 620 },
  clock: { wait: 640, ms: 340 },
};
/** The same going: the bar cools, the clock and the lifter go, and the last of the glow. */
export const restOut = {
  heat: { wait: 0, ms: 300 },
  clock: { wait: 40, ms: 170 },
  lifter: { wait: 90, ms: 260 },
  glow: { wait: 360, ms: 60 },
};

/** With Reduce Motion the rest is all there at once, as the set fades. */
export const restStill: Fade = { wait: 160, ms: 320 };

/** `still` is with Reduce Motion: nothing moves, so nothing waits for it. */
export function handover(from: SceneKind, to: SceneKind, logged: boolean, still: boolean): Handover {
  if (from === 'rest') {
    const none = { wait: 0, ms: 0 };
    return {
      rep: 0,
      out: { scene: none, number: none },
      into: { scene: { wait: 330, ms: 480 }, number: { wait: 430, ms: 260 } },
      gone: restOut.glow.wait + restOut.glow.ms,
    };
  }
  const rep = !logged || still ? 0 : from === 'lift' ? REP_SHOWN : FLARE;
  const lead = Math.max(0, rep - 60);
  if (to === 'rest') {
    const scene = still ? { wait: 0, ms: 260 } : { wait: Math.max(0, rep - 40), ms: 420 };
    return {
      rep,
      out: { scene, number: { wait: Math.max(40, rep - 60), ms: 180 } },
      into: { scene: { wait: rep + restIn.lifter.wait, ms: restIn.lifter.ms }, number: { wait: rep, ms: 0 } },
      gone: scene.wait + scene.ms,
    };
  }
  return {
    rep,
    out: { scene: { wait: lead, ms: 260 }, number: { wait: lead, ms: 170 } },
    into: { scene: { wait: rep + 290, ms: 460 }, number: { wait: rep + 390, ms: 260 } },
    gone: lead + 260,
  };
}
