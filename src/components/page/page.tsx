import { useIsFocused } from 'expo-router';
import {
  createContext,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ColorValue,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedKeyboard,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Away, glideBack, GlidePage, Glides, glidesBack } from '@/components/glide/glide';
import { Icon, type IconName } from '@/components/icon';
import { usePaper } from '@/components/one/paper';
import { Popover, type Choice, type Side } from '@/components/table/popover';
import type { Anchor } from '@/components/table/row';
import type { From } from '@/components/tabs/menu';
import { EDGE, HEADING_SCALE, words } from '@/components/tabs/parts';
import { useWorkoutBarPadding, WorkoutBar } from '@/components/workout-bar';
import { useColors } from '@/constants/theme';
import { MAX_TEXT_SCALE } from '@/lib/keypad';
import { useSheetParams } from '@/lib/sheet-route';
import { useBackOut } from '@/lib/use-back';
import { useKeysUp } from '@/lib/use-keys-up';
import { tabBar, useWindowInsets } from '@/lib/window-insets';

const IOS = process.env.EXPO_OS === 'ios';

/** How high a page's bar is, and how far under the status bar its heading starts. */
export const BAR = 48;
export const HEADING = 51;
/** On a sheet there's no status bar to clear. */
const SHEET_TOP = 8;
/** It starts about so far under that. */
const SHEET_GAP = 10;
/** The room at a page's end: over the button at its foot, and with nothing there. */
const OVER_FOOT = 42;
const END = 56;
/** What's at the foot of a tab's page stands so far over the tab bar. */
const OVER_TABS = 16;
/** What's at the foot of a page that's typed on stands so far over the keyboard. */
const OVER_KEYS = 14;
/** The page's colour has come up behind the bar once it's been scrolled so far, sooner where something's under that. */
const VEILED = 24;
const SOON = 10;
/** What's under the bar: how high it is, and how far from that. */
export const UNDER = 48;
const UNDER_GAP = 8;

/** How a page is left: back to the one before, down to what it came up over, or closed. */
type Leave = 'back' | 'down' | 'close';
const ways: Record<Leave, { icon: IconName; label: string }> = {
  back: {
    icon: IOS ? { ios: 'chevron.left', android: 'chevron_left' } : { ios: 'chevron.left', android: 'arrow_back' },
    label: 'Back',
  },
  down: { icon: { ios: 'chevron.down', android: 'keyboard_arrow_down' }, label: 'Close' },
  close: { icon: { ios: 'xmark', android: 'close' }, label: 'Close' },
};

type Shared = {
  /** Where the bar starts, where it ends, and the heading under it. */
  top: number;
  bar: number;
  heading: number;
  /** What the phone takes of its foot; how far from the end what's at the foot stands, and where that starts; and the room there is. */
  bottom: number;
  rests: number;
  footed: number;
  end: number;
  /** How high the page is, or will be: known before it's laid out. */
  tall: number;
  scroll: SharedValue<number>;
  /** Where the page's own heading ends. */
  headed: SharedValue<number>;
  openMenu: (actions: Actions, from: From, side?: Side) => void;
};
type Actions = (Choice | null | false)[];

const Context = createContext<Shared | null>(null);
/** What a page's parts know of it. */
export const usePage = () => use(Context)!;

type Props = {
  /** It comes into the bar once the page's own heading has gone under it. */
  title: string;
  /** The page has no heading of its own, so the bar has it from the start. */
  titled?: boolean;
  /** What the bar has along it, in its title's place. */
  along?: ReactNode;
  /** It came up over what was open: on iOS that's a sheet. */
  over?: boolean;
  /** Null while there's something that can't be left in the middle. */
  leave?: Leave | null;
  onLeave?: () => void;
  /** What the bar has on its right. */
  actions?: ReactNode;
  /** What stays there under the bar, `UNDER` high: a field to search with. */
  under?: ReactNode;
  /** What stays at the foot, over what scrolls. */
  foot?: ReactNode;
  /** Something on it is typed, so its foot goes up with the keyboard; false while there's nothing at the foot to do yet. */
  typed?: boolean;
  /** What numbers on it are typed with, which places itself over the button at the foot. */
  keys?: ReactNode;
  /** The workout in progress floats over the end of it, as over the tabs. Any page there has a rest's own controls. */
  running?: boolean;
  /** It's in a tab, whose bar is over the end of it on iOS. */
  tabbed?: boolean;
  /** Nothing while it's still being read. */
  children?: ReactNode;
};

