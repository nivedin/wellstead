import * as Haptics from 'expo-haptics';
import { useCallback, useMemo } from 'react';
import { FlatList, StyleSheet, Text, type ColorValue } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

export const WHEEL_ROW = 40;
const VISIBLE = 5;
/** Blank rows either side, so the first and last values can reach the centre. */
const PAD = (VISIBLE - 1) / 2;
export const WHEEL_HEIGHT = WHEEL_ROW * VISIBLE;

const rowKey = (_: string, index: number) => String(index);
const rowLayout = (_: unknown, index: number) => ({ length: WHEEL_ROW, offset: WHEEL_ROW * index, index });

type Props = {
  label: string;
  values: string[];
  /** The selected value. The wheel starts here; after that it moves only by scrolling. */
  index: number;
  onChange: (index: number) => void;
  color: ColorValue;
  width: number;
  align?: 'left' | 'right';
};

/** A snapping wheel of values that ticks as each one passes the centre, like the iOS Timer's. */
export function Wheel({ label, values, index, onChange, color, width, align = 'right' }: Props) {
  const list = useAnimatedRef<FlatList<string>>();
  const y = useSharedValue(index * WHEEL_ROW);
  const selected = useSharedValue(index);
  const rows = useMemo(() => [...Array(PAD).fill(''), ...values, ...Array(PAD).fill('')], [values]);

  const select = (next: number) => {
    Haptics.selectionAsync();
    onChange(next);
  };

  const onScroll = useAnimatedScrollHandler((e) => {
    y.set(e.contentOffset.y);
    const next = Math.min(values.length - 1, Math.max(0, Math.round(e.contentOffset.y / WHEEL_ROW)));
    if (next !== selected.get()) {
      selected.set(next);
      scheduleOnRN(select, next);
    }
  });

  const step = (by: number) => {
    const next = Math.min(values.length - 1, Math.max(0, index + by));
    list.current?.scrollToOffset({ offset: next * WHEEL_ROW });
  };

  const renderRow = useCallback(
    ({ item, index: row }: { item: string; index: number }) => (
      <WheelRow text={item} position={row - PAD} y={y} color={color} align={align} />
    ),
    [y, color, align],
  );

  return (
    <Animated.FlatList
      ref={list}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: values[index] }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      data={rows}
      keyExtractor={rowKey}
      renderItem={renderRow}
      getItemLayout={rowLayout}
      initialScrollIndex={index}
      initialNumToRender={VISIBLE * 2}
      windowSize={5}
      onScroll={onScroll}
      scrollEventThrottle={16}
      snapToInterval={WHEEL_ROW}
      decelerationRate="fast"
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}
      style={{ width, height: WHEEL_HEIGHT, flexGrow: 0 }}
    />
  );
}

function WheelRow({
  text,
  position,
  y,
  color,
  align,
}: {
  text: string;
  position: number;
  y: SharedValue<number>;
  color: ColorValue;
  align: 'left' | 'right';
}) {
  // Rows turn away from the centre as if on a drum.
  const style = useAnimatedStyle(() => {
    const away = position - y.get() / WHEEL_ROW;
    const distance = Math.abs(away);
    return {
      opacity: interpolate(distance, [0, 1, 2, 3], [1, 0.55, 0.25, 0], 'clamp'),
      transform: [
        { perspective: 500 },
        { translateY: -away * distance * 2 },
        { rotateX: `${Math.max(-70, Math.min(70, -away * 24))}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[styles.row, style]}>
      <Text style={[styles.text, { color, textAlign: align }]}>{text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { height: WHEEL_ROW, justifyContent: 'center' },
  text: { fontSize: 26, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
