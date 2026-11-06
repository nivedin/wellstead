import type { WidgetData } from './widget-data';

/** Home screen widgets are Android only for now. */
export function updateHomeWidgets(_data: WidgetData): void {}

export function isWeekWidgetPlaced(): boolean {
  return false;
}