/** A page that's been opened: its bar, what scrolls under that, and what's at its foot. */
export function Page({
  title,
  titled = false,
  along,
  over: isOver,
  leave,
  onLeave,
  actions,
  under,
  foot,
  typed,
  keys,
  running = false,
  tabbed = false,
  children,
}: Props) {
  const paper = usePaper();
  const insets = useWindowInsets();
  const { height } = useWindowDimensions();
  const [laid, setLaid] = useState(height);
  const { sheet } = useSheetParams();
  const over = isOver ?? !!sheet;
  const sheeted = over && IOS;
  const top = sheeted ? SHEET_TOP : insets.top;
  const tall = height - (sheeted ? insets.top + SHEET_GAP : 0);
  const floats = useWorkoutBarPadding({ tabbed });
  // On Android a tab's page ends where the tab bar starts.
  const bottom = !tabbed ? insets.bottom : IOS ? tabBar(insets.bottom) : 0;
  const [footed, setFooted] = useState(0);
  const end = foot ? footed + OVER_FOOT : bottom + END + floats;
  // In a tab the bar of the workout in progress floats under what's at the foot.
  const rests = Math.max(bottom + (tabbed ? OVER_TABS : 6), EDGE) + (tabbed ? floats : 0);
  const kept = under ? UNDER + UNDER_GAP : 0;
  const types = typed !== undefined;
  useEffect(() => {
    if (!types || IOS) return;
    // Android's back puts the keyboard away and leaves the cursor standing where it was.
    const hidden = Keyboard.addListener('keyboardDidHide', () => Keyboard.dismiss());
    return () => hidden.remove();
  }, [types]);

  const scroll = useSharedValue(0);
  const headed = useSharedValue(titled ? -FAR : FAR);
  // A menu is placed on the page, which on a sheet isn't at the top of the screen.
  const page = useRef<ComponentRef<typeof View>>(null);
  const [menu, setMenu] = useState<{ actions: Actions; anchor: Anchor; side: Side } | null>(null);
  const focused = useIsFocused();
  if (!focused && menu) setMenu(null);
  useBackOut(() => leave !== null && !onLeave && glidesBack() && glideBack());

  const shared = useMemo(
    () => ({
      top,
      bar: top + BAR + kept,
      heading: top + HEADING + kept,
      bottom,
      rests,
      footed,
      end,
      tall,
      scroll,
      headed,
      openMenu: (choices: Actions, from: From, side: Side = 'right') => {
        const box = from.current?.getBoundingClientRect();
        const origin = page.current?.getBoundingClientRect().top ?? 0;
        if (box) setMenu({ actions: choices, anchor: { top: box.top - origin, bottom: box.bottom - origin }, side });
      },
    }),
    [top, kept, bottom, rests, footed, end, tall, scroll, headed],
  );

  return (
    <Context value={shared}>
      {/* Without anything on it, it's still being read. */}
      <GlidePage sheet={sheeted} ready={children != null} style={styles.whole}>
        <View
          ref={page}
          style={[styles.page, { backgroundColor: paper.page }]}
          onLayout={(e) => setLaid(e.nativeEvent.layout.height)}>
          {children}
          <Bar
            title={title}
            titled={titled}
            along={along}
            leave={leave === undefined ? (over ? 'down' : 'back') : leave}
            onLeave={onLeave}
            under={under}>
            {actions}
          </Bar>
          {foot &&
            (types ? (
              <OverKeys rises={typed} rests={rests} onHeight={setFooted}>
                {foot}
              </OverKeys>
            ) : (
              <Foot rests={rests} onHeight={setFooted}>
                {foot}
              </Foot>
            ))}
          {/* In a place of its own that stays as it is, for the keys to come and go in. */}
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {keys}
          </View>
          {/* Over the tabs or the workout it covers their rest bar, so it has its own. */}
          {!tabbed && !foot && <WorkoutBar tabBarHeight={running ? bottom : undefined} />}
          {menu && (
            <Popover
              choices={menu.actions}
              anchor={menu.anchor}
              side={menu.side}
              high={laid - (tabbed ? bottom : 0)}
              onClose={() => setMenu(null)}
            />
          )}
        </View>
      </GlidePage>
    </Context>
  );
}

/** Past any page's end. */
const FAR = 1e6;

type BarProps = Pick<Props, 'title' | 'titled' | 'along' | 'onLeave' | 'under'> & {
  leave: Leave | null;
  children?: ReactNode;
};

