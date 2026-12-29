import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Glides } from '@/components/glide/glide';
import { Icon, type IconName } from '@/components/icon';
import { MAX_TEXT_SCALE } from '@/lib/keypad';

import { Swap } from './controls';
import { usePaper } from './paper';

export const HEAD = 48;
/** The buttons at either side, and what they leave the title clear of. */
const BUTTON = 48;
const EDGE = 8;

type Props = {
  top: number;
  /** The names it shows, and which of them is meant: two in a superset, one after the other in turn. */
  names: string[];
  on: number;
  /** What that one is on another page too: see `Glides`. */
  as?: string;
  /** Before the name, faint: "Next:". */
  lead?: string;
  onTitle?: () => void;
  onMinimize: () => void;
  /** What the way out does, where that's not leaving the workout running. */
  out?: string;
  onMore?: () => void;
  /** While a number is typed, Done takes the place of •••. */
  onDone?: () => void;
  /** What sits before •••: the microphone. */
  extra?: ReactNode;
};

/** The exercise's name between the way out and the menu. */
export function Head({ top, names, on, as, lead, onTitle, onMinimize, out = 'Minimize', onMore, onDone, extra }: Props) {
  const paper = usePaper();
  const clear = EDGE + BUTTON + (extra ? BUTTON : 0);
  return (
    <View style={[styles.head, { top }]}>
      <View pointerEvents="box-none" style={[styles.middle, { paddingHorizontal: clear }]}>
        <Pressable
          accessibilityRole={onTitle ? 'button' : 'header'}
          accessibilityLabel={lead ? `${lead} ${names[on]}` : names[on]}
          disabled={!onTitle}
          onPress={onTitle}
          style={({ pressed }) => [styles.title, { opacity: pressed ? 0.6 : 1 }]}>
          <Swap kind={`${lead ?? ''}${names.join('/')}`} style={StyleSheet.absoluteFill}>
            <View style={styles.names}>
              {lead && (
                <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.name, { color: paper.dim }]}>
                  {lead}
                </Text>
              )}
              {names.map((name, i) => (
                <Glides
                  key={i}
                  as={(i === on && as) || null}
                  // The one that isn't meant gives way first.
                  style={[names.length > 1 && styles.paired, { flexShrink: i === on ? 1 : 3 }]}>
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={MAX_TEXT_SCALE}
                    style={[styles.name, i === on ? { color: paper.ink } : { color: paper.dim, opacity: 0.72 }]}>
                    {name}
                  </Text>
                </Glides>
              ))}
            </View>
          </Swap>
        </Pressable>
      </View>
      <Glides as={as ? 'out' : null}>
        <HeadButton label={out} icon={{ ios: 'chevron.down', android: 'keyboard_arrow_down' }} onPress={onMinimize} />
      </Glides>
      <View style={styles.right}>
        {extra}
        <Swap kind={onDone ? 'done' : 'more'} style={[styles.button, onDone && styles.wide]}>
          {onDone ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={onDone}
              style={({ pressed }) => [styles.done, { opacity: pressed ? 0.5 : 1 }]}>
              <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={[styles.name, { color: paper.ink }]}>
                Done
              </Text>
            </Pressable>
          ) : (
            onMore && <HeadButton label="More" icon={{ ios: 'ellipsis', android: 'more_horiz' }} onPress={onMore} />
          )}
        </Swap>
      </View>
    </View>
  );
}

function HeadButton({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const paper = usePaper();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.4 : 0.74 }]}>
      <Icon {...icon} size={22} weight="medium" color={paper.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { position: 'absolute', left: EDGE, right: EDGE, height: HEAD, flexDirection: 'row', justifyContent: 'space-between' },
  middle: { ...StyleSheet.absoluteFill, marginHorizontal: -EDGE },
  title: { flex: 1 },
  names: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, maxWidth: '100%' },
  name: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  paired: { marginHorizontal: 6 },
  right: { flexDirection: 'row', alignItems: 'center' },
  button: { width: BUTTON, height: HEAD, alignItems: 'center', justifyContent: 'center' },
  wide: { width: 62 },
  done: { height: HEAD, alignItems: 'center', justifyContent: 'center' },
});
