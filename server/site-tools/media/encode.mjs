// Encoding for render.mjs: lossless intermediates, H.264 inside a byte budget, AV1 at least as good as the
// H.264 on the body's own pixels, WebP stills, and a queue that runs encodes side by side while Chrome draws on.
import { Buffer } from 'node:buffer';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { pam } from './pixels.mjs';

export const FPS = 60;
/**
 * The colour tags, on every frame, as the encoders take them from the frames: BT.709 primaries and matrix,
 * limited range, and the sRGB transfer. Tagged with the BT.709 transfer, Chrome's hardware H.264 path on a
 * Mac drew the light up to 10 levels redder than the same CSS beside it (it takes BT.709 as a camera curve);
 * tagged sRGB, every path matched the CSS to a level or two.
 */
export const COLOUR = ['-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-colorspace', 'bt709', '-color_range', 'tv'];
export const TAG_FRAMES = 'setparams=color_primaries=bt709:color_trc=iec61966-2-1:colorspace=bt709:range=tv';
export const CODEC_NOTE = 'yuv420p, BT.709 primaries and matrix, sRGB transfer, limited range';
/** x264's CRF: 18 unless the budget needs more, in halves up to 34. */
const CRF_RANGE = [18, 34];
/**
 * The x264 settings every video uses. aq-mode 3 keeps the dark gradients from banding. The thread count is
 * pinned because x264's output depends on it, so the same frames make the same bytes on any machine.
 */
const X264 = ['-preset', 'veryslow', '-x264-params', 'aq-mode=3', '-threads', '8'];
/**
 * SVT-AV1 CRFs searched for the WebM: the highest (smallest file) as good as the MP4 by luma PSNR on the
 * body's own pixels and on the light round it, starting at AV1_START. Every video keeps its WebM, as the page
 * names both sources for each, and its saving on the MP4 is reported. Measured on the whole picture or the
 * body's box, SSIM, XPSNR and VMAF all rated AV1 at CRF 44 above the MP4 at CRF 18, though at 100% it had
 * smoothed away the muscles' fibres: they weigh the flat light, where AV1 is smooth and x264 leaves a level or
 * two of grain, far above the body.
 */
const AV1_RANGE = [16, 50];
const AV1_START = 30;
/** Every this many frames is measured. */
const MEASURE_EVERY = 6;
const WEBP_Q = 82;

/** Runs a program to the end; resolves with its output, rejects with its errors. */
export function run(command, argv, { input, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, argv, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    const err = [];
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`${command} ${argv.join(' ')}\n${Buffer.concat(err)}`)),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

/** A program fed through its stdin, a buffer at a time, waiting while its pipe is full. */
export function feed(command, argv) {
  const child = spawn(command, argv, { stdio: ['pipe', 'ignore', 'pipe'] });
  const err = [];
  child.stderr.on('data', (d) => err.push(d));
  let failed = null;
  const done = new Promise((resolve, reject) =>
    child.on('close', (code) => (code === 0 ? resolve() : reject((failed = new Error(`${command} failed\n${Buffer.concat(err)}`))))),
  );
  child.stdin.on('error', () => {});
  return {
    write: (buffer) =>
      new Promise((resolve, reject) => {
        if (failed) return reject(failed);
        if (child.stdin.write(buffer)) resolve();
        else child.stdin.once('drain', resolve);
      }),
    end: () => {
      child.stdin.end();
      return done;
    },
  };
}

/** Runs at most `limit` tasks at once, in the order they were added. `room(n)` waits until fewer than n are queued or running. */
export function queue(limit) {
  let active = 0;
  const waiting = [];
  const roomWaiters = [];
  const size = () => active + waiting.length;
  const next = () => {
    while (active < limit && waiting.length) {
      const { task, resolve, reject } = waiting.shift();
      active++;
      Promise.resolve()
        .then(task)
        .then(resolve, reject)
        .finally(() => {
          active--;
          for (const w of roomWaiters.splice(0)) w();
          next();
        });
    }
  };
  return {
    add: (task) =>
      new Promise((resolve, reject) => {
        waiting.push({ task, resolve, reject });
        next();
      }),
    room: async (n) => {
      while (size() >= n) await new Promise((resolve) => roomWaiters.push(resolve));
    },
  };
}

