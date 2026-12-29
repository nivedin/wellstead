import { Canvas, createPicture, Group, Paint, Picture, Skia, type SkPaint, type SkPicture } from '@shopify/react-native-skia';
import {
  cloneElement,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { BackHandler, DeviceEventEmitter, PixelRatio, StyleSheet, useWindowDimensions, View, type TextProps, type ViewStyle } from 'react-native';
import Animated, {
  LayoutAnimationConfig,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { FullWindowOverlay } from 'react-native-screens';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { GoButton } from '@/components/one/controls';
import { drawFigure } from '@/components/one/number';
import { usePaper } from '@/components/one/paper';
import { type } from '@/components/one/pictures';
import { taken } from '@/components/tabs/close-art';
import { Body, CAP, clockSays, inkFor, LOWER, middleOf, UNDER } from '@/components/tabs/close-up';
import { asName, asNumber, bearing, drawCloser, wideCloser, type Written } from '@/components/tabs/lettering';
import { EDGE } from '@/components/tabs/parts';
import { covers, seen } from '@/components/tabs/seen';
import { along, beside, between, crossed, glided, mix, sized } from '@/lib/glide';
import { STAGE } from '@/lib/one/camera';
import { clockOf, lettersOf, totalOf } from '@/lib/tabs/letters';
import { behind } from '@/lib/tabs/near';
import { ALL, placeIn, TURNED } from '@/lib/tabs/turntable';
import { formatDuration } from '@/lib/units';

import {
  arrived,
  COVER,
  DRAWN,
  hiding,
  setOff,
  THERE,
  useEnded,
  useFlight,
  useStillness,
  type Flight,
  type Gliding,
  type Look,
  type Piece,
  type Spot,
} from './glide';

const IOS = process.env.EXPO_OS === 'ios';
/** A frame that took longer counts as this long: it goes on from where it was, rather than jump. */
const LONG = 34;
/** How long each takes, in seconds, and what's under them on either page. */
const SECS = { text: 0.46, button: 0.5, view: 0.5, body: 0.6, leaves: 0.4, comes: 0.5 };
/** Everything's in its place, and so is the page, this long after that was there: longer only for a body that's still being made. */
const LANDS = 700;
const LATEST = 2400;
/** The page that comes has all its light after so long, and takes touches a little before what glides is still. */
const LIFTS = 320;
/** What has nowhere to go fades. */
const FADES = 170;

/** Over the pages while one is changed for another: what glides between them. */
export function GlideLayer() {
  useStillness();
  const flight = useFlight();
  const ended = useEnded();
  if (!flight && !ended) return null;
  const over = [ended, flight].map((it) => it && <Over key={it.id} flight={it} over={it === ended} />);
  return IOS ? <FullWindowOverlay>{over}</FullWindowOverlay> : over;
}

/** Whether both pages have the same part of the body, in the same place. */
function same({ from: { look: a }, to }: Gliding): boolean {
  const b = to?.look;
  if (a.of !== 'body' || b?.of !== 'body') return false;
  const apart = [(a.fit.k - b.fit.k) * STAGE.width, a.fit.x - b.fit.x, a.fit.y - b.fit.y];
  return a.lit.near === b.lit.near && apart.every((by) => Math.abs(by) < 0.5);
}

/** Loops rather than calls: a function with nothing of its own is taken out of the worklet it's in by the compiler, and can't be called there. */
function setAll(all: SharedValue<number>[], to: number) {
  'worklet';
  for (const value of all) value.set(to);
}

function areThere(all: SharedValue<number>[]): boolean {
  'worklet';
  for (const value of all) if (value.get() < 1) return false;
  return true;
}

/** One that isn't nearer than it stands there. */
const still = (piece: Gliding) => same(piece) && piece.from.look.of === 'body' && !piece.from.look.zoom;

const shrinks = ({ from, to }: Gliding) => from.look.of === 'body' && to?.look.of === 'view';

/** A second tap this soon after the first is one too many: it was never meant for what's come there. */
const SLIP = 500;

type Times = {
  /** How long it's been on its way, in ms; and when in that the other page was there, or -1. */
  ms: SharedValue<number>;
  known: SharedValue<number>;
  /** 1 once it's what's seen, and no longer the one on the page: never both, as what's half see-through would be twice as bright. */
  on: SharedValue<number>;
};

function Over({ flight, over }: { flight: Flight; over: boolean }) {
  const { id, pieces, fronts, from, to, back, lands, on } = flight;
  const paper = usePaper();
  const frames = useSharedValue(0);
  const ms = useSharedValue(0);
  const known = useSharedValue(-1);
  // What's drawn on a canvas sets off a little after the rest, once it's there; and so does all that's under it.
  const drawnMs = useSharedValue(0);
  const drawnKnown = useSharedValue(-1);
  const drawnOn = useSharedValue(0);
  const [off, setItsOff] = useState(false);
  const [slipped, setSlipped] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlipped(true), SLIP);
    return () => clearTimeout(timer);
  }, []);
  const leaves = from?.away;
  const comes = to?.away;
  const [out] = useState(() => {
    const drawn = pieces.filter(({ from }) => isDrawn(from.look));
    return {
      views: hiding(from, pieces.filter((piece) => !drawn.includes(piece)).map(({ own }) => own)),
      drawn: hiding(from, [...drawn.map(({ own }) => own), ...fronts.from.map(([as]) => as)]),
    };
  });
  const into = hiding(to, [...pieces.map(({ as }) => as), ...fronts.to.map(([as]) => as)]);
  // The same picture in the same place is the page's again at once: what comes over it can be seen. A small body comes
  // up with its page, as the near one goes to it.
  const stays = hiding(to, pieces.filter((piece) => still(piece) || shrinks(piece)).map(({ as }) => as));
  const made = pieces.flatMap(({ to }) => (to?.look.of === 'stand' && to.look.drawn) || []);
  const own = !!to?.own;

  const begins = () => setItsOff(true);
  const changes = () => {
    setOff(id);
  };
  const ends = () => arrived(id);
  useFrameCallback(({ timeSincePreviousFrame }) => {
    const n = frames.get() + 1;
    frames.set(n);
    if (n < THERE) return;
    if (n === THERE) {
      on.set(1);
      setAll(out.views, 1);
      scheduleOnRN(begins);
      return;
    }
    // It has ended.
    if (on.get() === 0) return;
    const took = Math.min(LONG, timeSincePreviousFrame ?? 0);
    ms.set(ms.get() + took);
    if (n <= DRAWN) {
      if (n < DRAWN) return;
      drawnOn.set(1);
      setAll(out.drawn, 1);
      scheduleOnRN(changes);
      return;
    }
    const now = drawnMs.get() + took;
    drawnMs.set(now);
    leaves?.set(glided(now, SECS.leaves));
    const at = drawnKnown.get();
    if (at < 0) return;
    comes?.set(1 - glided(now - at, SECS.comes));
    if (now < at + LANDS || (now < at + LATEST && !areThere(made))) return;
    on.set(0);
    setAll(into, 0);
    scheduleOnRN(ends);
  });
  const begun = useEffectEvent(() => {
    scheduleOnUI(() => {
      'worklet';
      known.set(ms.get());
      drawnKnown.set(drawnMs.get());
      setAll(stays, 0);
    });
  });
  useEffect(() => {
    if (lands) begun();
  }, [lands]);
  // Android's back waits for the page it's to go back from, and is then heard there. On a way back it was one too many.
  const waits = useRef(false);
  const backs = useEffectEvent(() => {
    if (lands) arrived(id);
    else waits.current = !back;
    return !lands;
  });
  useEffect(() => {
    const pressed = BackHandler.addEventListener('hardwareBackPress', () => backs());
    return () => pressed.remove();
  }, []);
  useEffect(() => {
    if (!lands || over || !waits.current) return;
    const timer = setTimeout(() => DeviceEventEmitter.emit('hardwareBackPress'), LIFTS);
    return () => clearTimeout(timer);
  }, [lands, over]);

  /** How much of the page that comes is seen, once that's there. */
  const lifted = useDerivedValue(() => {
    const at = drawnKnown.get();
    return at < 0 ? 0 : own ? 1 : 1 - (1 - between(drawnMs.get() - at, 0, LIFTS)) ** 2;
  });
  const covered = useAnimatedStyle(() => covers(between(drawnMs.get(), 0, COVER) * (1 - lifted.get())));
  const goes = useDerivedValue(() => ({ light: drawnOn.get() * (1 - between(drawnMs.get(), 0, COVER)), y: glided(drawnMs.get(), SECS.leaves) }));
  const arrives = useDerivedValue(() => {
    const at = drawnKnown.get();
    return { light: lifted.get(), y: at < 0 ? 1 : 1 - glided(drawnMs.get() - at, SECS.comes) };
  });
  const all = useAnimatedStyle(() => seen(on.get()));
  const times = { ms, known, on, lands, off };
  const drawn = { ms: drawnMs, known: drawnKnown, on: drawnOn, lands, off };
  const those = (of: Look['of'][], draw: (piece: Gliding) => ReactNode) =>
    pieces.filter(({ from, thought, to }) => of.includes(kindOf(from, to ?? thought))).map(draw);
  return (
    <View
      // Once the other page is there it takes touches: what glides is nearly in its place.
      pointerEvents={over || (lands && slipped) ? 'none' : 'auto'}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: paper.page }, covered]} />
      <LayoutAnimationConfig skipEntering>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, all]}>
          {those(['body'], (piece) => <Goes key={piece.as} piece={piece} {...drawn} />)}
          {those(['stand'], (piece) => <Returns key={piece.as} piece={piece} {...drawn} />)}
          {fronts.from.map(([as, piece]) => <Front key={as} piece={piece} at={goes} />)}
          {fronts.to.map(([as, piece]) => <Front key={`to ${as}`} piece={piece} comes at={arrives} />)}
          {those(['letters'], (piece) => <Letters key={piece.as} piece={piece} {...(isDrawn(piece.from.look) ? drawn : times)} />)}
          {those(['view'], (piece) => <Thing key={piece.as} piece={piece} {...times} />)}
          {those(['text'], (piece) => <Words key={piece.as} piece={piece} {...times} />)}
          {those(['button'], (piece) => <Button key={piece.as} piece={piece} {...times} />)}
        </Animated.View>
      </LayoutAnimationConfig>
    </View>
  );
}

