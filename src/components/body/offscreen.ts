import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { LinearFilter, WebGLRenderer, WebGLRenderTarget, type PerspectiveCamera, type Scene } from 'three';

import { canvasOf, createCopy } from './body-scene';

/** Drawn at twice the size and filtered down, which smooths the edges. */
const FACTOR = 2;
/** The widest or tallest it's drawn, which every phone's graphics can hold. */
const LARGEST = 4096;

/**
 * Draws scenes on a transparent background into an image for `GLView.takeSnapshotAsync`, no larger
 * than it's shown: saving is what takes the time, and it goes by the size.
 */
export function createOffscreen(gl: ExpoWebGLRenderingContext) {
  const renderer = new WebGLRenderer({ canvas: canvasOf(1, 1), context: gl as unknown as WebGL2RenderingContext });
  renderer.setClearColor(0x000000, 0);
  const large = new WebGLRenderTarget(1, 1, { minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  const small = new WebGLRenderTarget(1, 1, { generateMipmaps: false });
  const copy = createCopy(large.texture);

  return function draw(scene: Scene, camera: PerspectiveCamera, width: number, height: number): WebGLFramebuffer {
    const factor = Math.min(FACTOR, LARGEST / Math.max(width, height));
    large.setSize(Math.round(width * factor), Math.round(height * factor));
    small.setSize(width, height);
    renderer.setRenderTarget(large);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(small);
    renderer.clear();
    copy.render(renderer);
    gl.endFrameEXP();
    // three.js keeps the framebuffer it made for the target here.
    return (renderer.properties.get(small) as { __webglFramebuffer: WebGLFramebuffer }).__webglFramebuffer;
  };
}
