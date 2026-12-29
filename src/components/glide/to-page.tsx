import type { Href } from 'expo-router';
import { useWindowDimensions } from 'react-native';

import { usePaper } from '@/components/one/paper';
import { HEADING, pageTitle, TITLE } from '@/components/page/page';
import { EDGE, HEADING_SCALE } from '@/components/tabs/parts';
import { useWindowInsets } from '@/lib/window-insets';

import { useOpens, type Carry, type Piece } from './glide';

/** The heading of a page that's opened as it stands there, which is known before that is. */
export function useHeading(): (title: string) => Piece {
  const { ink } = usePaper();
  const { top } = useWindowInsets();
  const { width, fontScale } = useWindowDimensions();
  const text = Math.min(HEADING_SCALE, fontScale);
  const [size, line] = [TITLE.size * text, TITLE.line * text];
  return (title) => ({
    spot: { x: EDGE, y: top + HEADING, width: width - 2 * EDGE, height: line },
    look: { of: 'text', node: pageTitle(title, ink), size, line },
  });
}

/** For a row that opens a page: what its name is (`Glides`), which goes up there to be the heading. */
export function useRowTo(id: string): { as: string | null; open: (page: Href, title: string, carry?: Carry) => void } {
  const { as, open } = useOpens(id);
  const heading = useHeading();
  return { as, open: (page, title, carry) => open(page, { name: { from: id, ...heading(title) }, ...carry }) };
}
