import type { WidgetData } from './widget-data';

/** No home screen widgets on this platform. */
export function updateHomeWidgets(_data: WidgetData): void {}

export function isWeekWidgetPlaced(): boolean {
  return false;
}

/** With no widget there's no key, and so no link that starts a workout. */
export function widgetStartKey(): string | null {
  return null;
}
