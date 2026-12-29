import { Text, useWindowDimensions, type ColorValue } from 'react-native';

import { Face } from '@/components/clients/face';
import type { Carry } from '@/components/glide/glide';
import { useHeading } from '@/components/glide/to-page';
import { usePaper } from '@/components/one/paper';
import { EDGE, words } from '@/components/tabs/parts';
import { listClients, type Client } from '@/db/clients';
import { useQuery } from '@/db/use-query';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { heavyWidth } from '@/lib/system-font';
import { formatDuration } from '@/lib/units';
import { useWindowInsets } from '@/lib/window-insets';

type Who = Pick<Client, 'id' | 'name'>;

/** What a client's face and their name are on any page (`Glides`). */
export const faceAs = (id: string) => `face ${id}`;
export const nameAs = (id: string) => `client ${id}`;

/** The row over a workout with everyone who's training: its height, a face in it, what's beside that, and what's between two of them. */
export const NAMES = { height: 44, face: 30, gap: 8, apart: 20, most: 260 };
/** The face at the top of a client's own page, and what's beside it. */
export const HEAD = { face: 64, gap: 16 };

/** A client's name in that row. */
export const nameIn = (name: string, color: ColorValue) => (
  <Text numberOfLines={1} maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, words.strong, { color }]}>
    {name}
  </Text>
);

/** A client's face and name on their way to the row over their workout, and about where that will have them. */
export function useToNames(): (client: Who) => Carry {
  const { ink } = usePaper();
  const { top } = useWindowInsets();
  const { width, fontScale } = useWindowDimensions();
  const clients = useQuery(listClients, [], { tables: ['client'], own: true }) ?? [];
  const scale = Math.min(MAX_TEXT_SCALE, fontScale);
  const [size, line] = [17 * scale, 24 * scale];
  const { height, face, gap, apart, most } = NAMES;
  const wide = ({ name, rest_ends_at: rests }: Client) => {
    const clock = rests === null ? 0 : gap + heavyWidth(formatDuration(Math.max(0, rests - Date.now()) / 1000), size);
    return Math.min(most, apart + face + gap + heavyWidth(name, size) + clock);
  };
  return ({ id, name }) => {
    const at = clients.findIndex((client) => client.id === id);
    const before = clients.slice(0, Math.max(0, at)).filter(({ training_since: since }) => since !== null);
    const own = face + gap + heavyWidth(name, size);
    const x = Math.max(EDGE, Math.min(width - EDGE - own, before.reduce((sum, client) => sum + wide(client), EDGE)));
    return {
      [faceAs(id)]: {
        spot: { x, y: top + (height - face) / 2, width: face, height: face },
        look: { of: 'view', node: <Face name={name} size={face} chosen /> },
      },
      [nameAs(id)]: {
        spot: { x: x + face + gap, y: top + (height - line) / 2, width: most - apart - face - gap, height: line },
        look: { of: 'text', node: nameIn(name, ink), size, line },
      },
    };
  };
}

/** The same to the top of a page of theirs. */
export function useToClient(): (client: Who) => Carry {
  const heading = useHeading();
  return ({ id, name }) => {
    const { spot, look } = heading(name);
    const beside = HEAD.face + HEAD.gap;
    return {
      [faceAs(id)]: {
        spot: { ...spot, width: HEAD.face, height: HEAD.face },
        look: { of: 'view', node: <Face name={name} size={HEAD.face} /> },
      },
      [nameAs(id)]: { spot: { ...spot, x: spot.x + beside, width: spot.width - beside }, look },
    };
  };
}
