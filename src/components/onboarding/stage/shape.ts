/** The one shape every piece is: corners round it, and an edge rounded so finely at each end. */
export type Shape = { points: Float32Array; index: Uint16Array };

/** `ring` is how many points go round it, a multiple of four, and `edge` how many steps its edge is rounded in. */
export function shapeOf(ring: number, edge: number): Shape {
  const steps = Array.from({ length: edge + 1 }, (_, i) => i / edge);
  // From the middle of one end over its edge to the other's.
  const section = [
    [-1, 1, 1],
    ...steps.toReversed().map((t) => [-1, t, 0]),
    ...steps.map((t) => [1, t, 0]),
    [1, 1, 1],
  ];
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  const each = ring / 4;
  const points: number[] = [];
  for (let i = 0; i < ring; i++) {
    const corner = Math.floor(i / each);
    const turn = ((corner + (i % each) / (each - 1)) * Math.PI) / 2;
    for (const at of section) points.push(Math.cos(turn), Math.sin(turn), ...corners[corner], ...at);
  }
  const rows = section.length;
  const index: number[] = [];
  for (let i = 0; i < ring; i++) {
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j;
      const b = ((i + 1) % ring) * rows + j;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { points: new Float32Array(points), index: new Uint16Array(index) };
}
