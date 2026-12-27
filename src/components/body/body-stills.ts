import { readModel } from './body-model';
import type { BodyLook, BodyTint } from './body-scene';
import { stillsOf } from './stills';

/** A picture of the body, as a file URI. */
export const bodyStill = stillsOf(async (gl) => {
  const [{ createBodyStills }, data] = await Promise.all([import('./body-scene'), readModel()]);
  const body = createBodyStills(gl, data);
  return (look: BodyLook, muscles: BodyTint[], yaw: number, width: number, height: number) =>
    body.draw(look, muscles, yaw, width, height);
});
