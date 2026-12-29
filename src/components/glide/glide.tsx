import { router, useIsFocused, useRoute, type Href } from 'expo-router';
import {
  createContext,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ComponentRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { Dimensions, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type TextProps, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { makeMutable, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { initialWindowMetrics } from 'react-native-safe-area-context';

import { GoButton } from '@/components/one/controls';
import { seen } from '@/components/tabs/seen';
import type { AccentId } from '@/constants/accents';
import { setMoving } from '@/lib/at-rest';
import type { Fit } from '@/lib/one/scenes';
import type { Big, Lit } from '@/lib/tabs/near';
import type { Framing, View as Seen } from '@/lib/tabs/turntable';

/** Where something is on its page. */
export type Spot = { x: number; y: number; width: number; height: number };

/** What something that glides looks like, for the layer over the pages to draw it as it is there. */
export type Look =
  /** Text, so large, on lines so high. */
  | { of: 'text'; node: ReactElement<TextProps>; size: number; line: number }
  /** Anything else. The `same` picture on both pages, larger or smaller, isn't seen through while one takes the other's place. */
  | { of: 'view'; node: ReactElement; same?: boolean }
  /** The one main button. */
  | { of: 'button'; props: ComponentProps<typeof GoButton> }
  /** Giant letters, their foot so far down the page. */
  | { of: 'letters'; big: Big; dark: boolean; accent: AccentId; k: number; foot: number }
  /** A part of the body, near; how much more of their light its muscles show just now, and how much nearer it's come. */
  | { of: 'body'; lit: Lit; dark: boolean; accent: AccentId; fit: Fit; flare?: SharedValue<number>; zoom?: SharedValue<number> }
  /**
   * All of the body, seen through a `view` with the camera so. A near part goes to its own place on it and stays till the
   * page has `drawn` it live, along with that as it's scrolled, or comes from there.
   */
  | { of: 'stand'; view: Seen; framing?: Framing; drawn?: SharedValue<number>; scroll?: SharedValue<number> };

export type Piece = { spot: Spot; look: Look };
/** Something on its way from one page to the other, by its name there and on its `own`: as it was, as it's thought it will be, and as it is there. */
export type Gliding = { as: string; own: string; from: Piece; thought: Partial<Piece> | null; to: Piece | null };

type OnPage = { ref: RefObject<ComponentRef<typeof View> | null>; hidden: SharedValue<number>; look: Look | (() => Look); along: number };
const lookAt = ({ look }: OnPage) => (typeof look === 'function' ? look() : look);
type Paged = {
  name: string | undefined;
  /** The screen it's on. */
  route: string;
  /** What's on it comes in its own time: nothing covers it once it's there. */
  own: boolean;
  /** iOS has it as a sheet, which is gone to and left the system's way. */
  sheet: boolean;
  /** What's happened meanwhile is on it only once it's in view again. */
  late: boolean;
  root: ComponentRef<typeof View> | null;
  parts: Map<string, OnPage>;
  /** What's over it, on a view of its own, and a part of it too. */
  floats: Paged | null;
  /** This is over a page, and round it: all of the screen, where that has only a part of it. */
  around: boolean;
  /** 1 while it's away, 0 in its place. */
  away: SharedValue<number>;
  /** It has what's on it, and what of that isn't in its place yet. */
  ready: boolean;
  held: Set<symbol>;
  focused: boolean;
  /** Which it was of all that were gone to. */
  turn: number;
  /** The one it was come to from, and what came along: its name there, and here. */
  before: Paged | null;
  came: [there: string, here: string][];
};

/** A part by its name on its page. */
type Named = [as: string, piece: Piece];

export type Flight = {
  id: number;
  pieces: Gliding[];
  /** Giant letters in front of a body that's on its way: they go and come with their page, and still in front of it. */
  fronts: { from: Named[]; to: Named[] };
  from: Paged | null;
  to: Paged | null;
  back: boolean;
  /** The name of the page that comes, where it's more than just the next there is. */
  wants: string | undefined;
  change: () => unknown;
  /** It's changing: the page that comes can be there any time now. */
  changing: boolean;
  /** The page that comes was there, and drawn, before this one gave way to it. */
  under: boolean;
  /** The other page is there, and where everything is on it is known. */
  lands: boolean;
  /** 1 while what glides is what's seen, and not the pages' own. */
  on: SharedValue<number>;
};

/** So many frames, and a view that's new is there to be seen; and what's drawn on a canvas: Android takes longest. */
export const THERE = process.env.EXPO_OS === 'ios' ? 3 : 4;
export const DRAWN = THERE + 4;
/** The page's colour has come up over what's left when one page is changed for the other. */
export const COVER = 170;
/** A page that hasn't come by then isn't waited for: a new one is still being made, one that's been there would be back. */
const LONGEST = { new: 3000, back: 700 };

const pages = new Set<Paged>();
let turns = 0;
let flights = 0;
let flight: Flight | null = null;
/** The system has put up the screen that comes. */
let up = false;
/** Reduce Motion: one page fades to the other, and nothing glides. */
let still = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
function tell(next: Flight | null) {
  flight = next;
  setMoving(next !== null);
  listeners.forEach((listener) => listener());
}

export const useFlight = () => useSyncExternalStore(subscribe, () => flight);

/** One that's arrived is still drawn this long, till the pages have it all again: that reaches the screen a little after it's said. */
const HANDS_OVER = 50;
let ended: Flight | null = null;
export const useEnded = () => useSyncExternalStore(subscribe, () => ended);
/** Something's on its way to another page: nothing else can set off till that's there. */
export const isGliding = () => flight !== null && !flight.lands;
/** While it is, the other page comes at once under it. */
export const useGliding = () => useSyncExternalStore(subscribe, isGliding);

/** All of the screen a page is on. */
const screenOf = ({ root, floats }: Paged) => (floats?.around ? floats.root : root);

/** Where a part is on its page's screen, in its place there, whatever it's moved by just now. */
function spotOf(page: Paged, { ref, along }: OnPage): Spot | null {
  const [own, root] = [ref.current, screenOf(page)];
  if (!own || !root) return null;
  // What it's in may be scrolled, which its place there doesn't say.
  let [left, top] = [0, 0];
  for (let it = own.parentElement; it && it !== root; it = it.parentElement) {
    left += it.scrollLeft;
    top += it.scrollTop;
  }
  let spot: Spot | null = null;
  own.measureLayout(root, (x, y, width, height) => (spot = { x: x + along - left, y: y - top, width, height }));
  return spot;
}

const STATUS_BAR = initialWindowMetrics?.insets.top ?? 0;
/** A part as it is on its page, or on what floats over that, if it's in view: its middle is, under the status bar. */
function pieceOn(page: Paged | null, as: string): Piece | null {
  const on = page?.parts.has(as) ? page : (page?.floats ?? null);
  const part = on?.parts.get(as);
  const spot = on && part ? spotOf(on, part) : null;
  const middle = spot ? spot.y + spot.height / 2 : -1;
  if (!part || !spot || middle < STATUS_BAR || middle > Dimensions.get('window').height) return null;
  return { spot, look: lookAt(part) };
}

/** Another part of the body isn't the same thing: each fades with its own page. */
const meets = (a: Look, b: Look) => a.of !== 'body' || b.of !== 'body' || a.lit.near === b.lit.near;

/** The letters on a page that stay with it, where a body goes or comes from behind them. */
const frontsOf = (page: Paged | null, taken: string[], body: boolean): Named[] =>
  !page || !body
    ? []
    : [...page.parts].flatMap(([as, part]) => {
        const piece = lookAt(part).of === 'letters' && !taken.includes(as) ? pieceOn(page, as) : null;
        return piece ? [[as, piece]] : [];
      });
const frontsThere = (to: Paged | null, pieces: Gliding[]) =>
  frontsOf(to, pieces.map(({ as }) => as), pieces.some(({ from }) => from.look.of === 'stand'));

/** The page last gone to, of those that `is` true of. */
const last = (is: (page: Paged) => boolean) => [...pages].filter(is).sort((a, b) => b.turn - a.turn)[0] ?? null;

/**
 * What glides, by its name on the page that comes, and what's known of it there: nothing, or a part of it, till that
 * page is; or on one that's there already, what it will be by then. `from` is its name on this one, where that's another.
 */
export type Carry = Record<string, (Partial<Piece> & { from?: string }) | true>;

/** Back to a page, what came along from there is again what it was there. With nothing said, it's all that did. */
function goingBack(carry: Carry | undefined, came: Paged['came']): Carry {
  const all: Carry = carry ?? Object.fromEntries(came.map(([, here]) => [here, true]));
  return Object.fromEntries(
    Object.entries(all).map(([here, known]) => {
      const there = came.find(([, as]) => as === here)?.[0] ?? here;
      return [there, there === here ? known : { from: here, ...(known !== true && known) }];
    }),
  );
}

type How = {
  /** The page it sets off from, by name, where that isn't the one last gone to. */
  from?: string;
  /** On the way back it's what came along, unless it's said. */
  carry?: Carry;
  /** Changes one page for the other. False when there's nothing to change to after all. */
  change: () => unknown;
  /** The page that comes: the one this was come to from, or one of this name. Without it, the next there is. */
  to?: 'back' | (string & {});
};

/**
 * Goes from the page in view to another as one movement: what's on both glides from its place on the one to its place
 * on the other, over the pages, while the rest of the one fades and then the rest of the other comes. Both have to be
 * a `GlidePage`, and what glides a part of it by the same name (`Glides`). From a page that isn't one it's the
 * system's way, and so is the way back from one that wasn't come to like this.
 */
export function glide({ from: name, carry, change, to: goes }: How): void {
  // Still landing, it's near enough in its place.
  if (flight?.lands) arrived(flight.id);
  if (flight) return;
  const from = last((page) => (name ? page.name === name : page.focused));
  const back = goes === 'back';
  const before = from?.before && pages.has(from.before) ? from.before : null;
  if (!from || from.sheet || (back && !before)) {
    change();
    return;
  }
  const to = back ? before : goes ? last((page) => page.name === goes) : null;
  const goOn = back ? goingBack(carry, from.came) : (carry ?? {});
  const pieces = still
    ? []
    : Object.entries(goOn).flatMap(([as, known]) => {
        const { from: own = as, ...said } = known === true ? {} : known;
        const [is, there] = [pieceOn(from, own), pieceOn(to, as)];
        // On a page that's there already it's known what has nowhere to go: that stays. One that's late may have it yet.
        const nowhere = to && !there && (!to.late || to.parts.has(as));
        if (!is || nowhere || (there && !meets(is.look, there.look))) return [];
        return [{ as, own, from: is, thought: there || known !== true ? { ...there, ...said } : null, to: null }];
      });
  const fronts = {
    from: frontsOf(from, pieces.map(({ own }) => own), pieces.some((piece) => piece.from.look.of === 'body')),
    to: frontsThere(to, pieces),
  };
  tell({ id: ++flights, pieces, fronts, from, to, back, wants: back ? undefined : goes, change, changing: false, under: false, lands: false, on: makeMutable(0) });
}

/** Opens a page as one movement with the one in view: its name, and the main button, unless there's more that goes on to it. */
export const glideTo = (page: Href, carry: Carry = { name: true, go: true }): void =>
  glide({ carry, change: () => router.push(page) });

/** Back to the page before, the way it was come from. */
export const glideBack = (): void => glide({ to: 'back', change: () => router.back() });

/** Of many alike, those opened last: their names are parts of their page, for the way there and back. */
let opened: readonly string[] = [];
const KEPT = 12;
const openers = new Set<() => void>();
const onOpened = (listener: () => void) => {
  openers.add(listener);
  return () => {
    openers.delete(listener);
  };
};

function openIt(id: string, page: Href, carry?: Carry) {
  opened = [id, ...opened.filter((other) => other !== id)].slice(0, KEPT);
  openers.forEach((listener) => listener());
  // Once its name is a part of the page.
  requestAnimationFrame(() => glideTo(page, { name: { from: id }, ...carry }));
}

/** For one of many that each open a page of their own: how it does, and what its name goes there `as` (`Glides`). */
export function useOpens(id: string): { as: string | null; open: (page: Href, carry?: Carry) => void } {
  const is = useSyncExternalStore(onOpened, () => opened.includes(id));
  return { as: is ? id : null, open: (page, carry) => openIt(id, page, carry) };
}

/** Whether that's a way of its own, and not the system's. */
export const glidesBack = (): boolean => {
  if (flight?.lands) arrived(flight.id);
  const from = last((page) => page.focused);
  return !!from?.before && pages.has(from.before);
};

/** The layer has everything drawn as it is on the page, and that's being covered. */
export async function setOff(id: number) {
  await new Promise((done) => setTimeout(done, COVER));
  if (flight?.id !== id) return;
  hide(flight.to, flight);
  flight.to?.away.set(1);
  up = false;
  tell({ ...flight, changing: true, under: !!flight.from?.own && isThere(flight.to) });
  setTimeout(() => land(id), LONGEST[flight.back ? 'back' : 'new']);
  let went = false;
  try {
    went = (await flight.change()) !== false;
  } finally {
    // Nowhere to go: it all goes back to where it was.
    if (!went && flight?.id === id) tell({ ...flight, to: flight.from });
    settle();
  }
}

/** On the page that comes, what's still on its way there isn't seen yet. */
const hide = (page: Paged | null, { pieces, fronts }: Pick<Flight, 'pieces' | 'fronts'>) =>
  [page, page?.floats].forEach((on) =>
    on?.parts.forEach(({ hidden }, as) =>
      hidden.set(pieces.some((piece) => piece.as === as) || fronts.to.some(([name]) => name === as) ? 1 : 0),
    ),
  );
const NONE = { pieces: [], fronts: { from: [], to: [] } };

/** Whether this page is the one that's waited for, just made. */
const isNext = (page: Paged | null) =>
  !!flight && !flight.to && !flight.back && (flight.wants === undefined ? flight.changing : flight.wants === page?.name);

/** Whether a part on a page is still on its way there. */
const awaited = (page: Paged | null, as: string) =>
  !!flight?.changing && (flight.to === page || isNext(page)) && flight.pieces.some((piece) => piece.as === as);

/** For every stack. The router has gone to a screen a few frames before the system has it up, and till then the other is seen. */
export const screenListeners = {
  transitionEnd: ({ data }: { data: { closing: boolean } }) => {
    if (data.closing) return;
    up = true;
    settle();
  },
};

const isThere = (page: Paged | null): page is Paged => !!page?.ready && page.held.size === 0;

/** Lands once the other page is there, with what's on it drawn. */
function settle() {
  if (!flight?.changing || flight.lands || !isThere(flight.to) || !(flight.to.focused || flight.to === flight.from)) return;
  if (!up && flight.to.route !== flight.from?.route) return;
  const { id, to, under } = flight;
  const wait = (frames: number) => {
    if (flight?.id !== id || flight.to !== to || !isThere(to)) return;
    if (frames === 0) land(id);
    else requestAnimationFrame(() => wait(frames - 1));
  };
  // One that was under it is seen as soon as that's gone.
  wait(under ? 1 : THERE);
}

function land(id: number) {
  if (flight?.id !== id || flight.lands) return;
  // One that never came isn't where anything can go.
  const to = flight.to?.focused || flight.to === flight.from ? flight.to : null;
  const pieces = flight.pieces.map((piece) => {
    const there = pieceOn(to, piece.as);
    return { ...piece, to: there && meets(piece.from.look, there.look) ? there : null };
  });
  const fronts = { ...flight.fronts, to: frontsThere(to, pieces) };
  hide(to, { pieces: pieces.filter((piece) => piece.to), fronts });
  tell({ ...flight, to, pieces, fronts, lands: true });
}

/** Everything's in its place, and the pages have it again. */
export function arrived(id: number) {
  if (flight?.id !== id) return;
  const { from, to, back, pieces, on } = flight;
  if (to && !back && to !== from) {
    const there = !!from && pages.has(from);
    to.before = there ? from : (from?.before ?? null);
    to.came = there ? pieces.flatMap(({ as, own, to }) => (to ? [[own, as]] : [])) : [];
  }
  // Both in one go, also where it's cut short: twice what's half see-through is brighter.
  on.set(0);
  for (const page of [from, to]) {
    page?.away.set(0);
    hide(page, NONE);
  }
  ended = flight;
  setTimeout(() => {
    if (ended?.id !== id) return;
    ended = null;
    listeners.forEach((listener) => listener());
  }, HANDS_OVER);
  tell(null);
}

/** What hides each of these on a page. */
export const hiding = (page: Paged | null, names: string[]) =>
  names.flatMap((name) => (page?.parts.get(name) ?? page?.floats?.parts.get(name))?.hidden ?? []);

export function useStillness() {
  const is = useReducedMotion();
  useEffect(() => {
    still = is;
  }, [is]);
}

type Its = Pick<Paged, 'route'> & Partial<Pick<Paged, 'name' | 'own' | 'sheet' | 'late' | 'floats' | 'around'>>;
/** A page as it's made. The one that's waited for is still away. */
function made(its: Its): Paged {
  const page: Paged = {
    ...{ name: undefined, own: false, sheet: false, late: false, floats: null, around: false, ...its },
    ...{ root: null, parts: new Map(), away: makeMutable(0) },
    ...{ ready: false, held: new Set(), focused: false, turn: 0, before: null, came: [] },
  };
  if (isNext(page)) page.away.set(1);
  return page;
}

function isIn(page: Paged, root: ComponentRef<typeof View> | null) {
  page.root = root;
}

/** Its view is there. */
function opens(page: Paged, root: ComponentRef<typeof View> | null): () => void {
  isIn(page, root);
  // One that takes another's place on its screen is left the way that one was come to.
  const other = last(({ name, route }) => name === page.name && route === page.route);
  if (other) page.before = other.before;
  pages.add(page);
  if (flight && isNext(page)) tell({ ...flight, to: page });
  return () => {
    pages.delete(page);
  };
}

function stands(page: Paged, ready: boolean, focused: boolean) {
  if (focused && !page.focused) page.turn = ++turns;
  Object.assign(page, { ready, focused });
  settle();
}

const Context = createContext<Paged | null>(null);
const Floating = createContext<Paged | null>(null);

/** What's over other pages. Its view is given what's returned with it. */
function useOver(around: boolean) {
  const { key } = useRoute();
  const [page] = useState(() => made({ route: key, around }));
  const root = useRef<ComponentRef<typeof View>>(null);
  useLayoutEffect(() => isIn(page, root.current), [page]);
  return [page, root] as const;
}

/** The tabs, and what floats over all of them: whichever's in view, that's a part of it too. */
export function GlideTabs({ floats, children }: { floats: ReactElement; children: ReactNode }) {
  const [page, root] = useOver(false);
  return (
    <>
      <Floating value={page}>{children}</Floating>
      <Context value={page}>
        <View ref={root} collapsable={false} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          {floats}
        </View>
      </Context>
    </>
  );
}

/** A screen its page has only a part of, under what's at its `top`: that's a part of the page too. */
export function GlideUnder({ top, children, ...view }: ViewProps & { top: ReactElement }) {
  const [page, root] = useOver(true);
  return (
    <View ref={root} collapsable={false} {...view}>
      <Context value={page}>{top}</Context>
      <Floating value={page}>{children}</Floating>
    </View>
  );
}

type PageProps = ViewProps & {
  name?: string;
  own?: boolean;
  sheet?: boolean;
  late?: boolean;
  /** It has what's on it: until then nothing comes to it. */
  ready?: boolean;
};

/** A page that others glide to and from: all of a screen, or what `GlideUnder` leaves of one. */
export function GlidePage({ name, own = false, sheet = false, late = false, ready = true, children, ...view }: PageProps) {
  const focused = useIsFocused();
  const { key } = useRoute();
  const floats = use(Floating);
  const [page] = useState(() => made({ name, route: key, own, sheet, late, floats }));
  const root = useRef<ComponentRef<typeof View>>(null);
  useLayoutEffect(() => opens(page, root.current), [page]);
  useEffect(() => stands(page, ready, focused), [page, ready, focused]);
  return (
    <Context value={page}>
      <View ref={root} collapsable={false} {...view}>
        {children}
      </View>
    </Context>
  );
}

function letGo(page: Paged | null, held: symbol) {
  if (page?.held.delete(held)) settle();
}

/** Something on a page that has to find its place first: nothing comes to the page till what's given back is called. */
export function useHeld(): () => void {
  const page = use(Context);
  const [mine] = useState(() => Symbol());
  useLayoutEffect(() => {
    page?.held.add(mine);
    return () => letGo(page, mine);
  }, [page, mine]);
  return () => letGo(page, mine);
}

/** Whether nothing's on its way any more, or it's landing: then what comes to a page can be seen. */
export function useLanded(): boolean {
  const flight = useFlight();
  const [landed, setLanded] = useState(false);
  const is = !flight || flight.lands;
  if (is && !landed) setLanded(true);
  return landed || is;
}

/** So little that it can't be seen, though iOS still gives it the touches that are meant for it; and as good as all there: Android's canvases blink on the way from 1. */
const UNSEEN = 0.011;
const SEEN = process.env.EXPO_OS === 'android' ? 0.999 : 1;

type GlidesProps = {
  /** What it is on both pages. Null while it's only one of many like it. */
  as: string | null;
  style?: StyleProp<ViewStyle>;
  /** How it looks, where that isn't told by what's in it; or how it would by now, where the page stands still out of view. */
  look?: Look | (() => Look);
  /** How far along it is from where it's laid out, on something that's been moved. */
  along?: number;
  /**
   * Text, the main button, or anything else that's drawn the same wherever it is. How it's laid out goes on this. Text
   * has a line height of its own: without one Android sets it lower, and it wouldn't cross with the other page's in place.
   */
  children: ReactElement;
};

/** Something on a page that glides to where it is on another. */
export function Glides({ as, ...of }: GlidesProps) {
  if (as !== null) return <Part as={as} {...of} />;
  return of.style ? <View style={of.style}>{of.children}</View> : of.children;
}

function Part({ as, style, look: told, along = 0, children }: GlidesProps & { as: string }) {
  const page = use(Context);
  const { fontScale } = useWindowDimensions();
  const look = told ?? lookOf(children, fontScale);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [first] = useState(() => (awaited(page, as) ? 1 : 0));
  const hidden = useSharedValue(first);
  const latest = useRef<OnPage | null>(null);
  useLayoutEffect(() => {
    if (latest.current) Object.assign(latest.current, { look, along });
    else latest.current = { ref, hidden, look, along };
  });
  useLayoutEffect(() => {
    const part = latest.current;
    if (!page || !part) return;
    page.parts.set(as, part);
    return () => {
      if (page.parts.get(as) === part) page.parts.delete(as);
    };
  }, [page, as]);
  const drawn = typeof look !== 'function' && (look.of === 'letters' || look.of === 'body');
  const unseen = typeof look !== 'function' && look.of === 'text' ? 0 : UNSEEN;
  const shown = useAnimatedStyle(() => {
    const away = hidden.get() === 1;
    return drawn ? seen(away ? 0 : 1) : { opacity: away ? unseen : SEEN };
  });
  return (
    <Animated.View ref={ref} collapsable={false} pointerEvents={drawn ? 'none' : undefined} style={[style, shown]}>
      {children}
    </Animated.View>
  );
}

function lookOf(node: ReactElement, fontScale: number): Look {
  if (node.type === GoButton) return { of: 'button', props: node.props as ComponentProps<typeof GoButton> };
  if (node.type !== Text) return { of: 'view', node };
  const { style, allowFontScaling = true, maxFontSizeMultiplier } = (node as ReactElement<TextProps>).props;
  const { fontSize = 14, lineHeight = fontSize * 1.2 } = StyleSheet.flatten(style) ?? {};
  const scale = allowFontScaling ? Math.min(maxFontSizeMultiplier || Infinity, fontScale) : 1;
  return { of: 'text', node: node as ReactElement<TextProps>, size: fontSize * scale, line: lineHeight * scale };
}

type AwayProps = ComponentProps<typeof Animated.View> & {
  /** How far down it goes. */
  by: number;
  /** It goes out of sight too, where nothing covers the page. */
  fades?: boolean;
};

/** A part of a page that goes a little down it as the page is left, and comes up again as that's come to. */
export function Away({ by, fades = false, style, ...view }: AwayProps) {
  const page = use(Context);
  const calm = useReducedMotion();
  const away = page?.away;
  const goes = useAnimatedStyle(() => {
    const is = away?.get() ?? 0;
    return { opacity: fades ? 1 - is : 1, transform: [{ translateY: calm ? 0 : by * is }] };
  });
  return <Animated.View {...view} style={[style, goes]} />;
}
