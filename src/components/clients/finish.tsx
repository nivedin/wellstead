import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type Animated from 'react-native-reanimated';

import { faceAs, nameAs } from '@/components/clients/carry';
import { ClientHeading } from '@/components/clients/heading';
import { BestSets, cameTo, Top } from '@/components/finish';
import { glide, Glides } from '@/components/glide/glide';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import { Mass } from '@/components/page/mass';
import { Page, PageScroll, usePage } from '@/components/page/page';
import { Facts } from '@/components/past/came-to';
import { SavedInput } from '@/components/saved-input';
import { EDGE, HEADING_SCALE, RoundButton, words } from '@/components/tabs/parts';
import { useColors } from '@/constants/theme';
import { getClient, type Client } from '@/db/clients';
import type { Unit } from '@/db/types';
import { useDb } from '@/db/use-db';
import { useQuery, useSettings } from '@/db/use-query';
import { updateWorkout } from '@/db/workouts';
import { getFinishPage, readFinishPage, type FinishPage } from '@/lib/finish-page';
import { useBack } from '@/lib/use-back';

const toClients = () => router.dismissTo('/clients');
/** Back among everyone, the client has their place there. */
const goOn = (id: string) => glide({ to: 'clients', carry: { [faceAs(id)]: true, [nameAs(id)]: true }, change: toClients });

/** How a client's workout went, and what their trainer writes of it. Done, or Android back, goes on to everyone's. */
export function ClientFinish({ client: clientId }: { client: string }) {
  const db = useDb();
  const { id } = useLocalSearchParams<{ id: string }>();
  const read = readFinishPage(id);
  const settings = useSettings() ?? read?.settings;
  const client = useQuery((db) => getClient(db, clientId), [clientId], { own: true });
  // Once: what's written of it would have all of it read again at every letter.
  const loaded = useQuery((db) => getFinishPage(db, id), [id], { live: false });
  const data = loaded === undefined ? read?.page : loaded;

  useBack(() => goOn(clientId));
  // No finished workout to sum up: on to the list, not a blank screen.
  const gone = data === null;
  useEffect(() => {
    if (gone) toClients();
  }, [gone]);

  return (
    <Page
      over={false}
      leave={null}
      title={client?.name ?? ''}
      typed
      foot={
        data && (
          <View style={styles.buttons}>
            <RoundButton
              icon={{ ios: 'square.and.arrow.up', android: 'share' }}
              label="Share"
              onPress={() => {
                Haptics.selectionAsync();
                router.push({ pathname: '/workout-share', params: { id, client: clientId } });
              }}
            />
            <Glides as="go" style={styles.done}>
              <GoButton kind="done" title="Done" onPress={() => goOn(clientId)} />
            </Glides>
          </View>
        )
      }>
      <StatusBar style="auto" />
      {data && settings && client && (
        <Finished client={client} data={data} unit={settings.unit} onNote={(notes) => updateWorkout(db, id, { notes })} />
      )}
    </Page>
  );
}

type Props = { client: Client; data: FinishPage; unit: Unit; onNote: (note: string) => Promise<void> };

function Finished({ client, data, unit, onNote }: Props) {
  const c = useColors();
  const paper = usePaper();
  const { heading } = usePage();
  const { summary } = data;
  const { total, counted, gain, facts } = cameTo(data, unit);
  const scroller = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const note = useRef(0);
  const [written, setWritten] = useState(false);

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  return (
    <PageScroll
      ref={scroller}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      // Room for the note to go up to the top, clear of the keyboard and the button over that.
      more={written ? 260 : 0}>
      <Top number={summary.number} at={summary.started_at} />
      <ClientHeading client={client}>
        <Text maxFontSizeMultiplier={HEADING_SCALE} style={[words.text, { color: paper.dim }]}>
          {summary.name}
        </Text>
      </ClientHeading>
      <Mass shown={total} counted={counted} gain={gain} style={styles.figure} />
      <View style={styles.facts}>
        <Facts facts={facts} />
      </View>
      <SavedInput
        value={summary.notes}
        onSave={onNote}
        placeholder="Note"
        placeholderTextColor={paper.dim}
        selectionColor={c.accent}
        keyboardAppearance={paper.dark ? 'dark' : 'light'}
        multiline
        scrollEnabled={false}
        maxFontSizeMultiplier={HEADING_SCALE}
        onLayout={(e) => (note.current = e.nativeEvent.layout.y)}
        onFocus={() => {
          setWritten(true);
          requestAnimationFrame(() => scroller.current?.scrollTo({ y: note.current - heading, animated: true }));
        }}
        style={[words.text, styles.note, { color: paper.ink, backgroundColor: paper.quiet }]}
      />
      <BestSets summary={summary} recap={data.recap} unit={unit} />
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', gap: 12 },
  done: { flex: 1 },
  figure: { marginTop: 26 },
  facts: { marginTop: 24 },
  note: {
    marginTop: 36,
    marginHorizontal: EDGE,
    minHeight: 56,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 16,
    borderRadius: 22,
    borderCurve: 'continuous',
    textAlignVertical: 'top',
  },
});
