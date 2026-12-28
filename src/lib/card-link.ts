import { requireNativeModule, type EventSubscription } from 'expo';

import type { CardTap } from './workout-card';

const WorkoutCard = requireNativeModule<{
  show(plan: string | null, written: string[]): Promise<void>;
  taps(): Promise<string[]>;
  addListener(event: 'onTap', listener: () => void): EventSubscription;
}>('WorkoutCard');

/**
 * Tells the card on the Lock Screen the workout as it is, or null with none under way. `written` are the taps that are in it:
 * while the card has one that isn't, it stays as it is, or the tap would be undone.
 */
export function showCard(plan: string | null, written: string[]): void {
  WorkoutCard.show(plan, written).catch((error) => console.warn('Could not update the workout card', error));
}

/** What's been tapped on the card and not yet been in a plan, oldest first. */
export const cardTaps = async (): Promise<CardTap[]> => (await WorkoutCard.taps()).map((tap) => JSON.parse(tap) as CardTap);

export const onCardTap = (listener: () => void): EventSubscription => WorkoutCard.addListener('onTap', listener);

/** The end of a rest begun on the watch, which tells of it itself. */
let watchRest: number | null = null;

export const restIsOnWatch = (endsAt: number | null): void => {
  watchRest = endsAt;
};

export const watchRestEnd = () => watchRest;