/** Whether it's drawn on a canvas on its page, and not a view there. */
const isDrawn = ({ of }: Look) => of === 'letters' || of === 'body';

/** What something is drawn as on its way: giant letters, if it's those on either page. */
const kindOf = (from: Piece, to: Partial<Piece> | null) => (to?.look?.of === 'letters' ? 'letters' : from.look.of);

type Props = Times & { piece: Gliding; lands: boolean; off: boolean };

/** Where a line of text is: its left edge, the middle of its first line, and how large it is. */
const lineOf = ({ spot, look }: Piece) => {
  const { size, line } = look.of === 'text' ? look : { size: spot.height, line: spot.height };
  return { x: spot.x, y: spot.y + line / 2, size, line };
};
const whole = (piece: Partial<Piece> | null): Piece | null => (piece?.spot && piece.look ? (piece as Piece) : null);

/** What a piece of text says. */
function saidBy(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(saidBy).join('');
  return node && typeof node === 'object' && 'props' in node ? saidBy((node as ReactElement<TextProps>).props.children) : '';
}

/** A line's room, and a pixel more: Android cuts one that has exactly what it takes, where that isn't whole pixels. */
const roomIn = ({ width }: Spot) => width + 1 / PixelRatio.get();

/** What both say, or one says and the other begins with. */
function sharedBy(a: Look, b: Look | undefined): string {
  if (a.of !== 'text' || b?.of !== 'text') return '';
  const [one, other] = [saidBy(a.node), saidBy(b.node)];
  return other.startsWith(one) ? one : one.startsWith(other) ? other : '';
}

