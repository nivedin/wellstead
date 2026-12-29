import { FlashList } from '@shopify/flash-list';
import { router, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { faceAs, nameAs, useToNames } from '@/components/clients/carry';
import { TrainingClock } from '@/components/clients/clock';
import { Face } from '@/components/clients/face';
import { GlidePage, Glides, glideTo } from '@/components/glide/glide';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { StatusBarCover, useTabPagePadding } from '@/components/tab-page';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { HeadButton, MeButton, TabHead } from '@/components/tabs/tab-head';
import { openClient } from '@/db/client-db';
import { listClients, type Client } from '@/db/clients';
import { useOwnDb } from '@/db/use-db';
import { useQuery } from '@/db/use-query';
import { recentDay, startOfDay } from '@/lib/days';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { useNow } from '@/lib/use-now';
import { useWindowInsets } from '@/lib/window-insets';

const add = () => router.push('/client');

/** Everyone a trainer trains, by name: first whoever's training now. */
export default function ClientsTab() {
  const paper = usePaper();
  const insets = useWindowInsets();
  const pagePadding = useTabPagePadding();
  const clients = useQuery(listClients, [], { tables: ['client'] });
  const [covered, setCovered] = useState(false);
  const toNames = useToNames();
  const today = startOfDay(useNow(useIsFocused(), 60_000));
  const isTraining = (client: Client) => client.training_since !== null;
  const inOrder = clients && [...clients.filter(isTraining), ...clients.filter((client) => !isTraining(client))];

  return (
    <GlidePage name="clients" ready={clients !== undefined} style={[styles.page, { backgroundColor: paper.page }]}>
      <FlashList
        data={inOrder}
        keyExtractor={(client) => client.id}
        getItemType={(client) => (isTraining(client) ? 'training' : 'resting')}
        extraData={today}
        // Whoever starts goes to the top. Kept in its place, the row under them would scroll the list past its end.
        maintainVisibleContentPosition={{ disabled: true }}
        renderItem={({ item, index }) =>
          isTraining(item) ? (
            <Training
              client={item}
              onOpen={() => glideTo({ pathname: '/workout', params: { client: item.id } }, toNames(item))}
            />
          ) : (
            <Resting client={item} today={today} first={index > 0 && isTraining(inOrder![index - 1])} />
          )
        }
        scrollEventThrottle={16}
        onScroll={({ nativeEvent: { contentOffset } }) => setCovered(contentOffset.y > 4)}
        contentContainerStyle={{ paddingBottom: pagePadding }}
        ListHeaderComponent={
          <View style={{ height: insets.top + HEAD }}>
            <TabHead title="Clients" top={insets.top}>
              {clients && clients.length > 0 && <HeadButton icon={{ ios: 'plus', android: 'add' }} label="Add Client" onPress={add} />}
              <MeButton />
            </TabHead>
          </View>
        }
      />
      {clients?.length === 0 && (
        <>
          <Nobody top={insets.top + HEAD} />
          <View style={[styles.first, { bottom: pagePadding }]}>
            <GoButton kind="add" title="Add Client" onPress={add} />
          </View>
        </>
      )}
      <StatusBarCover shown={covered} />
    </GlidePage>
  );
}

/** Someone who's training: what they're at, how far through it, and their clock. It opens their workout. */
function Training({ client, onOpen }: { client: Client; onOpen: () => void }) {
  const own = useOwnDb();
  const paper = usePaper();
  const { id, name, workout, sets_done: done, sets_total: total, rest_ends_at: rests } = client;
  const sets = total ? `${done} of ${total}` : null;
  return (
    <Pressable
      accessibilityRole="button"
      // A clock would be read out again with every second.
      accessibilityLabel={[name, rests === null ? 'training' : 'resting', workout, sets && `${sets} sets`].filter(Boolean).join(', ')}
      // Their page is full from its first moment.
      onPressIn={() => void openClient(own, id).catch(() => {})}
      onPress={onOpen}
      style={({ pressed }) => [styles.row, styles.training, pressed && styles.pressed]}>
      <Glides as={faceAs(id)}>
        <Face name={name} size={64} lit />
      </Glides>
      <View style={styles.said}>
        <Glides as={nameAs(id)}>
          <Text numberOfLines={1} maxFontSizeMultiplier={HEADING_SCALE} style={[styles.name, { color: paper.ink }]}>
            {name}
          </Text>
        </Glides>
        <Text numberOfLines={1} maxFontSizeMultiplier={HEADING_SCALE} style={[words.small, { color: paper.dim }]}>
          {[workout, sets].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <View style={styles.far}>
        <TrainingClock {...client} large />
        {rests !== null && (
          <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.small, { color: paper.dim }]}>
            Rest
          </Text>
        )}
      </View>
    </Pressable>
  );
}

/** Someone who isn't: what they did last, and when. It opens their page. Done with their workout, they come here. */
function Resting({ client, today, first }: { client: Client; today: number; first: boolean }) {
  const own = useOwnDb();
  const paper = usePaper();
  const { id, name, workout, last_at: last } = client;
  const did = workout === '' ? 'No workouts yet' : workout;
  const day = last === null ? null : recentDay(last, today);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, did, day].filter(Boolean).join(', ')}
      onPressIn={() => void openClient(own, id).catch(() => {})}
      onPress={() => router.push({ pathname: '/clients/[client]', params: { client: id } })}
      style={({ pressed }) => [styles.row, first && styles.apart, pressed && styles.pressed]}>
      <Glides as={faceAs(id)}>
        <Face name={name} size={48} />
      </Glides>
      <View style={styles.said}>
        <Glides as={nameAs(id)}>
          <Text numberOfLines={1} maxFontSizeMultiplier={HEADING_SCALE} style={[styles.quieter, { color: paper.ink }]}>
            {name}
          </Text>
        </Glides>
        {did && (
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={HEADING_SCALE}
            style={[words.small, { color: last === null ? paper.faint : paper.dim }]}>
            {did}
          </Text>
        )}
      </View>
      {day && (
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.small, { color: paper.dim }]}>
          {day}
        </Text>
      )}
    </Pressable>
  );
}

/** Where the clients will be. */
function Nobody({ top }: { top: number }) {
  const paper = usePaper();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.nobody, { top }]}>
      {[1, 0.6, 0.3].map((opacity, i) => (
        <View key={opacity} style={[styles.row, { opacity }]}>
          <Face name="" size={48} />
          <View style={styles.lines}>
            <View style={[styles.line, { width: [132, 96, 116][i], height: 12, backgroundColor: paper.off }]} />
            <View style={[styles.line, { width: [84, 108, 72][i], height: 9, backgroundColor: paper.line }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** The tab's own name, and the room under it. */
const HEAD = 62;

const styles = StyleSheet.create({
  page: { flex: 1 },
  first: { position: 'absolute', left: EDGE, right: EDGE },
  nobody: { position: 'absolute', left: 0, right: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingHorizontal: EDGE, paddingVertical: 10 },
  training: { minHeight: 88, paddingVertical: 12 },
  apart: { marginTop: 24 },
  pressed: { opacity: 0.55 },
  said: { flex: 1 },
  far: { alignItems: 'flex-end' },
  name: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
  quieter: { fontSize: 19, lineHeight: 25, fontWeight: '700', letterSpacing: -0.45 },
  lines: { gap: 9 },
  line: { borderRadius: 6 },
});
