import { useIsFocused } from 'expo-router';
import { useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import type { View } from 'react-native';

import type { MenuAction } from '@/components/menu';
import type { Anchor } from '@/components/table/row';
import { Popover } from '@/components/table/popover';

type Actions = (MenuAction | null | false)[];
/** What a menu's opened with, on the page. */
export type From = RefObject<ComponentRef<typeof View> | null>;
export type OpenMenu = (actions: Actions, from: From, side?: 'left' | 'right') => void;

/** A tab's menu, let down from what it was opened with. The page renders it last, over everything on it; `high` is how much of the page is in view. */
export function useTabMenu(high: number): [open: OpenMenu, menu: ReactNode] {
  const [shown, setShown] = useState<{ actions: Actions; anchor: Anchor; side: 'left' | 'right' } | null>(null);
  // Another tab is a tap away from it, and it doesn't wait there to come back to.
  const focused = useIsFocused();
  if (!focused && shown) setShown(null);
  const open: OpenMenu = (actions, from, side = 'right') => {
    const box = from.current?.getBoundingClientRect();
    if (box) setShown({ actions, anchor: { top: box.top, bottom: box.bottom }, side });
  };
  return [open, shown && <Popover choices={shown.actions} anchor={shown.anchor} side={shown.side} high={high} onClose={() => setShown(null)} />];
}
