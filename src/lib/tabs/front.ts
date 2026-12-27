/** Which of the workouts on Workout is chosen, kept as they come and go. */
export type Front = {
  /** The folder it's chosen in, and the occasion: with another of either it goes back to today's. */
  of: string;
  /** What there is to choose from, null for New Template, and which of them is today's. */
  ids: (string | null)[];
  planned: string | null;
  at: number;
  /** The user chose it, so it stays when today's becomes another. */
  own: boolean;
  /** A template's being made, to be chosen once it's there. */
  making: boolean;
};

/** The same one as before while it's there, or the one that's just been made; else today's. */
export function frontOf(was: Front | null, now: Pick<Front, 'of' | 'ids' | 'planned'>): Front {
  if (was?.of === now.of && was.planned === now.planned && was.ids.join() === now.ids.join()) return was;
  const todays = { ...now, at: now.planned === null ? 0 : Math.max(0, now.ids.indexOf(now.planned)), own: false, making: false };
  if (was?.of !== now.of) return todays;

  const held = was.ids[was.at];
  const made = now.ids.filter((id) => id !== null && !was.ids.includes(id));
  if (made.length === 1 && (was.making || held === null)) return { ...now, at: now.ids.indexOf(made[0]), own: true, making: false };
  if (!was.own) return { ...todays, making: was.making };
  const at = now.ids.indexOf(held);
  return { ...now, at: at >= 0 ? at : Math.min(was.at, now.ids.length - 1), own: at >= 0, making: was.making };
}
