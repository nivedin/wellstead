// The page side of render.mjs. render.mjs writes this source into its temporary copy of the app and
// bundles it there with the app's own modules (`@/` is the app's src/ at the revision being rendered), so
// nothing here has to resolve against this branch. It drives the app's clip scene and body stills frame by
// frame on a manual clock and posts each frame back as premultiplied RGBA, bottom row first.
export const PAGE_ENTRY = `
import { createBodyStills } from '@/components/body/body-scene';
import { createClipScene } from '@/components/body/clip-scene';
import { accents } from '@/constants/accents';
import { exerciseLibrary, slug } from '@/db/exercise-library';
import { exerciseClip } from '@/lib/exercise-clips';
import { equipmentLabel, withoutEquipment } from '@/lib/labels';
import { repSeconds } from '@/lib/motion/clips';
import { bandShift } from '@/lib/motion/framing';
import { bodyMuscles, exerciseMuscles, facingWorked } from '@/lib/muscle-progress';

// Time is ours: requestAnimationFrame queues, and performance.now reads the clock we set.
let clock = 1000;
let queued = [];
window.requestAnimationFrame = (callback) => queued.push(callback);
window.cancelAnimationFrame = () => {};
Object.defineProperty(performance, 'now', { value: () => clock, configurable: true });
function runFrames(at) {
  clock = at;
  const now = queued;
  queued = [];
  for (const callback of now) callback(at);
}

/** As exercise-demo.tsx: each muscle's share of the most-worked one. */
function tintsOf(worked) {
  const most = worked[0]?.sets ?? 1;
  return bodyMuscles.map((muscle) => ({ heat: (worked.find((w) => w.muscle === muscle)?.sets ?? 0) / most, faded: false }));
}

function exercise(name) {
  const found = exerciseLibrary.find((e) => e.name === name);
  if (!found) throw new Error('No library exercise ' + name);
  return found;
}

function clipOf(name) {
  const clip = exerciseClip(name);
  if (!clip) throw new Error('No clip for ' + name);
  return clip;
}

let bodyData;
let open = null;

function context(width, height, antialias) {
  close();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const gl = canvas.getContext('webgl2', {
    antialias,
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('No WebGL2');
  // expo-gl presents a frame with endFrameEXP; a browser canvas presents on its own.
  gl.endFrameEXP = () => {};
  open = { canvas, gl, width, height };
  return open;
}

function close() {
  if (!open) return;
  open.scene?.dispose();
  open.gl.getExtension('WEBGL_lose_context')?.loseContext();
  open = null;
}

/** The drawing buffer, as premultiplied RGBA, bottom row first. */
function read(gl, width, height) {
  const pixels = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  return pixels;
}

async function post(path, pixels) {
  const response = await fetch(path, { method: 'POST', body: pixels });
  if (!response.ok) throw new Error(path + ': ' + response.status + ' ' + (await response.text()));
}

window.media = {
  async load() {
    bodyData = await (await fetch('/body.bin')).arrayBuffer();
    const gl = context(4, 4, true).gl;
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const samples = gl.getParameter(gl.SAMPLES);
    close();
    return { renderer: String(renderer), samples: Number(samples) };
  },

  /** The accents, and what the app knows about each named exercise's clip. */
  info(names) {
    return {
      accents,
      clips: names.map((name) => {
        const entry = exercise(name);
        const clip = clipOf(name);
        const worked = exerciseMuscles(entry.name, entry.muscle);
        return {
          name,
          slug: slug(name),
          id: clip.id,
          lines: [withoutEquipment(name), equipmentLabel[entry.equipment]],
          equipment: entry.equipment,
          muscle: entry.muscle,
          worked,
          tints: tintsOf(worked),
          seconds: repSeconds(clip),
          tempo: clip.tempo,
          holds: clip.holds ?? null,
          concentric: clip.concentric,
          views: clip.views.map((v) => ({ id: v.id, label: v.label, dir: v.dir })),
        };
      }),
    };
  },

  /** The share of the height clip-scene.ts raises the picture by for a band. */
  bandShift(band) {
    return bandShift(band);
  },

  /**
   * Renders frames of one rep at fps from the rep's start, framed by the app for band (and, if framing is
   * given, pulled back by its margin and raised by its raise), and posts each to path with its index. Frame i
   * is i / fps seconds in. only limits it to some frames (still the same times).
   */
  async renderClip(job) {
    const { gl } = context(job.width, job.height, true);
    globalThis.__mediaRaise = job.framing?.raise;
    globalThis.__mediaMargin = job.framing?.margin;
    globalThis.__mediaClearAlpha = 0;
    const scene = createClipScene(gl, bodyData, clipOf(job.name), job.band);
    open.scene = scene;
    scene.setLook(job.look, job.tints, true);
    scene.setView(job.view, true);
    scene.play(true);
    const start = clock;
    const wanted = job.only ? new Set(job.only) : null;
    const last = job.only ? Math.max(...job.only) : job.frames - 1;
    for (let i = 0; i <= last; i++) {
      runFrames(start + (i * 1000) / job.fps);
      if (wanted && !wanted.has(i)) continue;
      await post(job.path + '&i=' + i, read(gl, job.width, job.height));
    }
    close();
  },

  /** The standing body as the app's stills draw it (createBodyStills), facing the worked muscles. */
  async renderStill(job) {
    const { gl } = context(1, 1, false);
    const stills = createBodyStills(gl, bodyData);
    const framebuffer = stills.draw(job.look, tintsOf(job.worked), facingWorked(job.worked), job.width, job.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    const pixels = read(gl, job.width, job.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    await post(job.path, pixels);
    close();
  },
};
`;
