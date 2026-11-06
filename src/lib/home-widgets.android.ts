import { requireNativeModule } from 'expo';

import type { WidgetData } from './widget-data';

const HomeWidgets = requireNativeModule<{ update(data: string): void; isWeekWidgetPlaced(): boolean }>('HomeWidgets');

/** Hands the widgets what to show. They can't read the database themselves. */
export function updateHomeWidgets(data: WidgetData): void {
  HomeWidgets.update(JSON.stringify(data));
}

/** Whether This Week is on the home screen, and so whether its steps need asking for. */
export function isWeekWidgetPlaced(): boolean {
  return HomeWidgets.isWeekWidgetPlaced();
}
