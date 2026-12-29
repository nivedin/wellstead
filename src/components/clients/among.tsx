import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutRectangle,
} from 'react-native';
import { LayoutAnimationConfig, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { faceAs, nameAs, nameIn, NAMES } from '@/components/clients/carry';
import { TrainingClock } from '@/components/clients/clock';
import { Face } from '@/components/clients/face';
import { Glides, GlideUnder } from '@/components/glide/glide';
import { usePaper } from '@/components/one/paper';
import { EDGE } from '@/components/tabs/parts';
import { openClient } from '@/db/client-db';
import { listClients, type Client } from '@/db/clients';
import { ClientData, useOwnDb } from '@/db/use-db';
import { useQuery } from '@/db/use-query';
import { Behind } from '@/lib/behind';
import { saveDrafts } from '@/lib/one/drafts';
import { clearUndo } from '@/lib/undo';
import { WindowInsets } from '@/lib/window-insets';
import { readWorkoutPage, type WorkoutPage } from '@/lib/workout-page';

type Size = { width: number; height: number };
type Props = {
  client: string;
  /** The page of their workout. When it takes the place of another's it's been read, and how large it is is known. */
  children: (read: WorkoutPage | undefined, size: Size | undefined) => ReactNode;
};

/** How long a page has to be drawn, behind the one whose place it takes, in ms. */
const DRAWN = 110;

/** A client's workout in progress, under the names of everyone who's training. A tap on one goes to theirs. */
export function AmongClients({ client, children }: Props) {
  const own = useOwnDb();
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  const clients = useQuery(listClients, [], { tables: ['client'], own: true });
  const [size, setSize] = useState<Size>();
  const [read, setRead] = useState<{ client: string; page: WorkoutPage }>();
  /** Whose name was tapped on this client's page: their own, till another's is and their workout's being read. */
  const [asked, setAsked] = useState({ on: client, id: client });
  if (asked.on !== client) setAsked({ on: client, id: client });
  const turning = useRef(false);
  /** Whose page is in view. Another's is drawn behind it first, so all of it is there at once. */
  const [seen, setSeen] = useState(client);
  useEffect(() => {
    if (seen === client) return;
    const drawn = setTimeout(() => setSeen(client), DRAWN);
    return () => clearTimeout(drawn);
  }, [seen, client]);
  // The names have the status bar over them, so the page doesn't.
  const under = useMemo(() => ({ ...insets, top: 0 }), [insets]);
  // What was done to one's workout isn't taken back from another's.
  useEffect(() => clearUndo, [client]);

  const turnTo = async (id: string) => {
    if (id === client || seen !== client || turning.current) return;
    turning.current = true;
    setAsked({ on: client, id });
    Haptics.selectionAsync();
    let page: WorkoutPage | null = null;
    try {
      // What's being typed is of the workout that's left.
      await saveDrafts();
      page = await readWorkoutPage(await openClient(own, id));
    } finally {
      turning.current = false;
      if (!page) setAsked({ on: client, id: client });
    }
    if (!page) return;
    setRead({ client: id, page });
    // One that's just begun counts down to its first set. That's not for whoever's looked at meanwhile.
    router.setParams({ client: id, count: undefined });
  };

  // Finished, they're here till their page has gone.
  const training = clients?.filter(({ id, training_since: since }) => since !== null || id === client) ?? [];
  return (
    <GlideUnder
      top={<Names clients={training} on={asked.id} onPress={turnTo} />}
      style={[styles.fill, { paddingTop: insets.top, backgroundColor: paper.page }]}>
      {/* A sheet over it all has the window's own. */}
      <WindowInsets value={insets}>
        <SafeAreaInsetsContext value={under}>
          <View
            // Always a view of its own: as it stops being touched Android would take the pages out of it and put them
            // back, and their pictures would blink.
            collapsable={false}
            // From the tap on, nothing's logged for the one that's left, nor for the next before it's in view.
            pointerEvents={asked.id !== client || seen !== client ? 'none' : 'auto'}
            onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}
            style={styles.fill}>
            {[...new Set([client, seen])].map((id) => (
              <ClientData key={id} id={id}>
                <Behind value={id !== seen}>
                  {/* The one that's left goes at once: with anything in it still fading, it would stay over the next. */}
                  <LayoutAnimationConfig skipEntering={id !== seen} skipExiting>
                    <View collapsable={false} style={StyleSheet.absoluteFill}>
                      {children(read?.client === id ? read.page : undefined, size)}
                    </View>
                  </LayoutAnimationConfig>
                </Behind>
              </ClientData>
            ))}
          </View>
        </SafeAreaInsetsContext>
      </WindowInsets>
    </GlideUnder>
  );
}