/** How wide what's in a view is, once it's laid out, whatever it's been made on its way. */
function useWidth(of: unknown) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const width = useSharedValue(0);
  useLayoutEffect(() => {
    if (ref.current) width.set(ref.current.offsetWidth);
  }, [of, width]);
  return [ref, width] as const;
}

type SaidProps = {
  node: ReactElement<TextProps>;
  shared: string;
  measured: RefObject<ComponentRef<typeof View> | null>;
  style: ComponentProps<typeof Animated.View>['style'];
};

/** One page's text, and what's measured of it: as much as the other says too. */
function Said({ node, shared, measured, style }: SaidProps) {
  return (
    <>
      <Animated.View style={[styles.placed, style]}>{node}</Animated.View>
      {shared !== '' && (
        <View style={[styles.placed, styles.unseen]}>
          <View ref={measured}>{saidBy(node) === shared ? node : cloneElement(node, undefined, shared)}</View>
        </View>
      )}
    </>
  );
}

/** A line of text, on its way to being that of another page. */
function Words({ piece: { from, thought, to }, ms, known, lands }: Props) {
  const next = to ?? whole(thought);
  const a = lineOf(from);
  const b = whole(thought) ? lineOf(whole(thought)!) : null;
  const c = to ? lineOf(to) : null;
  const goes = next ? lineOf(next) : null;
  const gone = lands && !to;
  const [was, is] = [from.look, next?.look];
  // The same words are as wide as each other on the way, whichever is seen.
  const shared = sharedBy(was, is);
  const [ownRef, ownWidth] = useWidth(from);
  const [otherRef, otherWidth] = useWidth(next);
  const grows = !!goes && goes.size > a.size;

  const at = useDerivedValue(() => {
    const [now, when] = [ms.get(), known.get()];
    const go = (of: 'x' | 'y') => along(now, SECS.text, a[of], b && b[of], c && c[of], when);
    const [log, thought, to] = [Math.log(a.size), b && Math.log(b.size), c && Math.log(c.size)];
    const share = b ? glided(now, SECS.text) : c && when >= 0 ? glided(now - when, SECS.text) : 0;
    const wide = [ownWidth.get(), otherWidth.get()];
    const [from, into] = [wide[0] / a.size, goes ? wide[1] / goes.size : 0];
    return {
      x: go('x'),
      y: go('y'),
      size: Math.exp(along(now, SECS.text, log, thought, to, when)),
      share,
      fades: gone ? 1 - between(now - when, 0, FADES) : 1,
      wide: shared && from > 0 && into > 0 && Math.abs(from / into - 1) < 0.25 ? [mix(from, into, share) / from, mix(from, into, share) / into] : [1, 1],
    };
  });
  const wasStyle = useAnimatedStyle(() => {
    const { x, y, size, share, wide, fades } = at.get();
    const scale = size / a.size;
    return {
      opacity: fades * (goes ? crossed(share, grows).was : 1),
      transform: [{ translateX: x - a.x }, { translateY: y - a.y }, { scaleX: scale * wide[0] }, { scaleY: scale }],
    };
  });
  const isStyle = useAnimatedStyle(() => {
    if (!goes) return { opacity: 0, transform: [] };
    const { x, y, size, share, wide } = at.get();
    const scale = size / goes.size;
    return {
      opacity: gone ? 0 : crossed(share, grows).is,
      transform: [{ translateX: x - goes.x }, { translateY: y - goes.y }, { scaleX: scale * wide[1] }, { scaleY: scale }],
    };
  });
  const box = ({ spot }: Piece, { line }: { line: number }): ViewStyle => ({
    left: spot.x,
    top: spot.y,
    maxWidth: roomIn(spot),
    transformOrigin: [0, line / 2, 0],
  });
  return (
    <>
      {was.of === 'text' && <Said node={was.node} shared={shared} measured={ownRef} style={[box(from, a), wasStyle]} />}
      {next && goes && is?.of === 'text' && (
        <Said node={is.node} shared={shared} measured={otherRef} style={[box(next, goes), isStyle]} />
      )}
    </>
  );
}

