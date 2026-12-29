/** Something's on its way from one page to another. */
let moving = false;
const waiting = new Set<() => void>();

export function setMoving(is: boolean) {
  moving = is;
  if (is) return;
  waiting.forEach((go) => go());
  waiting.clear();
}

/** Once it's there: what can wait doesn't take its frames. */
export const atRest = () => new Promise<void>((resolve) => (moving ? waiting.add(resolve) : resolve()));
