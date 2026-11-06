const channels = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);

const toHex = (values: number[]) =>
  `#${values
    .map((v) =>
      Math.round(Math.min(Math.max(v, 0), 1) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** The colour with each channel scaled: below 1 is darker. */
export const dimmed = (color: string, by: number) => toHex(channels(color).map((v) => v * by));
