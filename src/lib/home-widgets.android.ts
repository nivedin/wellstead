import { requireNativeModule } from 'expo';

import type { WidgetData } from './widget-data';

const HomeWidgets = requireNativeModule<{ update(data: string): void }>('HomeWidgets');

/** Hands the widgets what to show. They can't read the database themselves. */
export function updateHomeWidgets(data: WidgetData): void {
  HomeWidgets.update(JSON.stringify(data));
}
