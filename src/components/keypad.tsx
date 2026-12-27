import * as Haptics from 'expo-haptics';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  BackHandler,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewProps,
} from 'react-native';
import Animated, { SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { radius, spacing, useColors } from '@/constants/theme';
import type { Unit } from '@/db/types';
import {
  entryText,
  MAX_TEXT_SCALE,
  pressKey,
  startEntry,
  stepEntry,
  type Entry,
  type FieldKind,
  type Key,
} from '@/lib/keypad';
import { fadeIn, fadeOut } from '@/lib/motion';

export type KeypadField = {
  kind: FieldKind;
  /** What the field shows when it isn't being edited. */
  value: string;
  /** Last time's value, shown in grey; − / + step from it when the field is empty. */
  placeholder: string;
  unit: Unit;
  signed: boolean;
  /** A line above the keys about what's typed, such as a bar's plates. Null says nothing. */
  note?: (text: string) => string | null;
  onChange: (text: string) => void;
  view: RefObject<ComponentRef<typeof View> | null>;
};

type Keypad = {
  /** The field being typed into. */
  active: { id: string; kind: FieldKind } | null;
  entry: Entry;
  register: (id: string, field: KeypadField) => void;
  unregister: (id: string) => void;
  activate: (id: string) => void;
  close: () => void;
  /** A touch landed on a field, so the touch shouldn't also close the keypad. */
  touchField: () => void;
  /** A touch on the page ended: a tap anywhere but a field closes the keypad. */
  touchEnded: (moved: boolean) => void;
  scrollView: (view: ComponentRef<typeof ScrollView> | null) => void;
  scrolled: (offset: number) => void;
  /** Scrolls the page as little as shows this whole, with `room` under it for what floats at the foot. */
  reveal: (view: ComponentRef<typeof View> | null | undefined, room: number) => void;
};

const KeypadContext = createContext<Keypad | null>(null);

export function useKeypad() {
  const keypad = use(KeypadContext);
  if (!keypad) throw new Error('Set fields must be inside a KeypadArea');
  return keypad;
}

/** Whether the keypad is open, for things docked above it. */
export function useKeypadOpen() {
  return use(KeypadContext)?.active != null;
}

// Room left under an edited field for the rest bar, which floats above the keypad.
const REVEAL_MARGIN = 104;
/** How long after the page opens it's still taking its place, and goes there at once. */
const OPENING = 600;

/**
 * Hosts the keypad for the set fields inside it. `order` lists field ids in the order Next walks
 * them: weight, reps, then the next set's weight.
 */
export function KeypadArea({ order, children }: { order: string[]; children: ReactNode }) {
  const [active, setActive] = useState<Keypad['active']>(null);
  const [entry, setEntry] = useState<Entry>({ text: '', fresh: true });
  const [note, setNote] = useState<string | null>(null);
  // The entry as of the last key. Two keys can arrive before a render, and the second builds on the first.
  const latest = useRef(entry);
  const show = (next: Entry, field: KeypadField) => {
    latest.current = next;
    setEntry(next);
    setNote(field.note?.(entryText(field.kind, next.text)) ?? null);
  };
  const fields = useRef(new Map<string, KeypadField>());
  const fieldTouched = useRef(false);
  const scroll = useRef<{ view: ComponentRef<typeof ScrollView> | null; offset: number }>({ view: null, offset: 0 });

  const opening = useRef(true);
  useEffect(() => {
    const timer = setTimeout(() => (opening.current = false), OPENING);
    return () => clearTimeout(timer);
  }, []);
  const reveal = useCallback<Keypad['reveal']>((target, room) => {
    const list = scroll.current.view;
    if (!target || !list) return;
    const animated = !opening.current;
    target.measureInWindow((_x, y, _w, h) => {
      list.measureInWindow((_lx, listY, _lw, listHeight) => {
        const below = y + h - (listY + listHeight - room);
        const above = listY + spacing.md - y;
        if (below > 0) list.scrollTo({ y: scroll.current.offset + below, animated });
        else if (above > 0) list.scrollTo({ y: Math.max(0, scroll.current.offset - above), animated });
      });
    });
  }, []);

  // Keep the edited field in view, above the keypad and the rest bar. Runs after the keypad lays out.
  const activeId = active?.id;
  useEffect(() => {
    if (!activeId) return;
    const timer = setTimeout(() => reveal(fields.current.get(activeId)?.view.current, REVEAL_MARGIN), 60);
    return () => clearTimeout(timer);
  }, [activeId, reveal]);

  // Android back closes the keypad first; the next press leaves the page.
  const open = active != null;
  useEffect(() => {
    if (!open) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setActive(null);
      return true;
    });
    return () => back.remove();
  }, [open]);

  const activate = (id: string) => {
    const next = fields.current.get(id);
    if (!next) return;
    Keyboard.dismiss();
    setActive({ id, kind: next.kind });
    show(startEntry(next.kind, next.value), next);
  };

  const close = () => setActive(null);

  const register = useCallback((id: string, field: KeypadField) => {
    fields.current.set(id, field);
  }, []);
  // Stable, so a field's cleanup runs only when it goes away (a deleted set closes the keypad).
  const unregister = useCallback((id: string) => {
    fields.current.delete(id);
    setActive((current) => (current?.id === id ? null : current));
  }, []);

  const touchField = () => {
    fieldTouched.current = true;
  };
  const touchEnded = (moved: boolean) => {
    // Let a field's own press run first: it opens or moves the keypad instead.
    setTimeout(() => {
      if (!fieldTouched.current && !moved) close();
      fieldTouched.current = false;
    }, 0);
  };
  const scrollView = (view: ComponentRef<typeof ScrollView> | null) => {
    scroll.current.view = view;
  };
  const scrolled = (offset: number) => {
    scroll.current.offset = offset;
  };

  const apply = (next: Entry) => {
    const field = active && fields.current.get(active.id);
    if (!field) return;
    Haptics.selectionAsync();
    show(next, field);
    field.onChange(entryText(field.kind, next.text));
  };

  const goNext = () => {
    Haptics.selectionAsync();
    const nextId = order.slice(order.indexOf(active?.id ?? '') + 1).find((id) => fields.current.has(id));
    if (nextId) activate(nextId);
    else close();
  };

  return (
    <KeypadContext
      value={{ active, entry, register, unregister, activate, close, touchField, touchEnded, scrollView, scrolled, reveal }}>
      <View style={styles.area}>
        <View style={styles.area}>{children}</View>
        {active && (
          <KeypadKeys
            kind={active.kind}
            note={note}
            onKey={(key) => apply(pressKey(active.kind, latest.current, key))}
            onStep={(direction) => {
              const field = fields.current.get(active.id);
              if (field)
                apply(stepEntry(field.kind, latest.current, field.placeholder, direction, field.unit, field.signed));
            }}
            onNext={goNext}
            onHide={close}
          />
        )}
      </View>
    </KeypadContext>
  );
}

