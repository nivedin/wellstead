import { requireNativeModule } from 'expo';

import type { WidgetData } from './widget-data';

const HomeWidgets = requireNativeModule<{
  update(data: string, written: string[]): Promise<void>;
  taps(): Promise<string[]>;
  isWeekWidgetPlaced(): boolean;
  startKey(): string;
}>('HomeWidgets');

/** Some protein or water logged on a widget, with the app shut or behind another. `amount` is in the unit it's shown in. */
export type WidgetTap = { id: string; kind: 'protein' | 'water'; amount: number; at: number };

/**
 * Hands the widgets what to show. They can't read the database themselves. `written` are the taps that are in it: they
 * add the others themselves.
 */
export function updateHomeWidgets(data: WidgetData, written: string[]): void {
  HomeWidgets.update(JSON.stringify(data), written).catch((error) => console.warn('Could not update the widgets', error));
}

/** What's been logged on a widget and not yet been in what it's handed, oldest first. */
export const widgetTaps = async (): Promise<WidgetTap[]> => (await HomeWidgets.taps()).map((tap) => JSON.parse(tap) as WidgetTap);

/** Whether This Week is on an Android home screen, and so whether its steps need asking for. */
export const isWeekWidgetPlaced = (): boolean => HomeWidgets.isWeekWidgetPlaced();

/** What Start on a widget adds to its link, and nothing else knows: `/start` takes no link without it. */
export const widgetStartKey = (): string => HomeWidgets.startKey();
