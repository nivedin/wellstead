import { useLocalSearchParams } from 'expo-router';

/**
 * On iOS the workout is a sheet, and a page pushed as a card over a sheet opens behind it, out of sight
 * until the sheet closes. So a page opened from the workout, or by a link from outside, which can come while any
 * sheet is up, carries `sheet` in its params, comes up as a sheet itself (`src/app/_layout.tsx`), and passes it on
 * to the pages it opens in turn.
 */
export const sheetParams: { sheet?: string } = process.env.EXPO_OS === 'ios' ? { sheet: '1' } : {};

/** The `sheet` param of the page this is on, to pass on to a page it opens: empty on a card. */
export function useSheetParams(): { sheet?: string } {
  const { sheet } = useLocalSearchParams<{ sheet?: string }>();
  return sheet ? { sheet } : {};
}

/** Whether a route was opened with `sheet`, for its screen options. */
export function opensAsSheet(route: { params?: object }) {
  return !!(route.params as { sheet?: string } | undefined)?.sheet;
}
