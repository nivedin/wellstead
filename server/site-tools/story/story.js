/**
 * The home page's story: one workout, a scene at a time as the page scrolls, one thing on a black stage, and what can be
 * touched is the thing itself. The markup is a plain page of sections, which is what shows without this, with Reduce
 * Motion, and until all of it is in; then .story-live on <html> pins it and site.css lays the scenes over one another.
 * site.css says where each scene's figure stands.
 */
import { bench, clamp, figure, loaded, mix, platesFor, reload, seg, Stage } from './scenes.js';

/** Between two scenes, and how long each stays, in screens of scrolling; `light` is how strong the light behind it is. */
const MOVE = 0.42;
const SCENES = [
  { id: 'features', hold: 0.5, light: 0.55 },
  { id: 'how-to', hold: 0.7, light: 0.3 },
  { id: 'log', hold: 1.2, light: 0.55 },
  { id: 'rest', hold: 0.95, light: 0.5 },
  { id: 'lock', hold: 0.5, light: 0.4 },
  { id: 'finish', hold: 0.75, light: 0.7 },
  { id: 'review', hold: 0.5, light: 0.45 },
  { id: 'stronger', hold: 1.6, light: 0.55 },
  // The last screen of it is the sheet sliding over.
  { id: 'year', hold: 1.75, light: 0.4 },
];
/** The hero's body draws back into the phone. */
const BACK = [0.1, 0.92];
/** Where that body is on the app's Today: a part of its 390 × 844 screen. */
const CLOSE = [60 / 390, 118 / 844, 330 / 390];
/** The parts of the app's stage the bench, the lifter at rest and the body stand on. */
const BENCH = [-40, 92, 470, 660];
const SEAT = [0, 204, 390, 640];
const BODY = [0, 220, 390, 624];
/** What's on the bar as the year goes by. */
const YEAR = [[1, 20], [20, 40], [60, 60], [110, 70], [165, 80], [240, 85], [300, 90], [350, 95]];
/** Each muscle the workout trained, when it lights and how much. By their places in the masks: chest, shoulders, triceps, abs. */
const TRAINED = [[0, 0.02, 1], [2, 0.16, 0.8], [4, 0.28, 0.75], [6, 0.36, 0.18]];
const TOTALS = [4310, 16, 2];
const COLUMNS = 21;

/** A year of days: which were trained. */
function trainedDays() {
  const days = [];
  let seed = 5;
  const chance = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let day = 0; day < 363; day++) if ([1, 2, 4, 6].includes((day + 4) % 7) ? chance() < 0.82 : chance() < 0.05) days.push(day);
  return [...days, 363];
}