/** A lossless H.264 intermediate fed RGB frames: converted once to the BT.709, limited-range YUV every encode uses. */
export function lossless(file, width, height) {
  return feed('ffmpeg', [
    '-v', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-framerate', String(FPS), '-i', '-',
    '-vf', `scale=out_color_matrix=bt709:out_range=tv:out_chroma_loc=left:flags=accurate_rnd+full_chroma_int+lanczos,${TAG_FRAMES}`,
    '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', ...COLOUR, '-chroma_sample_location', 'left',
    file,
  ]);
}

async function sizeAt(intermediate, file, crf) {
  await run('ffmpeg', [
    '-v', 'error', '-y', '-i', intermediate, '-an', '-map_metadata', '-1', '-vf', TAG_FRAMES,
    '-c:v', 'libx264', ...X264, '-crf', String(crf), '-profile:v', 'high', '-level:v', '4.2', '-pix_fmt', 'yuv420p',
    '-g', '9999', '-keyint_min', '9999', '-sc_threshold', '0', ...COLOUR, '-chroma_sample_location', 'left',
    '-movflags', '+faststart', '-fflags', '+bitexact', '-flags:v', '+bitexact', file,
  ]);
  return (await fs.stat(file)).size;
}

/**
 * The best quality under the budget: the lowest CRF, in halves, whose file fits. A file about halves every
 * 6 CRF, so an over-budget first try guesses where to look before bisecting.
 */
export async function encodeWithin(intermediate, file, budget) {
  const tried = new Map();
  const attempt = async (half) => {
    if (!tried.has(half)) {
      const out = `${file}.crf${half}.mp4`;
      tried.set(half, { size: await sizeAt(intermediate, out, half / 2), out });
    }
    return tried.get(half).size;
  };
  const [lowest, highest] = CRF_RANGE.map((v) => v * 2);
  let fits = lowest;
  if ((await attempt(lowest)) > budget) {
    // The lowest CRF known not to fit, and one that does.
    let over = lowest;
    fits = Math.min(highest, lowest + Math.max(1, Math.ceil(12 * Math.log2((await attempt(lowest)) / budget))));
    while (fits < highest && (await attempt(fits)) > budget) {
      over = fits;
      fits = Math.min(highest, fits + Math.max(1, Math.ceil(12 * Math.log2((await attempt(fits)) / budget))));
    }
    while (fits - over > 1) {
      const mid = Math.floor((over + fits) / 2);
      if ((await attempt(mid)) <= budget) fits = mid;
      else over = mid;
    }
  }
  const size = await attempt(fits);
  await fs.rename(tried.get(fits).out, file);
  for (const [half, { out }] of tried) if (half !== fits) await fs.rm(out, { force: true });
  return { crf: fits / 2, bytes: size, fits: size <= budget, tries: tried.size };
}

/** The MP4's codecs parameter, from its avcC box: profile, constraints and level. */
export function avcCodecs(file) {
  const bytes = readFileSync(file);
  const at = bytes.indexOf('avcC');
  if (at < 0) throw new Error(`No avcC in ${file}`);
  const hex = (b) => b.toString(16).padStart(2, '0').toUpperCase();
  return `avc1.${hex(bytes[at + 5])}${hex(bytes[at + 6])}${hex(bytes[at + 7])}`;
}

/** The luma (Y plane) of every MEASURE_EVERY-th frame of a video, one buffer per frame. */
async function lumaFrames(file, width, height) {
  const all = await run('ffmpeg', [
    '-v', 'error', '-threads', '2', '-i', file, '-vf', `select=not(mod(n\\,${MEASURE_EVERY}))`, '-fps_mode', 'passthrough',
    '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-',
  ]);
  const size = (width * height * 3) / 2;
  const frames = [];
  for (let at = 0; at + size <= all.length; at += size) frames.push(all.subarray(at, at + width * height));
  return frames;
}

/**
 * What a video's encodes are measured against: the lossless intermediate's luma, and in each measured frame
 * the body's own pixels, wherever its luma is more than 3 from the background's alone (`background`, RGB).
 */
export async function bodyReference(intermediate, background, width, height) {
  const yuv = await run(
    'ffmpeg',
    [
      '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-i', '-',
      '-vf', `scale=out_color_matrix=bt709:out_range=tv:out_chroma_loc=left:flags=accurate_rnd+full_chroma_int+lanczos`,
      '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-',
    ],
    { input: background },
  );
  const light = yuv.subarray(0, width * height);
  const frames = await lumaFrames(intermediate, width, height);
  const masks = frames.map((frame) => {
    const mask = new Uint8Array(width * height);
    for (let i = 0; i < mask.length; i++) mask[i] = Math.abs(frame[i] - light[i]) > 3 ? 1 : 0;
    return mask;
  });
  return { frames, masks, width, height };
}