/** How far a line's foot is under its middle, as a share of its size. */
const FOOT = IOS ? 0.3555 : 0.3415;
/** The page's own text takes over from the letters once they're as small. */
const TAKES = { in: [420, 520], out: [470, 580] } as const;
/**
 * On the way back they're there under it at once, and it's gone after this long, over the last of it. They set off only
 * then: what's drawn on a canvas is a frame or two behind a text that's moved, and both would be seen.
 */
const SWAPS = { ms: 60, over: 20 };
/** How long the letters take to stand close, once they have. */
const CLOSES = 0.38;

type LettersLook = Extract<Look, { of: 'letters' }>;

/** Giant letters that keep together: how far along their line they start, and how wide they are for their size. */
type Drawn = { text: string; near: SkPicture; x: number; wide: number; draw: (paint: SkPaint) => SkPicture };
/** A line of them, its foot so far down the page; a total's word, which its page says on its own, is one too. */
type DrawnLine = { text: string; y: number; parts: Drawn[]; word?: boolean };

/**
 * Giant letters as their page has them: how large they are, how far down they go, and each line of them. A clock `says`
 * the time it said, and the figures of a total that another page says too go there one by one, as they stand further
 * apart in text.
 */
function drawnAs({ big, dark, accent, k, foot }: LettersLook, width: number, says: string): { size: number; height: number; lines: DrawnLine[] } {
  if (big.kind === 'clock') {
    const { size, figures } = clockOf(says || timeOf(big.startedAt), width - 2 * EDGE, type.widths, k);
    const x = EDGE - bearing('0') * size;
    const draw = (paint: SkPaint) =>
      createPicture((canvas) => figures.forEach((f) => drawFigure(canvas, f.char, x + f.x, foot - f.over, size, paint, type.figures)));
    const text = figures.map((f) => f.char).join('');
    const last = figures[figures.length - 1];
    const wide = last.x / size + type.widths[last.char];
    const near = draw(inkFor('clock', dark, -CAP * 100, 0, width, accent));
    return { size, height: foot + UNDER * size, lines: [{ text, y: foot, parts: [{ text, near, x: 0, wide, draw }] }] };
  }
  const { size, lines } = (big.kind === 'total' ? totalOf : lettersOf)(big.text, width - 2 * EDGE, wideCloser, k);
  const ink = inkFor(big.kind, dark, foot - lines[0].over - CAP * size, foot, width);
  const written = writtenAs(big);
  /** What's in a line from its letter `from` to its letter `to`. */
  const part = (line: string, from: number, to: number, y: number, alone = false): Drawn => {
    const text = line.slice(from, to);
    const x = from > 0 ? (wideCloser(line.slice(0, to)) - wideCloser(text)) * size : 0;
    return {
      text,
      x,
      // One figure is as wide in either.
      wide: alone ? 1 : wideCloser(text),
      near: createPicture((canvas) => drawCloser(canvas, text, size, EDGE + x, y, ink)),
      draw: (paint) => createPicture((canvas) => written.draw(canvas, text, size, EDGE + x, y, paint)),
    };
  };
  return {
    size,
    height: foot + UNDER * size,
    lines: lines.flatMap(({ text, over }): DrawnLine[] => {
      const y = foot - over;
      const ends = big.kind === 'total' ? text.lastIndexOf(' ') : -1;
      if (ends < 0) return [{ text, y, parts: [part(text, 0, text.length, y)] }];
      const figures = text.slice(0, ends);
      const each = figures === says ? [...figures].map((_, i) => part(text, i, i + 1, y, true)) : [part(text, 0, ends, y)];
      return [
        { text: figures, y, parts: each },
        { text: text.slice(ends + 1), y, parts: [part(text, ends + 1, text.length, y)], word: true },
      ];
    }),
  };
}

/** How the text they go to be, or come from, has its letters. */
const writtenAs = (big: LettersLook['big']): Written => (big.kind === 'total' ? asNumber : asName);

