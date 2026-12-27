import { readLitModel, readModel } from './body-model';
import type { BodyLook, BodyTint } from './body-scene';
import type { LitLook, LitView } from './lit-body';
import { stillsOf } from './stills';

/** A picture of the body, as a file URI. */
export const bodyStill = stillsOf(async (gl) => {
  const [{ createBodyStills }, data] = await Promise.all([import('./body-scene'), readModel()]);
  const body = createBodyStills(gl, data);
  return (look: BodyLook, muscles: BodyTint[], yaw: number, width: number, height: number) =>
    body.draw(look, muscles, yaw, width, height);
});

/** A picture of the lit body, as a file URI. */
export const litStill = stillsOf(async (gl) => {
  const [{ createLitStills }, data] = await Promise.all([import('./lit-body'), readLitModel()]);
  const body = createLitStills(gl, data);
  return (look: LitLook, heats: number[], view: LitView, width: number, height: number) =>
    body.draw(look, heats, view, width, height);
});
