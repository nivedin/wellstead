import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { GoButton } from '@/components/one/controls';
import { usePaper } from '@/components/one/paper';
import type { TemplateFolder } from '@/db/types';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { fadeIn } from '@/lib/motion';
import { BARE, type LineFit } from '@/lib/tabs/fit';
import { wallGrows } from '@/lib/tabs/line';
import { firstNames } from '@/lib/today';
import type { Person } from '@/lib/use-line-up';

import { fadeThrough, LineUp, WALL } from './line-up';
import type { From } from './menu';
import { EDGE, RoundButton, useRoom, words } from './parts';
import { HeadButton, TabHead } from './tab-head';

/** From the status bar's foot: the folders, then where a finger can move the line from. */
const FOLDERS = 39;
const FOLDER = 40;

type Props = {
  /** Undefined until it's known: the page stands without them meanwhile. */
  people: Person[] | undefined;
  folders: TemplateFolder[];
  /** The one whose templates are in line, or null for all of them. */
  folder: string | null;
  onFolder: (id: string | null) => void;
  /** The one that's chosen, tapped again. */
  onFolderMenu: (folder: TemplateFolder, from: From) => void;
  fit: LineFit;
  width: number;
  /** The status bar's height. */
  top: number;
  /** A workout is in progress: it's the one thing that can be started. */
  running: boolean;
  onAdd: (from: From) => void;
  onSchedule: () => void;
  onSettings: () => void;
  onStart: (person: Person) => void;
  onOpen: (person: Person) => void;
  onEmpty: () => void;
  /** They fall into line again, which is at the top of the page. */
  onLined: () => void;
};

/** Workout's first screen: a lifter for each template, one behind the other, and Start for the one in front. */
export function WorkoutTop(props: Props) {
  const { people, folders, folder, onFolder, onFolderMenu, fit, width, top, running, onStart, onOpen, onEmpty, onLined } = props;
  const paper = usePaper();
  const add = useRef<ComponentRef<typeof View>>(null);
  const of = folder ?? 'all';

  // Who's in front, kept there while others come and go; a new template comes to the front once it's made.
  const ids = people?.map(({ template }) => template?.id ?? null) ?? [];
  const known = ids.join();
  const [held, setHeld] = useState({ of, known, ids, front: 0 });
  if (held.of !== of || held.known !== known) {
    const was = held.ids[held.front];
    const made = was === null && held.ids.length > 1 && ids.length > held.ids.length ? ids.findLast((id) => id !== null && !held.ids.includes(id)) : was;
    const same = held.of !== of || made === undefined ? 0 : ids.indexOf(made);
    setHeld({ of, known, ids, front: same >= 0 ? same : Math.max(0, Math.min(held.front, ids.length - 1)) });
  }
  const front = Math.min(held.front, Math.max(0, ids.length - 1));
  const setFront = (i: number) => setHeld((now) => ({ ...now, front: i }));

  // All of them at once, or one behind the other. The page stays as tall as that takes till they're in line again.
  const [wall, setWall] = useState(false);
  const [tiled, setTiled] = useState(false);
  const still = useReducedMotion();
  const open = useSharedValue(0);
  const light = useSharedValue(1);
  const show = (all: boolean) => {
    setWall(all);
    if (all) setTiled(true);
    else onLined();
    const to = all ? 1 : 0;
    if (!still) open.set(withTiming(to, WALL));
    else
      fadeThrough(light, () => {
        'worklet';
        open.set(to);
      });
  };
  useEffect(() => {
    if (wall || !tiled) return;
    const timer = setTimeout(() => setTiled(false), WALL.duration + 40);
    return () => clearTimeout(timer);
  }, [wall, tiled]);
  const grows = people ? wallGrows(people.length) * fit.fit.k : 0;
  const down = useAnimatedStyle(() => ({ transform: [{ translateY: grows * open.get() }] }));

  const person = people?.[front];
  const chars = useRoom(width - 2 * EDGE, 17);
  const many = people !== undefined && people.length > 1;
  const surface = top + FOLDERS + FOLDER;

  return (
    <View style={{ height: fit.height + (tiled ? grows : 0) }}>
      <View
        style={[
          styles.pool,
          { height: fit.height + 90, experimental_backgroundImage: `radial-gradient(58% 34% at 34% 33%, ${pool[paper.dark ? 'dark' : 'light']}, ${pool[paper.dark ? 'dark' : 'light']}00)` },
        ]}
      />
      {people && person && (
        <LineUp
          people={people}
          of={of}
          front={front}
          onFront={setFront}
          onOpen={() => onOpen(person)}
          wall={wall}
          tiled={tiled}
          open={open}
          light={light}
          onChoose={(i) => {
            setFront(i);
            show(false);
          }}
          fit={fit}
          width={width}
          top={surface}
        />
      )}

      <TabHead title="Workout" top={top}>
        <HeadButton ref={add} icon={{ ios: 'plus', android: 'add' }} label="New" onPress={() => props.onAdd(add)} />
        <HeadButton icon={{ ios: 'calendar', android: 'calendar_month' }} label="Weekly Schedule" onPress={props.onSchedule} />
        <HeadButton icon={{ ios: 'gearshape', android: 'settings' }} label="Settings" onPress={props.onSettings} />
      </TabHead>

      {many && (
        <View style={[styles.folders, { top: top + FOLDERS }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.names}
            contentContainerStyle={styles.row}>
            {folders.length > 0 && <Folder name="All" chosen={folder === null} onPress={() => onFolder(null)} />}
            {folders.map((f) => (
              <Folder
                key={f.id}
                name={f.name}
                chosen={f.id === folder}
                onPress={(from) => (f.id === folder ? onFolderMenu(f, from) : onFolder(f.id))}
                more
              />
            ))}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={wall ? 'One at a Time' : 'See All'}
            onPress={() => show(!wall)}
            style={({ pressed }) => [styles.see, pressed && styles.pressed]}>
            {wall ? <InLine color={paper.ink} /> : <Icon ios="square.grid.2x2" android="grid_view" size={21} color={paper.ink} />}
          </Pressable>
        </View>
      )}

      {people && person && (
        <Animated.View entering={fadeIn(320)} pointerEvents="box-none" style={[styles.under, { top: 0, height: fit.height }, down]}>
          <View pointerEvents="none" style={[styles.said, { bottom: fit.height - fit.foot }]}>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, { color: paper.ink }]}>
              {firstNames(person.holds, 3, chars) || ' '}
            </Text>
            <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} numberOfLines={1} style={[words.text, { color: paper.dim }]}>
              {[person.size, person.last].filter(Boolean).join(' · ') || ' '}
            </Text>
          </View>
          <View style={[styles.act, { top: fit.buttons }]}>
            <View style={styles.go}>
              <GoButton
                kind={person.template ? 'start' : 'create'}
                title={person.template ? 'Start' : 'Create'}
                disabled={running && person.template !== null}
                onPress={() => onStart(person)}
              />
            </View>
            {person.template && (
              <RoundButton
                icon={{ ios: 'list.bullet', android: 'format_list_bulleted' }}
                label="Exercises, Edit and Duplicate"
                onPress={() => onOpen(person)}
              />
            )}
          </View>
          {/* A running workout floats where this would be. */}
          {!running && (
            <Animated.View entering={fadeIn(200)} style={[styles.empty, { top: fit.empty }]}>
              <Pressable
                accessibilityRole="button"
                onPress={onEmpty}
                style={({ pressed }) => [styles.bare, pressed && styles.pressed]}>
                <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[words.text, words.strong, { color: paper.ink }]}>
                  Start Empty Workout
                </Text>
              </Pressable>
            </Animated.View>
          )}
        </Animated.View>
      )}
    </View>
  );
}

