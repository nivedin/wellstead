/**
 * Plus's five pictures as they were drawn, each from its middle, for the pieces and for the words that stand among them:
 * down the page as large as the pieces are, and across it on one whose words are so wide, which they fill on any other.
 */
export const ACROSS = 354;

/** A plan's days: how many sets and exercises are shown for each, by how many days there are. */
const program = { top: -46, step: 20, letters: 50, work: [[3, 5], [3, 5], [4, 5], [3, 5], [3, 4], [2, 5], [2, 4]] } as const;

/** A workout's sets, as tall as what was lifted. In the exercise that's `short` they fall off, which is what's said of it. */
const exercises = [
  { x: -177, sets: [50, 54, 57, 57] },
  { x: -76, sets: [42, 42, 39, 38] },
  { x: 25, sets: [48, 32, 18] },
  { x: 108, sets: [34, 37, 34, 31] },
];
const [BAR, STEP] = [7, 19];
const workout = {
  foot: 42,
  bar: BAR,
  short: 2,
  bars: exercises.flatMap(({ x, sets }, exercise) => sets.map((tall, i) => ({ x: x + BAR / 2 + i * STEP, tall, exercise }))),
  said: { top: -68, text: 'Rest longer on incline.' },
  label: { x: 50, top: 50, text: 'Incline' },
};

/** The gym's board between the camera's corners, and what's read off it: a row for each exercise, a mark for each of its sets. */
const board = [
  { name: 'Squat', sets: 5, reps: 5, tilt: -5, x: -8 },
  { name: 'Bench', sets: 3, reps: 8, tilt: -4, x: 6 },
  { name: 'Row', sets: 3, reps: 10, tilt: -6, x: -3 },
];
const photo = {
  board,
  corners: { x: 175, top: -58, foot: 62, arm: 26, thick: 4.6 },
  written: { top: -48, step: 36 },
  rows: { x: 147, top: -47, step: 32, tall: 34 },
  marks: board.flatMap(({ sets }, row) => Array.from({ length: sets }, (_, i) => ({ x: -53 + i * 15, y: -30 + row * 32 }))),
};

/** A week's sets for each muscle, and the one that's `short` with two more. */
const review = {
  top: -46,
  step: 30,
  x: -97,
  wide: 17,
  short: 2,
  more: 2,
  rows: [
    { name: 'Chest', sets: 12 },
    { name: 'Back', sets: 13 },
    { name: 'Quads', sets: 6 },
    { name: 'Arms', sets: 8 },
  ],
  said: { x: 49, text: '+2 sets' },
};

/** A program as text, and the days it's read into: three exercises each, of three sets. Every letter is as wide, for its size. */
const text = ['day a: squat 3x5 100kg', 'bench 3x5 80, row 3x5 70', 'day b: squat, press 3x5', 'day c: same as day a'];
const small = ['as', 'same'];
const paste = {
  text,
  type: { size: 16, line: 32, top: -64, letter: 9.64 },
  /** Each word with a line under it: which line of the text it's in, how many letters along, and how long it is. */
  words: text.flatMap((line, row) =>
    [...line.matchAll(/[a-z0-9]+/g)].filter(([word]) => !small.includes(word)).map(({ index, 0: { length } }) => ({ row, from: index, length })),
  ),
  days: [
    { x: -177, name: 'Day A' },
    { x: -44, name: 'Day B' },
    { x: 89, name: 'Day C' },
  ],
  names: -56,
  marks: { top: -12, step: 25, x: 4, wide: 19 },
};

export const pictures = { program, workout, photo, review, paste };

/** Once it's theirs: the logo, and a plus beside it, from the middle of both. */
export const yours = { logo: { x: -22, wide: 174 }, plus: { x: 94, y: -44, long: 35, thick: 11 } };