function Bar({ title, titled, along, leave, onLeave, under, children }: BarProps) {
  const paper = usePaper();
  const { top, bar: high, scroll, headed } = usePage();
  const veiled = under ? SOON : VEILED;
  const shown = useDerivedValue(() => scroll.get() > headed.get() - top - BAR + 6);
  const name = useAnimatedStyle(() => ({
    opacity: withTiming(shown.get() ? 1 : 0, { duration: 180, reduceMotion: ReduceMotion.Never }),
  }));
  const veil = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, scroll.get() / veiled)) }));
  return (
    <>
      <Animated.View pointerEvents="none" style={[styles.veil, veil]}>
        {/* What's under the bar can be seen through, so the page's colour is whole all the way down behind that. */}
        <View style={{ height: under ? high : high - 12, backgroundColor: paper.page }} />
        <View style={{ height: 26, experimental_backgroundImage: `linear-gradient(${paper.page}, ${paper.page}00)` }} />
      </Animated.View>
      <View pointerEvents="box-none" style={[styles.bar, { top }]}>
        {leave && <BarButton {...ways[leave]} onPress={onLeave ?? glideBack} />}
        {along ? (
          <View style={styles.along}>{along}</View>
        ) : (
          <Animated.View
            pointerEvents="none"
            // Read out once: a page with a heading of its own has said it there.
            accessibilityElementsHidden={!titled}
            importantForAccessibility={titled ? 'auto' : 'no-hide-descendants'}
            style={[styles.named, name]}>
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_TEXT_SCALE}
              style={[words.text, words.strong, { color: paper.ink }]}>
              {title}
            </Text>
          </Animated.View>
        )}
        {children && <View style={styles.actions}>{children}</View>}
      </View>
      {under && <View style={[styles.under, { top: top + BAR + UNDER_GAP }]}>{under}</View>}
    </>
  );
}

type ButtonProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  ref?: Ref<ComponentRef<typeof View>>;
};

/** What can be done from a page's bar. */
export function BarButton({ icon, label, onPress, disabled = false, ref }: ButtonProps) {
  const paper = usePaper();
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, disabled ? styles.cannot : pressed && styles.pressed]}>
      <Icon {...icon} size={IOS ? 21 : 24} weight="semibold" color={paper.ink} />
    </Pressable>
  );
}

type WordProps = {
  title: string;
  /** What it says aloud, where the word alone wouldn't do. */
  label?: string;
  /** It's running as it's read. */
  lit?: boolean;
  onPress: () => void;
};

/** The same, said in a word where no picture would say it. */
export function BarWord({ title, label, lit = false, onPress }: WordProps) {
  const c = useColors();
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.word, pressed && styles.pressed]}>
      <Text
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={[words.text, words.strong, styles.figures, { color: lit ? c.accent : paper.ink }]}>
        {title}
      </Text>
    </Pressable>
  );
}

/** What else can be done with what the page is about. */
export function More({ actions, label = 'Options' }: { actions: Actions; label?: string }) {
  const own = useRef<ComponentRef<typeof View>>(null);
  const { openMenu } = usePage();
  return (
    <BarButton
      ref={own}
      icon={{ ios: 'ellipsis', android: 'more_horiz' }}
      label={label}
      onPress={() => openMenu(actions, own)}
    />
  );
}

type ScrollProps = Omit<ComponentProps<typeof Animated.ScrollView>, 'onScroll' | 'contentContainerStyle'> & {
  /** What it starts under: the bar, or nothing at all when there's a picture behind that. */
  from?: 'heading' | 'top';
  /** More room at its end, for what has come up over that. */
  more?: number;
  style?: StyleProp<ViewStyle>;
};

/** What's on a page comes up this far as the name on it glides there. */
const COMES = 16;

/** Everything on a page, one thing under another. */
export function PageScroll({ from = 'heading', more = 0, children, ...props }: ScrollProps) {
  const { heading, end } = usePage();
  const onScroll = usePageScroll();
  useAtTop();
  return (
    <Animated.ScrollView
      {...props}
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingBottom: end + more }}>
      {/* It has the room at the top itself: what's placed on the page is placed from there. */}
      <Away by={COMES} style={{ paddingTop: from === 'heading' ? heading : 0 }}>
        {children}
      </Away>
    </Animated.ScrollView>
  );
}

/** Shows for a moment that there's more under what's in view, for a page on which nothing else does. */
export function useHint() {
  const scroller = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  useEffect(() => {
    const soon = setTimeout(() => scroller.current?.flashScrollIndicators(), HINT);
    return () => clearTimeout(soon);
  }, []);
  return scroller;
}
const HINT = 900;

/** For a page whose rows are too many to have there at once: its list tells the bar how far it's been scrolled. */
export function usePageScroll() {
  const { scroll } = usePage();
  return useAnimatedScrollHandler((e) => {
    scroll.set(e.contentOffset.y);
  });
}

/** What takes the place of something that had been scrolled starts at the top, and the bar with it. */
export function useAtTop() {
  const { scroll } = usePage();
  useEffect(() => scroll.set(0), [scroll]);
}

type HeadingProps = {
  title: string;
  /** Said more quietly under it. */
  children?: ReactNode;
  /** Where it starts, when that isn't where a page's heading does. */
  at?: number;
  /** What the name is on other pages too (`Glides`), where that's more than the page's own. */
  as?: string;
  style?: StyleProp<ViewStyle>;
};

/** How large a page's name is. */
export const TITLE = { size: 34, line: 40, track: -1.1 };