/** Letters that keep together, on a line, where they are on it as giant ones, and as text; both at size 1. */
type Part = { near: SkPicture; apart: SkPicture; x: { near: number; apart: number }; wide: { near: number; apart: number } };
/** Where a line starts in the one line of text; and between what shares of the way there it goes, if it has no place in that. */
type Line = { parts: Part[]; y: number; before: number; goes: readonly [number, number] | null };

/** The same lines, and where each is in the one line of text they go to be, or come from: so large, and with so much room. */
function linesOf(lines: DrawnLine[], large: number, written: Written | null, { words, room, size }: { words: string; room: number; size: number }, ink: string): Line[] {
  const plain = Skia.Paint();
  plain.setAntiAlias(true);
  plain.setColor(Skia.Color(ink));
  let read = 0;
  return lines.map(({ text, y, parts, word }) => {
    const starts = written && !word ? words.indexOf(text, read) : -1;
    if (starts >= 0) read = starts + text.length;
    /** How far a letter's own edge is from the first one's, as text. */
    const from = (line: string, i: number) => (written && i > 0 ? written.edge(line, i) - written.edge(line, 0) : 0);
    const own = written?.wide(text) ?? 0;
    const before = from(words, starts);
    // One the text has no room for, or that it says in another way, goes before it's there; a total's word at once, as
    // the number grows into its place.
    const fits = !written || (starts >= 0 && (before + own) * size <= room + 6);
    let said = 0;
    return {
      y,
      before,
      goes: fits ? null : word ? [0, 0.22] : [0.4, 0.75],
      parts: parts.map(({ text: its, near, x, wide, draw }) => {
        const one = parts.length > 1;
        const at = { near: x / large, apart: one ? from(text, said) : x / large };
        said += its.length;
        return { near, apart: draw(plain), x: at, wide: { near: wide, apart: one || !written ? wide : written.wide(its) } };
      }),
    };
  });
}

const timeOf = (startedAt: number) => formatDuration((Date.now() - startedAt) / 1000);

type FrontProps = { piece: Piece; comes?: boolean; at: Readonly<SharedValue<{ light: number; y: number }>> };

/** Giant letters that stay with their page, in front of what passes behind them. */
function Front({ piece: { spot, look }, comes = false, at }: FrontProps) {
  const { width } = useWindowDimensions();
  // A page that comes has the time as it is by now.
  const [says] = useState(() => (comes ? '' : clockSays()));
  const { height, lines } = useMemo(() => drawnAs(look as LettersLook, width, says), [look, width, says]);
  const style = useAnimatedStyle(() => {
    const { light, y } = at.get();
    return { ...seen(light), transform: [{ translateY: LOWER * y }] };
  });
  return (
    <Animated.View style={[styles.letters, { top: spot.y, height: Math.ceil(height) }, style]}>
      <Canvas colorSpace="srgb" style={StyleSheet.absoluteFill}>
        {lines.flatMap(({ parts }, i) => parts.map(({ near }, n) => <Picture key={`${i} ${n}`} picture={near} />))}
      </Canvas>
    </Animated.View>
  );
}

