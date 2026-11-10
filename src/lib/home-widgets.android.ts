import { requireNativeModule } from 'expo';

import type { WidgetData } from './widget-data';

const HomeWidgets = requireNativeModule<{
  update(data: string): Promise<void>;
  isWeekWidgetPlaced(): boolean;
  startKey(): string;
}>('HomeWidgets');

/** Hands the widgets what to show. They can't read the database themselves. It's drawn off the JS thread. */
export function updateHomeWidgets(data: WidgetData): void {
  // An installed build from before this was async returns nothing, and newer JS can be served to it.
  Promise.resolve(HomeWidgets.update(JSON.stringify(data))).catch((error) =>
    console.warn('Could not update the widgets', error),
  );
}

/** Whether This Week is on the home screen, and so whether its steps need asking for. */
export function isWeekWidgetPlaced(): boolean {
  return HomeWidgets.isWeekWidgetPlaced();
}

/** What Up Next adds to its link, and nothing else knows: `/start` takes no link without it. */
export function widgetStartKey(): string | null {
  return HomeWidgets.startKey();
}
