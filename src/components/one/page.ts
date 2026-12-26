import type { EdgeInsets } from 'react-native-safe-area-context';

import { fitStage } from '@/lib/one/scenes';

import { GO } from './controls';
import { HEAD } from './head';

/** Where a workout's page has its parts: from its top the head and the line under it, and from its foot the main button and what's over it. */
export function pageOf(size: { width: number; height: number }, insets: EdgeInsets, top = insets.top) {
  const head = top + 3;
  const go = Math.max(insets.bottom + 6, 20);
  const row = go + GO + 22;
  return { head, info: head + HEAD + 1, go, row, fit: fitStage(size.width, top + 78, size.height - row - GO) };
}