/** The light that falls on the page behind who's in front. */
const pool = { dark: '#1D1618', light: '#FFFFFF' };

type FolderProps = {
  name: string;
  chosen: boolean;
  /** Tapped again once it's chosen, it has more to it. */
  more?: boolean;
  onPress: (from: From) => void;
};

function Folder({ name, chosen, more = false, onPress }: FolderProps) {
  const paper = usePaper();
  const own = useRef<ComponentRef<typeof View>>(null);
  return (
    <Pressable
      ref={own}
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      accessibilityHint={chosen && more ? 'Rename or delete' : undefined}
      hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
      onPress={() => onPress(own)}
      style={({ pressed }) => [styles.folder, pressed && styles.pressed]}>
      <Text
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[words.text, chosen && words.strong, { color: chosen ? paper.ink : paper.dim }]}>
        {name}
      </Text>
      {chosen && more && <Icon ios="ellipsis" android="more_horiz" size={17} color={paper.ink} />}
    </Pressable>
  );
}

/** Four of them one behind the other, each further off. */
const InLine = ({ color }: { color: string }) => (
  <View style={styles.inLine}>
    {[15, 10, 6.5, 3.5].map((height) => (
      <View key={height} style={{ width: 2, height, borderRadius: 1, backgroundColor: color }} />
    ))}
  </View>
);

const styles = StyleSheet.create({
  // It runs on under what comes after the first screen.
  pool: { position: 'absolute', top: 0, left: 0, right: 0 },
  folders: { position: 'absolute', left: 0, right: 8, height: FOLDER, flexDirection: 'row', alignItems: 'center' },
  names: { flex: 1 },
  row: { alignItems: 'center', gap: 20, paddingLeft: EDGE, paddingRight: 12 },
  folder: { height: FOLDER, flexDirection: 'row', alignItems: 'center', gap: 6 },
  see: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: 0.82 },
  pressed: { opacity: 0.55 },
  inLine: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  under: { position: 'absolute', left: 0, right: 0 },
  said: { position: 'absolute', left: EDGE, right: EDGE },
  act: { position: 'absolute', left: EDGE, right: EDGE, flexDirection: 'row', gap: 12 },
  go: { flex: 1 },
  empty: { position: 'absolute', left: EDGE, right: EDGE },
  bare: { height: BARE, alignItems: 'center', justifyContent: 'center' },
});