/** The page's scroll view: keeps the edited field in view, and closes the keypad on a tap elsewhere. */
export function KeypadScrollView({ children, ...props }: ScrollViewProps & { children: ReactNode }) {
  const keypad = useKeypad();
  const start = useRef({ x: 0, y: 0 });

  return (
    <ScrollView
      {...props}
      ref={(view) => keypad.scrollView(view)}
      scrollEventThrottle={16}
      onScroll={(e) => {
        keypad.scrolled(e.nativeEvent.contentOffset.y);
        props.onScroll?.(e);
      }}
      onTouchStart={(e) => {
        start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
      }}
      onTouchEnd={(e) => {
        const moved =
          Math.abs(e.nativeEvent.pageX - start.current.x) > 10 || Math.abs(e.nativeEvent.pageY - start.current.y) > 10;
        keypad.touchEnded(moved);
      }}>
      {children}
    </ScrollView>
  );
}

const digits: Key[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'back'],
];

function KeypadKeys({
  kind,
  note,
  onKey,
  onStep,
  onNext,
  onHide,
}: {
  kind: FieldKind;
  note: string | null;
  onKey: (key: Key) => void;
  onStep: (direction: 1 | -1) => void;
  onNext: () => void;
  onHide: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  // It comes up from the foot, or with Reduce Motion fades in there.
  const still = useReducedMotion();

  return (
    <Animated.View
      entering={still ? fadeIn(150) : SlideInDown.duration(220)}
      style={[
        styles.keypad,
        { backgroundColor: c.background, borderTopColor: c.separator, paddingBottom: insets.bottom + spacing.xs },
      ]}>
      {note && (
        <Animated.Text
          entering={fadeIn(150)}
          exiting={fadeOut(100)}
          accessibilityLiveRegion="polite"
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          numberOfLines={1}
          style={[styles.note, { color: c.textSecondary }]}>
          {note}
        </Animated.Text>
      )}
      <View style={styles.keys}>
        <View style={styles.grid}>
          {digits.map((row, i) => (
            <View key={i} style={styles.row}>
              {row.map((key) =>
                key === '.' && kind !== 'weight' ? (
                  <View key={key} style={styles.key} />
                ) : (
                  <KeyButton
                    key={key}
                    label={key}
                    onPress={() => onKey(key)}
                    accessibilityLabel={key === 'back' ? 'Delete' : key}>
                    {key === 'back' ? <Icon ios="delete.left" android="backspace" color={c.text} /> : undefined}
                  </KeyButton>
                ),
              )}
            </View>
          ))}
        </View>
        <View style={styles.side}>
          <KeyButton accessibilityLabel="Hide Keypad" onPress={onHide}>
            <Icon ios="keyboard.chevron.compact.down" android="keyboard_hide" color={c.text} />
          </KeyButton>
          <KeyButton label="−" accessibilityLabel="Less" onPress={() => onStep(-1)} />
          <KeyButton label="+" accessibilityLabel="More" onPress={() => onStep(1)} />
          <KeyButton label="Next" accessibilityLabel="Next" onPress={onNext} primary />
        </View>
      </View>
    </Animated.View>
  );
}

function KeyButton({
  label,
  accessibilityLabel,
  onPress,
  primary,
  children,
}: {
  label?: string;
  accessibilityLabel: string;
  onPress: () => void;
  primary?: boolean;
  children?: ReactNode;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        styles.key,
        { backgroundColor: primary ? c.accentFill : c.surface, opacity: pressed ? 0.6 : 1 },
      ]}>
      {children ?? (
        <Text
          maxFontSizeMultiplier={MAX_TEXT_SCALE}
          style={[primary ? styles.primaryLabel : styles.label, { color: primary ? c.onAccent : c.text }]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1 },
  keypad: {
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xs + 2,
    paddingTop: spacing.xs + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  keys: { flexDirection: 'row', gap: spacing.xs + 2 },
  note: { fontSize: 15, fontWeight: '600', textAlign: 'center', paddingVertical: 2, fontVariant: ['tabular-nums'] },
  grid: { flex: 3, gap: spacing.xs + 2 },
  row: { flexDirection: 'row', gap: spacing.xs + 2 },
  side: { flex: 1, gap: spacing.xs + 2 },
  key: {
    flex: 1,
    height: 50,
    borderRadius: radius.input,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 24, fontWeight: '500', fontVariant: ['tabular-nums'] },
  primaryLabel: { fontSize: 17, fontWeight: '600' },
});