/** Luma PSNR of a video against its reference, on the body's own pixels and on the rest. */
export async function bodyPsnr(file, reference) {
  const frames = await lumaFrames(file, reference.width, reference.height);
  if (frames.length !== reference.frames.length) throw new Error(`${file}: ${frames.length} frames measured, not ${reference.frames.length}`);
  const sums = [0, 0];
  const counts = [0, 0];
  frames.forEach((frame, k) => {
    const source = reference.frames[k];
    const mask = reference.masks[k];
    for (let i = 0; i < frame.length; i++) {
      const d = frame[i] - source[i];
      const part = mask[i] ? 0 : 1;
      sums[part] += d * d;
      counts[part]++;
    }
  });
  const psnr = (part) => (sums[part] === 0 ? 99 : +(10 * Math.log10((255 * 255 * counts[part]) / sums[part])).toFixed(2));
  return { body: psnr(0), light: psnr(1), bodyShare: +(counts[0] / (counts[0] + counts[1])).toFixed(3) };
}

/**
 * A WebM (AV1) at the highest CRF as good as the MP4 by luma PSNR on the body and on the light round it.
 * Resolves with its numbers; fails if no CRF in AV1_RANGE is.
 */
export async function encodeAv1(intermediate, file, mp4, reference) {
  const target = await bodyPsnr(mp4.file, reference);
  const tried = new Map();
  const passes = async (crf) => {
    const out = `${file}.crf${crf}.webm`;
    await run('ffmpeg', [
      '-v', 'error', '-y', '-i', intermediate, '-an', '-map_metadata', '-1', '-vf', TAG_FRAMES,
      '-c:v', 'libsvtav1', '-preset', '4', '-crf', String(crf), '-g', '9999', '-pix_fmt', 'yuv420p', ...COLOUR,
      '-fflags', '+bitexact', '-flags:v', '+bitexact', out,
    ]);
    const found = await bodyPsnr(out, reference);
    tried.set(crf, { out, found, bytes: (await fs.stat(out)).size });
    return found.body >= target.body && found.light >= target.light;
  };
  // The highest passing CRF, by bisection from AV1_START: `low` passes (or is below the range), `high` fails.
  let low = AV1_RANGE[0] - 1;
  let high = AV1_RANGE[1] + 1;
  let next = AV1_START;
  while (high - low > 1) {
    if (await passes(next)) low = next;
    else high = next;
    next = Math.floor((low + high) / 2);
  }
  const chosen = tried.get(low);
  for (const [crf, { out }] of tried) if (crf !== low) await fs.rm(out, { force: true });
  if (!chosen) throw new Error(`${file}: no AV1 CRF from ${AV1_RANGE[0]} is as good as the MP4 (${JSON.stringify(target)})`);
  await fs.rename(chosen.out, file);
  const saving = 1 - chosen.bytes / mp4.bytes;
  const level = Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=level', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim());
  return {
    crf: low,
    bytes: chosen.bytes,
    psnr: chosen.found,
    mp4Psnr: target,
    tries: tried.size,
    saving: +saving.toFixed(3),
    codecs: `av01.0.${String(level).padStart(2, '0')}M.08`,
  };
}

/** One decoded frame of a video, as RGB. */
export function decodedFrame(file, index) {
  return run('ffmpeg', ['-v', 'error', '-i', file, '-vf', `select=eq(n\\,${index})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
}

/** Writes RGB (depth 3) or straight RGBA (depth 4) pixels as a WebP. */
export async function webp(pixels, width, height, depth, file, work) {
  const source = path.join(work, `${path.basename(file)}.pam`);
  await fs.writeFile(source, pam(pixels, width, height, depth));
  const alpha = depth === 4 ? ['-alpha_q', '100', '-alpha_filter', 'best'] : [];
  await run('cwebp', ['-quiet', '-q', String(WEBP_Q), '-m', '6', '-sharp_yuv', '-metadata', 'none', ...alpha, source, '-o', file]);
  await fs.rm(source);
}

/** Decodes an image file to raw RGB or RGBA, top row first. */
export function decode(file, depth = 3) {
  return run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', depth === 4 ? 'rgba' : 'rgb24', '-']);
}

export async function savePng(pixels, width, height, depth, file) {
  await run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', depth === 4 ? 'rgba' : 'rgb24', '-s', `${width}x${height}`, '-i', '-', '-frames:v', '1', file], {
    input: pixels,
  });
}
