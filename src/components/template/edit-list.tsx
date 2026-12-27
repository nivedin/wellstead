import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { LayoutAnimationConfig, LinearTransition, useReducedMotion } from 'react-native-reanimated';

import type { useConfirm } from '@/components/confirm';
import { Icon } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { PageName, PageScroll, usePage } from '@/components/page/page';
import { ReorderArea } from '@/components/reorder';
import { OwnRestDial, restTitle } from '@/components/rest-dial';
import type { Choice } from '@/components/table/popover';
import type { Placed } from '@/components/table/row';
import type { From } from '@/components/tabs/menu';
import { EDGE, words } from '@/components/tabs/parts';
import { unitAction } from '@/components/unit-action';
import { useColors } from '@/constants/theme';
import { updateExercise } from '@/db/exercises';
import type { TemplateDraft } from '@/db/templates';
import type { Exercise, SetTag, TemplateFolder } from '@/db/types';
import type { Settings } from '@/db/settings';
import { pickExercises } from '@/lib/exercise-pick';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { supersetLabels, setFields, tagTitles } from '@/lib/set-format';
import { HEADS } from '@/lib/table/place';
import {
  entryOf,
  withExercise,
  withJoined,
  withMoved,
  withOneMore,
  withoutExercise,
  withoutSet,
  withParted,
  withReplaced,
  withSet,
} from '@/lib/template-draft';
import { offerUndo } from '@/lib/undo';
import { useScreenReader } from '@/lib/use-screen-reader';

import { EditExercise, type EditHands } from './edit-exercise';
import { keysHigh } from './edit-foot';
import type { TypingState } from './use-typing';

const TAGS: SetTag[] = ['warmup', 'normal', 'drop', 'failure'];

type Props = {
  draft: TemplateDraft;
  change: (to: (draft: TemplateDraft) => TemplateDraft) => void;
  exercises: ReadonlyMap<string, Exercise>;
  folders: TemplateFolder[];
  settings: Settings;
  typing: TypingState;
  isNew: boolean;
  /** The exercise that was added last, to be gone to. */
  added: string | null;
  confirm: ReturnType<typeof useConfirm>[0];
  onDelete: () => void;
};