/** A page's name on its own. */
export const pageTitle = (title: string, color: ColorValue, onLayout?: TextProps['onLayout']) => (
  <Text accessibilityRole="header" maxFontSizeMultiplier={HEADING_SCALE} onLayout={onLayout} style={[styles.title, { color }]}>
    {title}
  </Text>
);

/** A page's name, large, and what's said under it. */
export function PageHeading({ title, children, at, as = 'name', style }: HeadingProps) {
  const paper = usePaper();
  const { heading, headed } = usePage();
  return (
    <View style={[styles.heading, style]}>
      <Glides as={as}>
        {pageTitle(title, paper.ink, (e) => headed.set((at ?? heading) + e.nativeEvent.layout.height))}
      </Glides>
      {children}
    </View>
  );
}

type NameProps = {
  /** What it's the name of, said aloud. */
  label: string;
  value: string;
  placeholder: string;
  onChange: (name: string) => void;
  autoFocus?: boolean;
  onFocus?: () => void;
};

/** A page's name where that's typed: as large as any, on as many lines as it takes. */
export function PageName({ label, onChange, ...input }: NameProps) {
  const c = useColors();
  const paper = usePaper();
  const { heading, headed } = usePage();
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  useKeysUp(field, input.autoFocus ?? false);
  return (
    <TextInput
      {...input}
      ref={field}
      accessibilityLabel={label}
      onChangeText={(text) => onChange(text.replace(/\s*\n\s*/g, ' '))}
      multiline
      scrollEnabled={false}
      submitBehavior="blurAndSubmit"
      returnKeyType="done"
      autoCapitalize="words"
      placeholderTextColor={paper.faint}
      selectionColor={c.accent}
      maxFontSizeMultiplier={HEADING_SCALE}
      onLayout={(e) => headed.set(heading + e.nativeEvent.layout.height)}
      style={[styles.title, styles.name, { color: paper.ink }]}
    />
  );
}

type FootProps = {
  /** How far what's in it stands from the end of the page. */
  rests: number;
  onHeight: (height: number) => void;
  style?: ComponentProps<typeof Animated.View>['style'];
  children: ReactNode;
};

/** What stays at the foot of a page: what's behind it goes into the page's colour on the way there. */
function Foot({ rests, onHeight, style, children }: FootProps) {
  const paper = usePaper();
  return (
    <Animated.View
      pointerEvents="box-none"
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      style={[styles.foot, { paddingBottom: rests }, style]}>
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <View
          pointerEvents="none"
          style={{ height: FADE, experimental_backgroundImage: `linear-gradient(${paper.page}00, ${paper.page})` }}
        />
        {/* A touch beside the button isn't meant for what's hidden under it. */}
        <View style={{ flex: 1, backgroundColor: paper.page }} />
      </View>
      {children}
    </Animated.View>
  );
}
const FADE = 46;

/** The same, up on the keyboard while that's there. */
function OverKeys({ rises, rests, ...foot }: FootProps & { rises: boolean }) {
  const keyboard = useAnimatedKeyboard();
  const risen = useSharedValue(rises ? 1 : 0);
  useEffect(() => {
    risen.set(withTiming(rises ? 1 : 0, { duration: 240, reduceMotion: ReduceMotion.Never }));
  }, [rises, risen]);
  const lift = useAnimatedStyle(() => ({
    transform: [{ translateY: -risen.get() * Math.max(0, keyboard.height.get() - rests + OVER_KEYS) }],
  }));
  return <Foot rests={rests} {...foot} style={lift} />;
}

const styles = StyleSheet.create({
  whole: { flex: 1 },
  page: { flex: 1, overflow: 'hidden' },
  veil: { position: 'absolute', top: 0, left: 0, right: 0 },
  bar: { position: 'absolute', left: 8, right: 8, height: BAR, flexDirection: 'row', alignItems: 'center' },
  button: { width: 48, height: BAR, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.45 },
  cannot: { opacity: 0.3 },
  // Between what's at either side, in the middle of the page whichever of those is wider.
  named: { position: 'absolute', left: 72, right: 72, alignItems: 'center' },
  along: { flex: 1, marginLeft: 8, marginRight: 20 },
  actions: { flexDirection: 'row', marginLeft: 'auto' },
  under: { position: 'absolute', left: EDGE, right: EDGE, height: UNDER },
  word: { height: BAR, paddingHorizontal: 12, justifyContent: 'center' },
  figures: { fontVariant: ['tabular-nums'] },
  heading: { paddingHorizontal: EDGE },
  title: { fontSize: TITLE.size, lineHeight: TITLE.line, fontWeight: '700', letterSpacing: TITLE.track },
  name: { paddingHorizontal: EDGE, paddingVertical: 0, includeFontPadding: false, textAlignVertical: 'top' },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: FADE - 2, paddingHorizontal: EDGE },
});