/** Giant letters on their way to being one line of a page's text, or the other way: drawn anew at every size. */
function Letters({ piece: { from, thought, to }, ms, known, on, lands }: Props) {
  const joins = from.look.of === 'letters';
  const next = to ?? whole(thought);
  const letters = (joins ? from : next)!;
  const text = joins ? next : from;
  const look = letters.look as LettersLook;
  const { ink } = usePaper();
  const { width } = useWindowDimensions();
  const words = text?.look.of === 'text' ? saidBy(text.look.node) : '';
  const room = text?.spot.width ?? 0;
  const t = text && lineOf(text);
  const thoughtText = joins && whole(thought) ? lineOf(whole(thought)!) : null;
  const toText = joins && to ? lineOf(to) : null;
  const size = t?.size ?? 0;
  const clock = look.big.kind === 'clock';
  const [says] = useState(() => (joins ? clockSays() : words));
  const [textRef, textWidth] = useWidth(text);

  const { lines, large, height, inset, takes } = useMemo(() => {
    const drawn = drawnAs(look, width, clock ? says : words);
    const written = clock ? null : writtenAs(look.big);
    return {
      large: drawn.size,
      height: drawn.height,
      lines: linesOf(drawn.lines, drawn.size, written, { words, room, size }, ink),
      /** From where the text starts to its first letter's own edge, and all the room it takes, at size 1. */
      inset: written ? written.edge(words, 0) : bearing('0'),
      takes: written ? written.room(words) : drawn.lines[0].parts[0].wide,
    };
  }, [look, ink, width, words, room, size, clock, says]);
  // The page's text is of another cut of the font than what's drawn here, and a little wider or narrower.
  const fit = useDerivedValue(() => {
    const is = takes > 0 && size > 0 ? textWidth.get() / (takes * size) : 1;
    return is > 0.8 && is < 1.25 ? is : 1;
  });

  const at = useDerivedValue(() => {
    const [now, when] = [ms.get(), known.get()];
    const known2 = !!t && (joins ? !!thoughtText || when >= 0 : true);
    const since = joins ? (thoughtText ? now : now - when) : now - SWAPS.ms;
    const share = known2 ? glided(since, SECS.text) : 0;
    const x = t ? (joins && thoughtText ? along(now, 0.001, thoughtText.x, null, toText && toText.x, when) : t.x) + inset * t.size : EDGE;
    const y = t ? (joins && thoughtText ? along(now, 0.001, thoughtText.y, null, toText && toText.y, when) : t.y) : 0;
    return {
      now: since,
      share: joins ? share : 1 - share,
      apart: joins ? share : 1 - glided(since, CLOSES),
      x,
      y,
      gone: lands && !to ? 1 - between(now - when, 0, FADES) : 1,
    };
  });
  const top = letters.spot.y;
  const first = lines[0].y;
  const small = t?.size ?? large;
  // The letters and the text are each moved as a view: what's moved on a canvas is seen a frame apart from that.
  const place = useDerivedValue(() => {
    const { share, x, y } = at.get();
    return { x: mix(EDGE, x, share), foot: mix(top + first, y + FOOT * small, share), size: sized(large, small, share) };
  });
  const lettersStyle = useAnimatedStyle(() => {
    const { x, foot } = place.get();
    return { ...seen(on.get()), transform: [{ translateX: x - EDGE }, { translateY: foot - top - first }] };
  });
  const textStyle = useAnimatedStyle(() => {
    if (!t) return { opacity: 0, transform: [] };
    const { now, gone } = at.get();
    const { x, foot, size } = place.get();
    return {
      opacity: gone * (joins ? between(now, ...TAKES.in) : 1 - between(now, -SWAPS.over, 0)),
      transform: [{ translateX: x - inset * size - t.x }, { translateY: foot - FOOT * size - t.y }, { scale: size / t.size }],
    };
  });
  return (
    <>
      <Animated.View style={[styles.letters, { top, height: Math.ceil(height) }, lettersStyle]}>
        <Canvas colorSpace="srgb" style={StyleSheet.absoluteFill}>
          {lines.map((line, i) => (
            <LetterLine key={i} {...{ line, i, at, fit, large, joins, first }} size={small} step={i > 0 ? line.y - first : 0} />
          ))}
        </Canvas>
      </Animated.View>
      {text && t && text.look.of === 'text' && (
        <Animated.View
          ref={textRef}
          style={[styles.placed, { left: text.spot.x, top: text.spot.y, maxWidth: roomIn(text.spot), transformOrigin: [0, t.line / 2, 0] }, textStyle]}>
          {text.look.node}
        </Animated.View>
      )}
    </>
  );
}

type LineProps = {
  line: Line;
  i: number;
  at: Readonly<SharedValue<{ now: number; share: number; apart: number; x: number; y: number; gone: number }>>;
  /** How much wider they are as the page's text than as they're drawn. */
  fit: Readonly<SharedValue<number>>;
  /** Their size as giant letters, and as text. */
  large: number;
  size: number;
  /** How far this line is under the first, and where that one's foot is. */
  step: number;
  first: number;
  joins: boolean;
};

/** Where a line starts beside or under the first, with its foot, and how large it is. */
type Place = { x: number; y: number; size: number; apart: number; fit: number };

function LetterLine({ line: { parts, y, before, goes }, i, at, fit, large, size, step, first, joins }: LineProps) {
  const place = useDerivedValue((): Place => {
    const { now, share, apart } = at.get();
    const s = sized(large, size, share);
    const { aside, up: risen } = i === 0 ? { aside: 0, up: 1 } : beside(now, joins);
    return {
      x: EDGE + before * fit.get() * s * aside,
      y: first + step * (s / large) * (1 - risen),
      size: s,
      apart,
      fit: fit.get(),
    };
  });
  const shown = useDerivedValue(() => {
    const { now, share, gone } = at.get();
    const text = joins ? between(now, ...TAKES.out) : 0;
    return gone * (1 - text) * (goes ? 1 - between(share, ...goes) : 1);
  });
  const nearShown = useDerivedValue(() => shown.get() * (1 - between(at.get().share, 0.6, 0.85)));
  const apartShown = useDerivedValue(() => shown.get() * between(at.get().share, 0.45, 0.7));
  return (
    <>
      {/* A picture that's been drawn doesn't take a group's opacity: only a layer of its own does. */}
      <Group layer={<Paint opacity={nearShown} />}>
        {parts.map((part, n) => (
          <PartPicture key={n} {...{ part, place, y, large }} as="near" />
        ))}
      </Group>
      <Group layer={<Paint opacity={apartShown} />}>
        {parts.map((part, n) => (
          <PartPicture key={n} {...{ part, place, y, large }} as="apart" />
        ))}
      </Group>
    </>
  );
}

type PartProps = { part: Part; place: Readonly<SharedValue<Place>>; y: number; large: number; as: 'near' | 'apart' };

