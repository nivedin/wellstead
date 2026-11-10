import type { WidgetData } from './widget-data';

/** Home screen widgets are Android only for now. */
export function updateHomeWidgets(_data: WidgetData): void {}

export function isWeekWidgetPlaced(): boolean {
  return false;
}

/** With no widget there's no key, and so no link that starts a workout. */
export function widgetStartKey(): string | null {
  return null;
}