/** Everyone who's training, in a row that goes sideways where they don't all fit: whose page it is stays in view. */
function Names({ clients, on, onPress }: { clients: Client[]; on: string; onPress: (id: string) => void }) {
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const row = useRef<ComponentRef<typeof ScrollView>>(null);
  /** How far along the row is, how long it is, and where in it the one is whose page it is. */
  const place = useRef({ at: 0, long: 0, name: null as LayoutRectangle | null, opened: false });

  const show = useCallback(
    (name: LayoutRectangle | null) => {
      const { at, long, opened } = place.current;
      place.current.name = name;
      // As it opens, one of the two is said before the other.
      if (!name || !long) return;
      place.current.opened = true;
      if (name.x >= at && name.x + name.width <= at + width) return;
      const middle = name.x - (width - name.width) / 2;
      row.current?.scrollTo({ x: Math.max(0, Math.min(middle, long - width)), animated: opened && !still });
    },
    [width, still],
  );

  return (
    <View accessibilityRole="tablist">
      <ScrollView
        ref={row}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        scrollEventThrottle={16}
        onScroll={({ nativeEvent }) => {
          place.current.at = nativeEvent.contentOffset.x;
        }}
        onContentSizeChange={(long) => {
          place.current.long = long;
          show(place.current.name);
        }}
        style={styles.names}
        contentContainerStyle={styles.inside}>
        {clients.map((client) => (
          <Name key={client.id} client={client} on={client.id === on} onPress={() => onPress(client.id)} show={show} />
        ))}
      </ScrollView>
    </View>
  );
}

type NameProps = {
  client: Client;
  on: boolean;
  onPress: () => void;
  /** Told where it is while it's the one, for that to be in view. */
  show: (name: LayoutRectangle) => void;
};

/** Whose page it is, or another who's training: how long they've left to rest, or a ring once it's their turn. */
function Name({ client, on, onPress, show }: NameProps) {
  const paper = usePaper();
  const place = useRef<LayoutRectangle>(null);
  useEffect(() => {
    if (on && place.current) show(place.current);
  }, [on, show]);
  const resting = client.rest_ends_at !== null;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={resting ? `${client.name}, resting` : client.name}
      onPress={onPress}
      onLayout={({ nativeEvent: { layout } }) => {
        place.current = layout;
        if (on) show(layout);
      }}
      style={({ pressed }) => [styles.name, pressed && !on && styles.pressed]}>
      <Glides as={faceAs(client.id)}>
        <Face name={client.name} size={NAMES.face} chosen={on} lit={!on && !resting} />
      </Glides>
      <Glides as={nameAs(client.id)} style={styles.shrink}>
        {nameIn(client.name, on ? paper.ink : paper.dim)}
      </Glides>
      {!on && resting && <TrainingClock {...client} />}
    </Pressable>
  );
}

/** Half of what's between two names is each one's own to touch. */
const BESIDE = NAMES.apart / 2;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  names: { flexGrow: 0, height: NAMES.height },
  inside: { paddingHorizontal: EDGE - BESIDE },
  name: {
    height: NAMES.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: NAMES.gap,
    maxWidth: NAMES.most,
    paddingHorizontal: BESIDE,
  },
  pressed: { opacity: 0.55 },
  shrink: { flexShrink: 1 },
});
