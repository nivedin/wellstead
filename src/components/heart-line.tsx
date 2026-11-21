import {
  BlurMask,
  Canvas,
  Circle,
  Group,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  vec,
} from '@shopify/react-native-skia';

import { heartRuns, type HeartSample } from '@/lib/heart';

/** `color`, a #RRGGBB, at `alpha`: Skia's colours as strings. */
export const alpha = (color: string, a: number) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
};

type Props = {
  samples: HeartSample[];
  /** The times at the left and right edges. */
  from: number;
  to: number;
  /** The BPM at the foot and the top. */
  lo: number;
  hi: number;
  /** Where it's drawn, inside a Canvas. */
  left?: number;
  top?: number;
  width: number;
  height: number;
  /** Readings further apart than this aren't joined. */
  gap: number;
  /** The heart token, a plain hex: the line's colour, and its area's. */
  color: string;
  /** The line's colours from top to foot, in place of `color`. */
  gradient?: string[];
  lineWidth?: number;
  /** The area under the line: its opacity at the top and halfway down. Left out, there's none. */
  area?: [number, number];
  /** How much the oldest end fades out, from 0 to 1. */
  fade?: number;
  /** The radius of a dot on the newest reading, white-rimmed with a halo. Left out, there's none. */
  dot?: number;
};

/**
 * Heart rate as a line through the real readings only: straight between two, never curved past what
 * was measured, and broken wherever the readings are more than `gap` apart. A reading on its own is
 * a dot. Nothing animates.
 */
export function HeartLine({
  samples,
  from,
  to,
  lo,
  hi,
  left = 0,
  top = 0,
  width,
  height,
  gap,
  color,
  gradient,
  lineWidth = 1.6,
  area,
  fade = 0,
  dot,
}: Props) {
  if (samples.length === 0 || to <= from || hi <= lo) return null;
  const x = (at: number) => left + ((at - from) / (to - from)) * width;
  const y = (bpm: number) => top + height - ((bpm - lo) / (hi - lo)) * height;
  const foot = top + height;
  const runs = heartRuns(samples, gap);
  const peak = Math.min(...samples.map(([, bpm]) => y(bpm)));
  const line = (run: HeartSample[]) => run.map(([at, bpm], i) => `${i === 0 ? 'M' : 'L'} ${x(at)} ${y(bpm)}`).join(' ');
  const shade = <LinearGradient start={vec(0, peak)} end={vec(0, foot)} colors={gradient ?? [color, color]} />;
  const [newestAt, newestBpm] = samples[samples.length - 1];
  const halo = dot ? dot * 2.6 : 0;

  return (
    <Group>
      <Group layer={fade > 0}>
        {area &&
          runs
            .filter((run) => run.length > 1)
            .map((run) => (
              <Path
                key={`area${run[0][0]}`}
                path={`${line(run)} L ${x(run[run.length - 1][0])} ${foot} L ${x(run[0][0])} ${foot} Z`}>
                <LinearGradient
                  start={vec(0, peak)}
                  end={vec(0, foot)}
                  colors={[alpha(color, area[0]), alpha(color, area[1]), alpha(color, 0)]}
                />
              </Path>
            ))}
        {runs.map((run) =>
          run.length > 1 ? (
            <Path
              key={`line${run[0][0]}`}
              path={line(run)}
              style="stroke"
              strokeWidth={lineWidth}
              strokeJoin="round"
              strokeCap="round">
              {shade}
            </Path>
          ) : (
            <Circle key={`lone${run[0][0]}`} cx={x(run[0][0])} cy={y(run[0][1])} r={Math.max(1.5, lineWidth)}>
              {shade}
            </Circle>
          ),
        )}
        {fade > 0 && (
          <Rect x={left} y={top - lineWidth} width={width} height={height + lineWidth * 2} blendMode="dstOut">
            <LinearGradient
              start={vec(left, 0)}
              end={vec(left + width, 0)}
              colors={[`rgba(0, 0, 0, ${fade})`, 'rgba(0, 0, 0, 0)']}
              positions={[0, 0.6]}
            />
          </Rect>
        )}
      </Group>
      {dot !== undefined && (
        <Group>
          <Circle cx={x(newestAt)} cy={y(newestBpm)} r={halo}>
            <RadialGradient c={vec(x(newestAt), y(newestBpm))} r={halo} colors={[alpha(color, 0.6), alpha(color, 0)]} />
          </Circle>
          <Circle cx={x(newestAt)} cy={y(newestBpm)} r={dot} color="#FFFFFF" />
          <Circle cx={x(newestAt)} cy={y(newestBpm)} r={dot * 0.7} color={color} />
        </Group>
      )}
    </Group>
  );
}

/** A filled heart, 20 wide and 18.35 tall from (2, 3): Material's `favorite`, the one the watch draws. */
const HEART =
  'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';
const HEART_WIDTH = 20;
const HEART_HEIGHT = 18.35;

/**
 * The heart in heart rate's gradient, `colors` from top to foot, `size` wide, as the watch draws it.
 * With `glow`, over a soft glow of `color` at that opacity, which reaches past its box and takes no room.
 */
export function HeartGlyph({
  size,
  colors,
  color,
  glow = 0,
}: {
  size: number;
  colors: string[];
  color: string;
  glow?: number;
}) {
  const scale = size / HEART_WIDTH;
  // The glow's blur, and the room it spreads into round the heart.
  const blur = 3;
  const room = glow > 0 ? blur * 3 : 0;
  const height = HEART_HEIGHT * scale;
  return (
    <Canvas pointerEvents="none" style={{ width: size + room * 2, height: height + room * 2, margin: -room }}>
      <Group transform={[{ translateX: room - 2 * scale }, { translateY: room - 3 * scale }, { scale }]}>
        {glow > 0 && (
          <Path path={HEART} color={alpha(color, glow)}>
            <BlurMask blur={blur / scale} style="normal" />
          </Path>
        )}
        <Path path={HEART}>
          <LinearGradient start={vec(0, 3)} end={vec(0, 21.35)} colors={colors} />
        </Path>
      </Group>
    </Canvas>
  );
}