function PartPicture({ part: { x, wide, ...drawn }, place, y, large, as }: PartProps) {
  const from = EDGE + x.near * large;
  const own = wide[as];
  const to = useDerivedValue(() => {
    const at = place.get();
    const scale = at.size / large;
    return [
      { translateX: at.x + mix(x.near, x.apart * at.fit, at.apart) * at.size },
      { translateY: at.y },
      { scaleX: (scale * mix(wide.near, wide.apart * at.fit, at.apart)) / own },
      { scaleY: scale },
      { translateX: -from },
      { translateY: -y },
    ];
  });
  return (
    <Group transform={to}>
      <Picture picture={drawn[as]} />
    </Group>
  );
}

const CROSSES = 200;
/** Anything that's drawn the same wherever it is: its middle glides, and it's as large as it is there. */
function Thing({ piece: { from, thought, to }, ms, known, lands }: Props) {
  const next = to ?? whole(thought);
  const middle = ({ spot }: Pick<Piece, 'spot'>) => ({ x: spot.x + spot.width / 2, y: spot.y + spot.height / 2, wide: spot.width });
  const a = middle(from);
  const b = thought?.spot ? middle({ spot: thought.spot }) : null;
  const c = to ? middle(to) : null;
  const goes = next ? middle(next) : null;
  const gone = lands && !to;
  const foretold = whole(thought) !== null;
  const same = [from.look, next?.look].some((look) => look?.of === 'view' && look.same);
  const at = useDerivedValue(() => {
    const [now, when] = [ms.get(), known.get()];
    const go = (of: 'x' | 'y' | 'wide') => along(now, SECS.view, a[of], b && b[of], c && c[of], when);
    const since = foretold ? now : now - when;
    // Seen through, the two make up for each other.
    const share = goes ? between(since, 0, CROSSES) : 0;
    const was = same && goes ? 1 - between(since, CROSSES, 1.4 * CROSSES) : 1 - share;
    return { x: go('x'), y: go('y'), wide: go('wide'), share, was, fades: gone ? 1 - between(now - when, 0, FADES) : 1 };
  });
  const wasStyle = useAnimatedStyle(() => {
    const { x, y, wide, was, fades } = at.get();
    return { opacity: fades * was, transform: [{ translateX: x - a.x }, { translateY: y - a.y }, { scale: wide / a.wide }] };
  });
  const isStyle = useAnimatedStyle(() => {
    if (!goes) return { opacity: 0, transform: [] };
    const { x, y, wide, share } = at.get();
    return { opacity: gone ? 0 : share, transform: [{ translateX: x - goes.x }, { translateY: y - goes.y }, { scale: wide / goes.wide }] };
  });
  const box = ({ spot }: Piece) => ({ left: spot.x, top: spot.y, width: spot.width, height: spot.height });
  return (
    <>
      {from.look.of === 'view' && <Animated.View style={[styles.placed, box(from), wasStyle]}>{from.look.node}</Animated.View>}
      {next?.look.of === 'view' && <Animated.View style={[styles.placed, box(next), isStyle]}>{next.look.node}</Animated.View>}
    </>
  );
}

const nothing = () => {};

/** The one main button, which says on its way what it does there. */
function Button({ piece: { from, thought, to }, ms, known, lands, off }: Props) {
  const look = ((off && (to?.look ?? thought?.look)) || from.look) as Extract<Look, { of: 'button' }>;
  const [a, b, c] = [from.spot, thought?.spot ?? null, to?.spot ?? null];
  const gone = lands && !to;
  const style = useAnimatedStyle(() => {
    const [now, when] = [ms.get(), known.get()];
    const go = (of: 'x' | 'y' | 'width') => along(now, SECS.button, a[of], b && b[of], c && c[of], when);
    return {
      left: go('x'),
      width: go('width'),
      opacity: gone ? 1 - between(now - when, 0, FADES) : 1,
      transform: [{ translateY: go('y') - a.y }],
    };
  });
  return (
    <Animated.View style={[styles.placed, { top: a.y }, style]}>
      <GoButton {...look.props} kind={`${look.props.above} ${look.props.title}`} onPress={nothing} />
    </Animated.View>
  );
}

/** How much smaller the body is once it's gone to where the other page has a small one. */
const SMALL = 0.13;
/** How long a near part takes to be gone once it's over the same part of all of it. */
const MELTS = 200;
type NearLook = Extract<Look, { of: 'body' }>;
type StandLook = Extract<Look, { of: 'stand' }>;

/**
 * Where the middle of a part of the body is, and how small, when it's right over that part of all of it, which stands
 * there. If that has its other side to you it's as large and in the same place, so it's as if it faced the same way.
 */