/** Gets the story in `story` ready; what's returned pins the page and tells it. */
export async function tell(story) {
  const root = document.documentElement;
  const pin = story.querySelector('.pin');
  const find = (selector) => story.querySelector(selector);
  const [copy, close, glow] = ['.hero-copy', '.hero-body', '.glow'].map(find);

  // When everything happens, in screens.
  let at = BACK[1];
  const scenes = SCENES.map((scene) => {
    const el = document.getElementById(scene.id);
    const one = { ...scene, el, at, end: at + scene.hold, copy: el.querySelector('.scene-copy'), fig: el.querySelector('.fig') };
    at = one.end + MOVE;
    return one;
  });
  const { end } = scenes.at(-1);
  const by = Object.fromEntries(scenes.map((scene) => [scene.id, scene]));
  const phone = by.features.el.querySelector('.phone');

  await document.fonts.load('700 100px Inter');
  const press = await bench();
  const resting = await figure({ body: 'seat-cold-0', hot: 'seat-hot-1', mask: 'mask-seat', muscles: [0, 2, 4] });
  const trained = await figure({ body: 'front-0', hot: 'front-1', mask: 'mask-front', muscles: TRAINED.map(([m]) => m) });
  // The phones, so none is still loading when its scene comes.
  await Promise.all([...story.querySelectorAll('.phone.real img')].map((image) => {
    image.loading = 'eager';
    return image.decode();
  }));

  const stage = (id, part) => new Stage(by[id].el.querySelector('canvas.real'), part);
  const set = stage('log', BENCH);
  const seat = stage('rest', SEAT);
  const body = stage('finish', BODY);
  const strong = stage('stronger', BENCH);
  const dots = stage('year', [0, 0, COLUMNS, 18]);
  const accent = getComputedStyle(root).getPropertyValue('--accent');

  let live = false;
  let unit = 1;
  let s = 0;
  const touched = new Set();
  const style = (el, name, value) => {
    touched.add(el);
    if (el.style[name] !== value) el.style[name] = value;
  };
  const show = (el, on) => {
    style(el, 'opacity', on > 0.999 ? '1' : on < 0.001 ? '0' : on.toFixed(3));
    style(el, 'visibility', on > 0.001 ? 'visible' : 'hidden');
  };
  const say = (el, text) => { if (el.textContent !== text) el.textContent = text; };

  /** Where the hero's body starts, where it ends on the phone, and the phone. */
  let [home, there, held] = [];
  function fit() {
    unit = pin.offsetHeight;
    style(story, 'height', `${(end + 1) * unit}px`);
    // Measured where they rest. A figure that's away has no box, so all are back for it.
    for (const one of scenes) {
      one.el.classList.remove('far');
      one.near = undefined;
      style(one.fig, 'scale', '1');
    }
    style(phone, 'transform', 'none');
    style(close, 'transform', 'none');
    home = close.getBoundingClientRect();
    held = phone.getBoundingClientRect();
    const screen = phone.querySelector('.screen').getBoundingClientRect();
    there = { left: screen.left + CLOSE[0] * screen.width, top: screen.top + CLOSE[1] * screen.height, width: CLOSE[2] * screen.width };
    for (const [to, id] of [[set, 'log'], [seat, 'rest'], [body, 'finish'], [strong, 'stronger'], [dots, 'year']]) to.fit(by[id].fig.offsetHeight);
    rule.width = rule.clientWidth * 2;
    rule.height = rule.clientHeight * 2;
    ruled = -1;
  }

  // Scrolling there and stopping if the reader takes over.
  let gliding = 0;
  const halt = () => { gliding = 0; };
  for (const type of ['wheel', 'touchstart', 'keydown']) addEventListener(type, halt, { passive: true });
  const jump = (to) => scrollTo({ top: to * unit, behavior: 'instant' });
  const glide = (to) => {
    const [start, began] = [scrollY / unit, performance.now()];
    const long = clamp(Math.abs(to - start) * 900, 700, 2200);
    const id = (gliding = began);
    const go = (now) => {
      if (gliding !== id || !live) return;
      const t = clamp((now - began) / long);
      jump(mix(start, to, seg(t, 0, 1)));
      if (t < 1) requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  };

  // The bar, and what's done to it.
  const bar = () => {
    let slides = loaded([], 'kg');
    let on = 20;
    let since = -1e9;
    return {
      get kg() { return on; },
      set(kg, now) {
        if (kg === on) return false;
        slides = reload(slides, now - since, platesFor(kg), 'kg');
        since = now;
        [on, kg] = [kg, on];
        return on > kg;
      },
      draw(to, p, now, figures = on) {
        const t = Math.min(now - since, 3000);
        to.draw(`${Math.round(p * 600)} ${on} ${figures} ${t}`, (c) => press.draw(c, { p, slides, t, figures: String(figures) }));
      },
    };
  };
  /** A rep, `ms` after it began. */
  const rep = (ms) => (ms < 0 || ms > 1500 ? 0 : seg(ms, 0, 650) * (1 - seg(ms, 700, 1450)));

  const [less, log, more] = ['.less', '.log', '.more'].map(find);
  const mine = { bar: bar(), kg: 80, sets: 1, rep: -1e9, logged: false };
  const change = (by5) => { mine.kg = clamp(mine.kg + by5, 20, 180); };
  less.addEventListener('click', () => change(-2.5));
  more.addEventListener('click', () => change(2.5));
  log.addEventListener('click', () => {
    const now = performance.now();
    if (now - mine.rep < 1500) return;
    Object.assign(mine, { rep: now, logged: true });
    setTimeout(() => {
      mine.sets = (mine.sets % 3) + 1;
      say(log, `Log Set ${mine.sets} of 3`);
    }, 750);
    setTimeout(() => { if (live && s > by.log.at - 0.2 && s < by.log.end) glide(by.rest.at + 0.1); }, 1500);
  });
  find('.start').addEventListener('click', () => glide(by.log.at + 0.45));

  // The year on the bar, and the days to drag.
  const year = { bar: bar(), rep: -1e9, figures: 20 };
  const [first, last] = [by.stronger.at + 0.1, by.stronger.end - 0.2];
  const slider = find('.days');
  const rule = slider.querySelector('canvas');
  let ruled = -1;
  const drag = (e) => {
    const r = slider.getBoundingClientRect();
    halt();
    jump(mix(first, last, clamp((e.clientX - r.left) / r.width)));
  };
  let holding = false;
  slider.addEventListener('pointerdown', (e) => {
    holding = true;
    slider.setPointerCapture(e.pointerId);
    drag(e);
  });
  slider.addEventListener('pointermove', (e) => { if (holding) drag(e); });
  for (const type of ['pointerup', 'pointercancel']) slider.addEventListener(type, () => { holding = false; });
  slider.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 7, ArrowUp: 7, ArrowLeft: -7, ArrowDown: -7 }[e.key];
    if (!step) return;
    e.preventDefault();
    jump(clamp(scrollY / unit + (step / 364) * (last - first), first, last));
  });
  function drawDays(day) {
    if (day === ruled) return;
    ruled = day;
    slider.setAttribute('aria-valuenow', day);
    const c = rule.getContext('2d');
    const w = rule.width / 2;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, w, 74);
    const x = (d) => 1 + ((d - 1) / 364) * (w - 2);
    const n = w < 600 ? 73 : 183;
    for (let i = 0; i < n; i++) {
      const d = 1 + (i * 364) / (n - 1);
      const h = 9 + 22 * Math.max(0, 1 - Math.abs(d - day) / 16) ** 2;
      c.fillStyle = d <= day ? accent : '#48454b';
      c.fillRect(x(d) - 0.75, 52 - h, 1.5, h);
    }
    c.fillStyle = '#fff';
    c.fillRect(x(day) - 1, 14, 2, 38);
    c.font = '600 14px Inter';
    c.fillStyle = '#c9c6cc';
    const wide = c.measureText(`Day ${day}`).width;
    c.fillText(`Day ${day}`, clamp(x(day) - wide / 2, 0, w - wide), 69);
  }

  const totals = [...by.finish.el.querySelectorAll('.sum b')];
  const [lifted, kept] = [by.finish, by.year].map((one) => one.el.querySelector('.big span'));
  const days = trainedDays();
  const isTrained = new Set(days);
  const count = by.year.el.querySelector('.sum b');

  function draw(now) {
    // The hero: its body draws back until it's the one on the phone, which comes in around it.
    const m = seg(s, ...BACK);
    const wide = home.width ** (1 - m) * there.width ** m;
    const gone = (home.width - wide) / (home.width - there.width);
    const [left, top] = [mix(home.left, there.left, gone), mix(home.top, there.top, gone)];
    const [k, grown] = [wide / home.width, wide / there.width];
    style(close, 'transform', `translate(${(left - home.left).toFixed(2)}px, ${(top - home.top).toFixed(2)}px) scale(${k.toFixed(5)})`);
    style(phone, 'transform', m === 1 ? 'none' : `translate(${(left - held.left - grown * (there.left - held.left)).toFixed(2)}px, ${(top - held.top - grown * (there.top - held.top)).toFixed(2)}px) scale(${grown.toFixed(5)})`);
    show(phone, seg(m, 0.45, 0.95));
    show(close, m < 1 ? 1 : 0);
    show(copy, 1 - seg(s, 0.08, 0.36));

    // Each scene: its words, then its figure, a little nearer as it comes and as it goes.
    let light = 1 - m;
    for (const one of scenes) {
      const opening = one === scenes[0];
      const closing = one === scenes.at(-1);
      const near = s > one.at - (opening ? BACK[1] : MOVE) && s < one.end + MOVE;
      const words = seg(s, one.at - 0.24, one.at) * (closing ? 1 : 1 - seg(s, one.end, one.end + 0.16));
      // Unseen but still there for a screen reader.
      style(one.copy, 'opacity', words.toFixed(3));
      style(one.copy, 'translate', `0 ${((s < one.at + 0.1 ? 1 : -1) * (1 - words) * 18).toFixed(1)}px`);
      const come = opening ? m : seg(s, one.at - 0.2, one.at + 0.08);
      const go = closing ? 0 : seg(s, one.end, one.end + 0.2);
      one.on = come * (1 - go);
      show(one.fig, opening ? 1 - go : one.on);
      style(one.fig, 'scale', (1 - (opening ? 0 : 0.035 * (1 - come)) + 0.025 * go).toFixed(4));
      light += one.on * one.light;
      const active = words > 0.6;
      if (one.active !== active) one.el.classList.toggle('on', (one.active = active));
      if (one.near !== near) one.el.classList.toggle('far', !(one.near = near));
    }
    style(glow, 'opacity', Math.max(0.22, light).toFixed(3));

    // one set
    const l = by.log;
    if (s < l.at - 0.3) mine.logged = false;
    const step = Math.floor((s - l.at - 0.05) / 0.08);
    mine.bar.set(step < 0 ? 20 : [50, 70][step] ?? mine.kg, now);
    const follow = mine.logged ? 0 : Math.sin(Math.PI * clamp((s - l.at - 0.55) / 0.5));
    if (l.on > 0) mine.bar.draw(set, Math.max(rep(now - mine.rep), follow), now);
    show(find('.do'), seg(s, l.at + 0.1, l.at + 0.28));

    // the rest after it: what the set lit cools as the time runs out
    const r = by.rest;
    if (r.on > 0) {
      const u = clamp((s - r.at - 0.05) / (r.hold - 0.1));
      const left = Math.round(120 * (1 - u));
      const heat = 1 - 0.88 * seg(u, 0, 1);
      seat.draw(`${left} ${heat.toFixed(3)}`, (c) => {
        resting.draw(c, { 0: heat, 2: heat * 0.6, 4: heat * 0.6 });
        c.font = '700 118px Inter';
        c.letterSpacing = '-5px';
        c.fillStyle = '#fff';
        c.textAlign = 'center';
        c.fillText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, 190, 312);
        c.textAlign = 'left';
      });
    }

    // what it trained
    const f = by.finish;
    if (f.on > 0) {
      const t = s - f.at;
      const lit = Object.fromEntries(TRAINED.map(([muscle, a, much]) => [muscle, seg(t, a, a + 0.24) * much]));
      body.draw(JSON.stringify(lit), (c) => trained.draw(c, lit));
    }
    const done = seg(s, f.at - 0.1, f.at + 0.45);
    totals.forEach((el, i) => say(el, Math.round(TOTALS[i] * done).toLocaleString('en-US')));
    say(lifted, totals[0].textContent);

    // the year on the bar
    const g = by.stronger;
    const day = Math.round(mix(1, 365, clamp((s - first) / (last - first))));
    if (year.bar.set(YEAR.findLast(([d]) => d <= day)[1], now)) year.rep = now + 380;
    year.figures += (year.bar.kg - year.figures) * 0.14;
    if (Math.abs(year.bar.kg - year.figures) < 0.4) year.figures = year.bar.kg;
    if (g.on > 0) year.bar.draw(strong, rep(now - year.rep), now, Math.round(year.figures));
    show(slider, g.on);
    if (g.near) drawDays(day);

    // and in days, then the sheet comes over it
    const y = by.year;
    if (y.on > 0) {
      const upTo = Math.round(365 * seg(s, y.at - 0.15, y.at + 0.55));
      say(count, String(days.filter((d) => d < upTo).length));
      say(kept, count.textContent);
      dots.draw(String(upTo), (c) => {
        for (let d = 0; d < 365; d++) {
          const on = d < upTo && isTrained.has(d);
          c.fillStyle = !on ? '#2c2a2e' : d === 363 ? '#fff' : accent;
          c.beginPath();
          c.arc((d % COLUMNS) + 0.5, Math.floor(d / COLUMNS) + 0.5, on ? 0.33 : 0.09, 0, 7);
          c.fill();
        }
      });
    }
    const under = seg(s, end - 1, end);
    style(y.el, 'scale', (1 - 0.05 * under).toFixed(4));
    style(y.el, 'opacity', (1 - 0.7 * under).toFixed(3));
  }

  let frame = 0;
  let before = 0;
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - before) / 1000);
    before = now;
    const to = scrollY / unit;
    s = Math.abs(to - s) > 4 || Math.abs(to - s) < 0.0004 ? to : s + (to - s) * (1 - Math.exp(-dt * 10));
    if (s < end + 0.1) draw(now);
  }

  // A link to a part of the story, and the keyboard reaching one, go to its scene.
  document.addEventListener('click', (e) => {
    const link = e.target.closest?.('a[href*="#"]');
    const scene = live && link && link.pathname === location.pathname && by[link.hash.slice(1)];
    if (!scene) return;
    e.preventDefault();
    glide(scene.at + 0.15);
  });
  story.addEventListener('focusin', (e) => {
    const scene = live && e.target.matches(':focus-visible') && scenes.find((one) => one.el.contains(e.target));
    if (scene && !scene.el.classList.contains('on')) jump(scene.at + 0.35);
  });
  // How tall the sheets are that another slides over: site.css stops each at its foot by that.
  const deep = new ResizeObserver((sheets) => {
    for (const { target } of sheets) target.style.setProperty('--deep', `${target.offsetHeight}px`);
  });
  for (const sheet of document.querySelectorAll('.all, .cost')) deep.observe(sheet);
  // A mouse over a plan is enough to see its price.
  document.querySelector('.plans').addEventListener('pointerover', (e) => {
    const plan = e.pointerType === 'mouse' && e.target.closest('label')?.querySelector('input');
    if (plan) plan.checked = true;
  });
  const resized = new ResizeObserver(() => {
    if (!live) return;
    const was = scrollY / unit;
    const tall = unit;
    fit();
    if (unit !== tall) jump(was);
  });

  return {
    get isLive() { return live; },
    /** Pins the page and tells the story, or gives the plain page back at the same part. */
    live(on) {
      if (on === live) return;
      live = on;
      root.classList.toggle('story-live', on);
      if (on) {
        s = scrollY / pin.offsetHeight;
        fit();
        resized.observe(pin);
        before = performance.now();
        frame = requestAnimationFrame(tick);
        history.scrollRestoration = 'manual';
        return;
      }
      cancelAnimationFrame(frame);
      resized.disconnect();
      for (const one of scenes) {
        one.el.classList.remove('on', 'far');
        one.near = one.active = undefined;
      }
      history.scrollRestoration = 'auto';
      const scene = scenes.findLast((one) => s >= one.at - MOVE / 2);
      const below = s > end - 0.5;
      const depth = scrollY - end * unit;
      for (const el of touched) for (const name of ['opacity', 'visibility', 'translate', 'scale', 'transform', 'height']) el.style[name] = '';
      totals.forEach((el, i) => say(el, TOTALS[i].toLocaleString('en-US')));
      if (below) scrollTo({ top: document.querySelector('.sheet').offsetTop + Math.max(0, depth), behavior: 'instant' });
      else if (scene) scene.el.scrollIntoView({ behavior: 'instant' });
    },
  };
}