/** The template itself: its name, its notes, the folder it's in, and its exercises with their sets. */
export function EditList({
  draft,
  change,
  exercises,
  folders,
  settings,
  typing,
  isNew,
  added,
  confirm,
  onDelete,
}: Props) {
  const db = useSQLiteContext();
  const c = useColors();
  const paper = usePaper();
  const still = useReducedMotion();
  const screenReader = useScreenReader();
  const { bar, heading, footed, tall, scroll, openMenu } = usePage();
  const { edit, does } = typing;
  const covered = edit ? keysHigh(tall) : 0;
  // Which exercise the rest dial is for. It keeps the exercise while it closes.
  const [dial, setDial] = useState<{ id: string; open: boolean } | null>(null);
  const resting = dial && draft.exercises.find((e) => e.id === dial.id);
  const labels = supersetLabels(draft.exercises);
  const nameOf = (exerciseId: string) => exercises.get(exerciseId)?.name ?? '';

  // ---- Where things are

  const frame = useRef<ComponentRef<typeof View>>(null);
  const scroller = useRef<Animated.ScrollView>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const [places] = useState(() => new Map<string, Placed>());
  const [place] = useState(() => (id: string, view: Placed | null) => {
    if (view) places.set(id, view);
    else places.delete(id);
  });
  /** Where something starts in what scrolls, and how high it is. */
  const at = (id: string): { top: number; height: number } | null => {
    const [own, all] = [places.get(id)?.getBoundingClientRect(), content.current?.getBoundingClientRect()];
    return own && all ? { top: heading + own.top - all.top, height: own.height } : null;
  };

  // The number that's typed is kept in sight, over the keys and under the bar.
  const reveal = useEffectEvent((setId: string) => {
    const own = at(setId);
    const shows = frame.current?.getBoundingClientRect().height;
    if (!own || !shows) return;
    const y = scroll.get();
    const [over, under] = [y + bar + HEADS, y + shows - footed - covered];
    const by = own.top + own.height > under ? own.top + own.height - under : own.top < over ? own.top - over : 0;
    if (Math.abs(by) > 1) scroller.current?.scrollTo({ y: Math.max(0, y + by), animated: !still });
  });
  const typed = edit?.setId;
  useEffect(() => {
    if (typed) reveal(typed);
  }, [typed]);

  // What's been added is there to be filled in when its page is come back to.
  const goTo = useEffectEvent((id: string) => {
    const own = at(id);
    if (own) scroller.current?.scrollTo({ y: Math.max(0, own.top - bar - 24), animated: false });
  });
  useEffect(() => {
    if (!added) return;
    // Android scrolls no further than what was there before, till that's been laid out.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => goTo(added));
    });
    return () => cancelAnimationFrame(frame);
  }, [added]);

  // ---- What can be done

  const folder = useRef<ComponentRef<typeof View>>(null);
  const folderChoices: Choice[] = [
    { title: 'No Folder', selected: !draft.folder_id, onPress: () => change((d) => ({ ...d, folder_id: null })) },
    ...folders.map((f) => ({
      title: f.name,
      selected: f.id === draft.folder_id,
      onPress: () => change((d) => ({ ...d, folder_id: f.id })),
    })),
  ];

  const exerciseChoices = (id: string): (Choice | null | false)[] => {
    const index = draft.exercises.findIndex((e) => e.id === id);
    const entry = draft.exercises[index];
    const exercise = entry && exercises.get(entry.exercise_id);
    if (!exercise) return [];
    const others = draft.exercises.filter((e) => e.id !== id);
    return [
      {
        title: 'Rest Timer',
        value: restTitle(entry.rest_seconds ?? exercise.rest_seconds ?? settings.default_rest_seconds),
        icon: { ios: 'timer', android: 'timer' },
        onPress: () => setDial({ id, open: true }),
      },
      // The exercise's own, wherever it's used: it's saved at once, not with the template.
      setFields(exercise, entry.sets).includes('weight') &&
        unitAction(exercise.unit, settings.unit, (unit) => updateExercise(db, exercise.id, { unit })),
      others.length > 0 && {
        title: 'Superset With',
        icon: { ios: 'link', android: 'link' },
        actions: others.map((o) => ({
          title: nameOf(o.exercise_id),
          selected: !!entry.superset_id && o.superset_id === entry.superset_id,
          onPress: () => change((d) => withJoined(d, id, o.id)),
        })),
      },
      !!entry.superset_id && {
        title: 'Remove From Superset',
        icon: { ios: 'link.badge.plus', android: 'link_off' },
        onPress: () => change((d) => withParted(d, id)),
      },
      // With a screen reader on there's no dragging.
      screenReader &&
        index > 0 && {
          title: 'Move Up',
          icon: { ios: 'arrow.up', android: 'arrow_upward' },
          onPress: () => change((d) => withMoved(d, id, index - 1)),
        },
      screenReader &&
        index < draft.exercises.length - 1 && {
          title: 'Move Down',
          icon: { ios: 'arrow.down', android: 'arrow_downward' },
          onPress: () => change((d) => withMoved(d, id, index + 1)),
        },
      {
        title: 'Replace Exercise',
        icon: { ios: 'arrow.left.arrow.right', android: 'swap_horiz' },
        onPress: () =>
          pickExercises(([exerciseId]) => exerciseId && change((d) => withReplaced(d, id, exerciseId)), {
            single: true,
            replacing: entry.exercise_id,
            around: draft.exercises.map((e) => e.exercise_id),
          }),
      },
      {
        title: 'Remove Exercise',
        icon: { ios: 'trash', android: 'delete' },
        destructive: true,
        onPress: () => change((d) => withoutExercise(d, id)),
      },
    ];
  };

  // Gone at once, with a few seconds to put it back where it was.
  const removeSet = (setId: string) => {
    if (edit?.setId === setId) does.finish();
    let putBack: ReturnType<typeof withoutSet>['back'] | undefined;
    change((d) => {
      const { draft: without, back } = withoutSet(d, setId);
      putBack = back;
      return without;
    });
    offerUndo(() => putBack && change(putBack));
  };

  const setChoices = (setId: string): Choice[] => {
    const tag = entryOf(draft, setId)?.sets.find((s) => s.id === setId)?.tag;
    return [
      ...TAGS.map((each) => ({
        title: tagTitles[each],
        selected: each === tag,
        onPress: () => change((d) => withSet(d, setId, { tag: each })),
      })),
      {
        title: 'Delete Set',
        icon: { ios: 'trash', android: 'delete' },
        destructive: true,
        onPress: () => removeSet(setId),
      },
    ];
  };

  const open = (choices: (Choice | null | false)[], from: From, side: 'left' | 'right') => {
    Haptics.selectionAsync();
    Keyboard.dismiss();
    does.finish();
    openMenu(choices, from, side);
  };
  const hands = useRef<EditHands>(nothing);
  useLayoutEffect(() => {
    hands.current = {
      menu: (id, from) => open(exerciseChoices(id), from, 'right'),
      setMenu: (setId, from) => open(setChoices(setId), from, 'left'),
      type: does.type,
      removeSet,
      addSet: (id) => change((d) => withOneMore(d, id)),
    };
  });

  return (
    <View ref={frame} style={styles.fill}>
      <ReorderArea
        items={draft.exercises.map((e) => ({ id: e.id, title: nameOf(e.exercise_id), badge: labels.get(e.id) }))}
        onMove={(id, to) => change((d) => withMoved(d, id, to))}
        room={{ top: bar + 8, bottom: footed }}>
        <PageScroll
          ref={scroller}
          more={covered}
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* A tap beside what's typed puts the keys away. */}
          <Pressable
            ref={content}
            accessible={false}
            onPress={() => {
              Keyboard.dismiss();
              does.finish();
            }}>
            <PageName
              label="Name"
              value={draft.name}
              placeholder="Template Name"
              onChange={(name) => change((d) => ({ ...d, name }))}
              autoFocus={isNew}
              onFocus={does.finish}
            />
            <TextInput
              value={draft.notes}
              onChangeText={(notes) => change((d) => ({ ...d, notes }))}
              onFocus={does.finish}
              placeholder="Notes"
              accessibilityLabel="Notes"
              placeholderTextColor={paper.faint}
              selectionColor={c.accent}
              multiline
              scrollEnabled={false}
              style={[words.text, styles.notes, { color: paper.dim }]}
            />
            {folders.length > 0 && (
              <Pressable
                ref={folder}
                accessibilityRole="button"
                accessibilityLabel={`Folder, ${folders.find((f) => f.id === draft.folder_id)?.name ?? 'None'}`}
                onPress={() => open(folderChoices, folder, 'left')}
                style={({ pressed }) => [styles.folder, pressed && styles.pressed]}>
                <Icon ios="folder" android="folder" size={17} weight="medium" color={paper.dim} />
                <Text numberOfLines={1} style={[words.text, styles.shrink, { color: paper.dim }]}>
                  {folders.find((f) => f.id === draft.folder_id)?.name ?? 'No Folder'}
                </Text>
                <Icon
                  ios="chevron.up.chevron.down"
                  android="unfold_more"
                  size={14}
                  weight="semibold"
                  color={paper.faint}
                />
              </Pressable>
            )}

            <View style={styles.exercises}>
              {/* What's already there when the page opens doesn't come in; only what's added later. */}
              <LayoutAnimationConfig skipEntering>
                {draft.exercises.map((entry, index) => {
                  const exercise = exercises.get(entry.exercise_id);
                  return (
                    exercise && (
                      <View key={entry.id} ref={(view: Placed | null) => place(entry.id, view)}>
                        <EditExercise
                          entry={entry}
                          exercise={exercise}
                          index={index}
                          unit={exercise.unit ?? settings.unit}
                          supersetLabel={labels.get(entry.id)}
                          edit={edit && entry.sets.some((s) => s.id === edit.setId) ? edit : null}
                          hands={hands}
                          place={place}
                        />
                      </View>
                    )
                  );
                })}
              </LayoutAnimationConfig>
            </View>
            {!isNew && (
              <Animated.View layout={LinearTransition.duration(220)}>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    does.finish();
                    if (await confirm({ title: `Delete “${draft.name}”?`, action: 'Delete Template' })) onDelete();
                  }}
                  style={({ pressed }) => [styles.end, pressed && styles.pressed]}>
                  <Text
                    maxFontSizeMultiplier={MAX_TEXT_SCALE}
                    style={[words.text, words.strong, { color: c.destructive }]}>
                    Delete Template
                  </Text>
                </Pressable>
              </Animated.View>
            )}
          </Pressable>
        </PageScroll>
      </ReorderArea>
      {resting && (
        <OwnRestDial
          visible={dial.open}
          onClose={() => setDial({ ...dial, open: false })}
          own={resting.rest_seconds}
          fallback={exercises.get(resting.exercise_id)?.rest_seconds ?? settings.default_rest_seconds}
          onChange={(rest_seconds) => change((d) => withExercise(d, resting.id, { rest_seconds }))}
        />
      )}
    </View>
  );
}

const idle = () => {};
/** What the rows have to call till the first effect, before a finger could. */
const nothing: EditHands = { menu: idle, setMenu: idle, type: idle, removeSet: idle, addSet: idle };

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.55 },
  // As high as a finger needs, whatever is written in it.
  notes: {
    minHeight: 34,
    paddingHorizontal: EDGE,
    paddingTop: 4,
    paddingBottom: 6,
    includeFontPadding: false,
    textAlignVertical: 'top',
  },
  folder: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    height: 44,
    paddingHorizontal: EDGE,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  exercises: { marginTop: 24 },
  end: { alignSelf: 'center', height: 48, paddingHorizontal: EDGE, justifyContent: 'center' },
});