function standing(spot: Spot, { view, framing = ALL }: StandLook, { lit: { near }, dark, fit }: NearLook) {
  const { on, x, y, metre } = taken[near];
  const there = placeIn(view, framing, TURNED + (behind.includes(near) ? Math.PI : 0), on);
  const k = spot.width / view.width;
  const size = (there.metre * k) / (metre * fit.k);
  const about = middleOf(near, dark, fit);
  return {
    x: spot.x + there.x * k - (fit.x + x * fit.k - about.x) * size,
    y: spot.y + there.y * k - (fit.y + y * fit.k - about.y) * size,
    size,
  };
}

/** A part of the body. Where the other page has the same it stays; else it goes to where that one's is, or stands back, and fades. */
function Goes({ piece, ms, known, on, lands }: Props) {
  const { from, thought, to } = piece;
  const near = from.look as NearLook;
  const { lit, dark, accent, fit, flare, zoom } = near;
  const about = middleOf(lit.near, dark, fit);
  const foretold = whole(thought);
  const next = to ?? foretold;
  const [stays, returns] = [still({ ...piece, to: next }), same({ ...piece, to: next })];
  const stand = next?.look.of === 'stand' ? next.look : null;
  const small = next?.look.of === 'view' ? { x: next.spot.x + next.spot.width / 2, y: next.spot.y + next.spot.height / 2, size: SMALL } : null;
  const there = next && stand ? standing(next.spot, stand, near) : small;
  const goes = there && { x: there.x - about.x, y: there.y - about.y - from.spot.y, size: there.size };
  const early = foretold !== null;
  const drawn = stand?.drawn;
  const scroll = stand?.scroll;
  // It has all of it already where it isn't drawn anew.
  const latest = drawn ? LATEST : LIFTS + MELTS;
  const way = useDerivedValue(() => {
    const when = lands ? known.get() : -1;
    return glided(early ? ms.get() : when < 0 ? 0 : ms.get() - when, SECS.body);
  });
  const ends = useDerivedValue(() => (goes ? between(way.get(), 0, 0.1) : 0));
  const style = useAnimatedStyle(() => {
    const when = lands ? known.get() : -1;
    const since = when < 0 ? 0 : ms.get() - when;
    const share = way.get();
    const nearer = zoom?.get() ?? 1;
    // All of it, drawn live, takes its place once that's there.
    const over = stand ? Math.max(drawn?.get() ?? 0, between(since, latest - MELTS, latest)) : between(share, 0.35, 0.8);
    const gone = when < 0 || returns ? (stays && when >= 0 ? 1 : 0) : goes ? over : between(since, 0, FADES);
    return {
      ...seen(on.get() * (1 - gone)),
      transform: [
        { translateX: goes ? goes.x * share : 0 },
        { translateY: (goes ? goes.y * share : 0) - (scroll?.get() ?? 0) },
        { scale: goes ? sized(nearer, goes.size, share) : returns ? mix(nearer, 1, share) : nearer },
      ],
    };
  });
  return (
    <Animated.View style={[styles.near, { top: from.spot.y, bottom: -from.spot.y, transformOrigin: [about.x, about.y, 0] }, style]}>
      <Body lit={lit} dark={dark} accent={accent} fit={fit} flare={flare} ends={ends} />
    </Animated.View>
  );
}

/** A part of the body the page before has near, coming to its place there from where all of it stands on this one. */
function Returns({ piece: { from, thought, to }, ms, known }: Props) {
  const next = to ?? whole(thought);
  if (next?.look.of !== 'body' || from.look.of !== 'stand') return null;
  return <Comes from={from.spot} stand={from.look} top={next.spot.y} look={next.look} early={whole(thought) !== null} {...{ ms, known }} />;
}

type ComesProps = Pick<Times, 'ms' | 'known'> & {
  from: Spot;
  stand: StandLook;
  top: number;
  look: NearLook;
  /** Where it's going was known as it set off. */
  early: boolean;
};

function Comes({ from, stand, top, look, early, ms, known }: ComesProps) {
  const { lit, dark, accent, fit, flare } = look;
  const about = middleOf(lit.near, dark, fit);
  const { x, y, size } = standing(from, stand, look);
  const way = useDerivedValue(() => glided(early ? ms.get() : known.get() < 0 ? 0 : ms.get() - known.get(), SECS.body));
  const ends = useDerivedValue(() => between(1 - way.get(), 0, 0.1));
  const style = useAnimatedStyle(() => {
    const share = way.get();
    return {
      ...seen(between(share, 0.15, 0.6)),
      transform: [{ translateX: (x - about.x) * (1 - share) }, { translateY: (y - about.y - top) * (1 - share) }, { scale: sized(size, 1, share) }],
    };
  });
  return (
    <Animated.View style={[styles.near, { top, bottom: -top, transformOrigin: [about.x, about.y, 0] }, style]}>
      <Body lit={lit} dark={dark} accent={accent} fit={fit} flare={flare} ends={ends} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  placed: { position: 'absolute' },
  // As wide as any words are: on its own page they may be cut short, or on two lines.
  unseen: { opacity: 0, width: 4000, alignItems: 'flex-start' },
  near: { position: 'absolute', left: 0, right: 0 },
  letters: { position: 'absolute', left: 0, right: 0 },
});
