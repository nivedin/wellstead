// Headless Chrome over the DevTools protocol, with Node's global WebSocket: no library.
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

export const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/**
 * Starts Chrome with its own profile in `profileDir` and returns a client for one page. With `softwareRaster`,
 * Chrome draws the page itself (CSS, images, filters) on the CPU, while WebGL keeps the GPU: on the GPU, the same
 * CSS gradient came out a level different here and there from one screenshot to the next, on the CPU the same
 * every time.
 */
export async function launch(profileDir, { gpu = true, softwareRaster = false } = {}) {
  rmSync(profileDir, { recursive: true, force: true });
  mkdirSync(profileDir, { recursive: true });
  const args = [
    '--headless=new',
    `--user-data-dir=${profileDir}`,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--disable-features=Translate,MediaRouter,OptimizationHints',
    '--hide-scrollbars',
    '--mute-audio',
    '--force-color-profile=srgb',
    '--enable-unsafe-swiftshader',
    ...(gpu ? [] : ['--disable-gpu']),
    ...(softwareRaster ? ['--disable-gpu-rasterization'] : []),
    'about:blank',
  ];
  const child = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start:\n${text}`)), 20000);
    child.stderr.on('data', (chunk) => {
      text += chunk;
      const found = text.match(/DevTools listening on (ws:\/\/\S+)/);
      if (found) {
        clearTimeout(timer);
        resolve(found[1]);
      }
    });
    child.on('exit', (code) => reject(new Error(`Chrome exited (${code}):\n${text}`)));
  });
  child.stderr.resume();
  // Chrome goes when this process does, however it ends.
  const kill = () => child.exitCode === null && child.kill('SIGKILL');
  process.once('exit', kill);
  for (const [signal, number] of [['SIGHUP', 1], ['SIGINT', 2], ['SIGTERM', 15]]) {
    process.once(signal, () => {
      kill();
      process.exit(128 + number);
    });
  }

  const socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 1;
  const waiting = new Map();
  const listeners = new Set();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && waiting.has(message.id)) {
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(`${message.error.message} ${message.error.data ?? ''}`));
      else resolve(message.result);
    } else if (message.method) {
      for (const listener of listeners) listener(message);
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }));
    });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  const errors = [];
  listeners.add((message) => {
    if (message.sessionId !== sessionId) return;
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args);
  });
  await page('Page.enable');
  await page('Runtime.enable');

  return {
    page,
    errors,
    /** Resolves on the next event `method` of this page. */
    once(method) {
      return new Promise((resolve) => {
        const listener = (message) => {
          if (message.sessionId === sessionId && message.method === method) {
            listeners.delete(listener);
            resolve(message.params);
          }
        };
        listeners.add(listener);
      });
    },
    async open(url, { width, height, scale = 1 }) {
      await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
      const loaded = this.once('Page.loadEventFired');
      await page('Page.navigate', { url });
      await loaded;
    },
    /** Evaluates `expression` in the page, awaiting a promise, and returns its value. */
    async evaluate(expression) {
      const { result, exceptionDetails } = await page('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) throw new Error(`${exceptionDetails.text} ${exceptionDetails.exception?.description ?? ''}`);
      return result.value;
    },
    /** A PNG of the page's `clip` in CSS pixels, at the page's scale. */
    async screenshot(clip) {
      const { data } = await page('Page.captureScreenshot', {
        format: 'png',
        clip: { ...clip, scale: 1 },
        captureBeyondViewport: false,
        fromSurface: true,
      });
      return Buffer.from(data, 'base64');
    },
    async close() {
      try {
        await send('Browser.close');
      } catch {}
      socket.close();
      await new Promise((resolve) => (child.exitCode !== null ? resolve() : child.once('exit', resolve)));
      rmSync(profileDir, { recursive: true, force: true });
    },
  };
}
