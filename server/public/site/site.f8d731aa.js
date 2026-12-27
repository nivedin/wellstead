/*
 * The site's one script. No dependencies. Each part looks for its own elements and does nothing without them,
 * and one part failing leaves the others working.
 *   nav     transparent over the hero; a floating pill once the hero has gone (on every page)
 *   rows    each chapter's rows switch its phone's screen and caption
 *   hero    the dust (hero.js, made by site-tools/hero): after load, over its still, never with Reduce Motion
 *   stages  the How-To's 3D rep: pause, view and half speed; it starts after load, never with Reduce Motion
 *   strip   the lift strip's speed, and its rest while it's off screen
 *   images  the hero's still, the strip's lifts and the Up Next card's body, in the accent
 *   colour  the swatches set the accent, kept for every page
 *   rise    sections fade up as they arrive
 *
 * The 3D body is rendered in each accent. The files of every accent are listed in index.html's #accent-media, and
 * the markup names burgundy's, the default and what shows without the script. With another accent, every 3D file
 * is swapped for that accent's as it changes; on a visit with another accent kept from before, each stays unseen
 * until its own file is in (the "am" rules in site.css), so burgundy never shows first.
 */
(() => {
  'use strict';
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const KEY = 'wellstead-accent';
  const NAMES = { burgundy: 'Burgundy', ember: 'Ember', amber: 'Amber', forest: 'Forest', teal: 'Teal', ocean: 'Ocean', indigo: 'Indigo', plum: 'Plum' };
  const hasIO = 'IntersectionObserver' in window;
  const watch = (el, fn, options) => {
    if (!hasIO) return fn(true);
    new IntersectionObserver((entries) => fn(entries[entries.length - 1].isIntersecting), options).observe(el);
  };
  const press = (el, on) => {
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', String(on));
  };
  const onChange = (query, fn) => {
    if (query.addEventListener) query.addEventListener('change', fn);
    else if (query.addListener) query.addListener(fn);
  };
  const later = (err) => setTimeout(() => { throw err; });

  // The accent, and who to tell when it changes.
  const accentNow = () => {
    const name = root.getAttribute('data-accent');
    return NAMES[name] ? name : 'burgundy';
  };
  const accentListeners = [];
  const onAccent = (fn) => accentListeners.push(fn);
  let media = null;
  try {
    const block = document.getElementById('accent-media');
    if (block) media = JSON.parse(block.textContent);
  } catch (err) {
    later(err);
  }
  // In view, with the new accent's file in: no more waiting unseen.
  const reveal = (el) => {
    el.classList.remove('am-swap');
    el.classList.add('am-ok');
  };
  const frames = (n, fn) => requestAnimationFrame(() => (n > 1 ? frames(n - 1, fn) : fn()));
  // Fetched and decoded, ready to show at once.
  const decoded = (url) => {
    const img = new Image();
    img.src = url;
    if (img.decode) return img.decode().catch(() => {});
    return new Promise((done) => { img.onload = img.onerror = () => done(); });
  };

  function nav() {
    const bar = document.querySelector('.nav');
    if (!bar || !hasIO) return;
    let target = document.querySelector('.hero');
    let margin = '-' + bar.offsetHeight + 'px 0px 0px 0px';
    if (!target) {
      target = document.createElement('div');
      target.className = 'nav-sentinel';
      target.setAttribute('aria-hidden', 'true');
      document.body.prepend(target);
      margin = '0px';
    }
    let timer = 0;
    const settle = () => {
      clearTimeout(timer);
      bar.classList.remove('is-pill', 'pill-out');
    };
    watch(target, (inView) => {
      if (!inView) {
        clearTimeout(timer);
        bar.classList.remove('pill-out');
        bar.classList.add('is-pill');
      } else if (bar.classList.contains('is-pill') && !bar.classList.contains('pill-out')) {
        if (reduce.matches) return settle();
        bar.classList.add('pill-out');
        timer = setTimeout(settle, 220);
      }
    }, { rootMargin: margin });
  }

  function rows() {
    const fits = [];
    document.querySelectorAll('.rows[data-rows]').forEach((group) => {
      const list = Array.from(group.querySelectorAll('.row'));
      if (!list.length) return;
      const cap = document.querySelector('[data-cap="' + group.getAttribute('data-rows') + '"]');
      const num = cap && cap.querySelector('.capn-n b');
      const label = cap && cap.querySelector('.capn-l');
      const select = (i) => {
        list.forEach((row, j) => press(row, j === i));
        const screen = document.getElementById(list[i].getAttribute('aria-controls') || '');
        if (screen) Array.from(screen.querySelectorAll('img')).forEach((img, j) => img.classList.toggle('on', j === i));
        if (num) num.textContent = String(i + 1).padStart(2, '0');
        if (label) label.textContent = '· ' + (list[i].getAttribute('data-label') || '');
      };
      list.forEach((row, i) => row.addEventListener('click', () => select(i)));
      fits.push(fitter(group));
    });
    if (fits.length && document.fonts && document.fonts.ready) document.fonts.ready.then(() => fits.forEach((fit) => fit()));
  }

  // Every description in a group takes the height of its tallest, so as one opens and another closes nothing below moves.
  function fitter(group) {
    const measure = () => {
      const texts = group.querySelectorAll('.rx-t');
      if (!texts.length) return;
      group.style.removeProperty('--rx-h');
      let max = 0;
      texts.forEach((t) => { max = Math.max(max, t.getBoundingClientRect().height); });
      group.style.setProperty('--rx-h', Math.ceil(max) + 'px');
    };
    measure();
    if ('ResizeObserver' in window) {
      let width = group.getBoundingClientRect().width;
      let frame = 0;
      new ResizeObserver(() => {
        const w = group.getBoundingClientRect().width;
        if (w === width) return;
        width = w;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(measure);
      }).observe(group);
    } else {
      addEventListener('resize', measure);
    }
    return measure;
  }

  // Each video is fetched whole and played from memory. Workers' static assets answer a byte-range request with the
  // whole file, and Safari won't play a video from a server that does; the files are small.
  const blobs = new Map();
  const fetchFile = (url) => {
    if (!blobs.has(url)) {
      const got = fetch(url)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status + ' ' + url))))
        .then((blob) => URL.createObjectURL(blob));
      got.catch(() => blobs.delete(url));
      blobs.set(url, got);
    }
    return blobs.get(url);
  };

  // One 3D rep and its controls. Its files, by accent and view (q, side and top), are #accent-media's howto:
  // a poster, an AV1 WebM and an H.264 MP4 each. Before anything has played, a change of view or accent swaps the
  // poster; after, the new file loads on a second video, is lined up with the same point in the rep, and swaps in,
  // playing or paused as it was. Off screen it goes back to the poster, and the new file loads once it's seen.
  // Its name is its stage's (role="img"), the same whether a video can play or not; both videos stay aria-hidden.
  function stage(el, env) {
    let cur = el.querySelector('video.rep-video');
    const set = media && media[el.getAttribute('data-stage')];
    if (!cur || !set) return null;
    const webmSource = cur.querySelector('source[type^="video/webm"]');
    const webmType = webmSource ? webmSource.getAttribute('type') : '';
    // The script loads each file itself (see load): the burgundy sources the markup has for no script go, and the
    // video starts over without them, so no browser fetches one later (it has fetched nothing: preload="none").
    cur.querySelectorAll('source').forEach((s) => s.remove());
    try { cur.load(); } catch { /* nothing to reset */ }
    const pp = el.querySelector('.pp');
    const halfBtn = el.querySelector('.half');
    const viewBtns = Array.from(el.querySelectorAll('[data-view]'));
    let view = 'q';
    viewBtns.forEach((b) => { if (b.getAttribute('aria-pressed') === 'true') view = b.getAttribute('data-view'); });
    let accent = accentNow();
    const files = () => set[accent] && set[accent][view];
    let want = !reduce.matches;
    let asked = false;
    let seen = false;
    let half = false;
    let webm = false;
    let ready = false;
    let spare = null;
    let token = 0;
    let lead = 0.05;
    const shown = new WeakMap();
    const posters = new WeakMap();

    const go = () => want && ready && (env.loaded || asked) && seen && !document.hidden;
    const rate = (v) => {
      v.defaultPlaybackRate = half ? 0.5 : 1;
      v.playbackRate = half ? 0.5 : 1;
    };
    const showWant = () => { if (pp) pp.setAttribute('aria-pressed', String(!want)); };
    // Give a video the file for the accent and view: AV1 where it decodes smoothly in hardware, else H.264, and H.264
    // if the AV1 file fails. onReady runs once the video has its file, onFail if neither loads.
    const load = (v, onFail, onReady) => {
      const f = files();
      if (!f) return onFail();
      const name = accent + ' ' + view + (webm ? ' webm' : '');
      if (shown.get(v) === name) return;
      shown.set(v, name);
      v.removeAttribute('src');
      v.querySelectorAll('source').forEach((s) => s.remove());
      const urls = webm && f.webm ? [f.webm, f.mp4] : [f.mp4];
      const next = (i) => {
        if (shown.get(v) !== name) return;
        if (i === urls.length) {
          shown.delete(v); // so that pressing Play tries again
          return onFail();
        }
        fetchFile(urls[i]).then((url) => {
          if (shown.get(v) !== name) return;
          v.addEventListener('error', () => { if (shown.get(v) === name && v.src === url) next(i + 1); }, { once: true });
          v.src = url;
          rate(v);
          if (onReady) onReady();
        }, () => next(i + 1));
      };
      next(0);
    };
    const idle = (v) => {
      v.pause();
      shown.delete(v);
      v.preload = 'none';
      v.removeAttribute('src');
      v.querySelectorAll('source').forEach((s) => s.remove());
      try { v.load(); } catch { /* nothing to unload */ }
    };
    // A video's poster changes once the new image is in, so the old one shows until then rather than nothing. One
    // waiting unseen for its first (am-swap) shows a moment later, once the new poster has been drawn.
    const poster = (v, url) => {
      posters.set(v, url);
      const drawn = () => {
        if (v.classList.contains('am-swap')) frames(2, () => { if (posters.get(v) === url) reveal(v); });
      };
      if (v.getAttribute('poster') === url) return drawn();
      decoded(url).then(() => {
        if (posters.get(v) !== url) return;
        v.poster = url;
        drawn();
      });
    };
    const failed = (v) => () => {
      // Nothing to play: show it paused, so the poster stays and Play is offered.
      if (v !== cur) return;
      want = false;
      showWant();
    };
    const sync = () => {
      if (go()) {
        if (!cur.paused) return;
        const v = cur;
        if (v.readyState < 2) load(v, failed(v), sync);
        if (!v.getAttribute('src')) return; // on its way: sync runs again when it's there
        const p = v.play();
        if (p && p.catch) p.catch((err) => {
          // Blocked by Low Power Mode or a browser setting: show it paused, so Play is offered.
          if (err && err.name !== 'AbortError' && v === cur && v.paused) failed(v)();
        });
      } else if (!cur.paused) {
        cur.pause();
      }
    };
    const swap = (t) => {
      if (t !== token || !spare) return;
      const old = cur;
      cur = spare;
      spare = old;
      // How far behind the old one the new one starts, to lead the next switch by: a seek and a start take a moment.
      const d = cur.duration;
      if (!cur.paused && !old.paused && d > 0 && isFinite(d)) {
        let slip = old.currentTime - cur.currentTime;
        if (slip > d / 2) slip -= d;
        if (slip < -d / 2) slip += d;
        lead = Math.min(0.3, Math.max(0, lead + slip / (cur.playbackRate || 1) / 2));
      }
      cur.classList.remove('is-spare');
      old.classList.add('is-spare');
      idle(old);
      old.setAttribute('poster', cur.getAttribute('poster') || '');
      sync();
    };
    const makeSpare = () => {
      spare = cur.cloneNode(false);
      // In the same task, before the clone starts loading the file it copied.
      spare.removeAttribute('src');
      reveal(spare);
      spare.classList.add('is-spare');
      spare.setAttribute('aria-hidden', 'true');
      spare.muted = true;
      spare.playsInline = true;
      cur.after(spare);
      return spare;
    };
    // Show the files for the accent and view now chosen.
    const change = () => {
      const f = files();
      const t = ++token;
      if (spare) {
        idle(spare);
        spare.poster = f.poster;
      }
      if (cur.readyState < 2) {
        // Only the poster is showing: change it, and the file if it was already on its way.
        poster(cur, f.poster);
        if (shown.has(cur)) load(cur, failed(cur), sync);
        sync();
        return;
      }
      if (!seen) {
        // Off screen: back to the poster, and the new file when it's seen.
        idle(cur);
        poster(cur, f.poster);
        return;
      }
      const next = spare || makeSpare();
      next.poster = f.poster;
      next.preload = 'auto';
      load(next, () => swap(t), () => {
        // Playing it, muted and unseen, also makes Safari load it now rather than wait.
        const kick = next.play();
        if (kick && kick.catch) kick.catch(() => {});
      });
      next.addEventListener('loadeddata', () => {
        if (t !== token) return;
        next.addEventListener('seeked', () => {
          if (t !== token) return;
          if (!go()) {
            next.pause();
            return swap(t);
          }
          const p = next.play();
          if (p && p.then) p.then(() => swap(t), () => swap(t));
          else swap(t);
        }, { once: true });
        const d = next.duration;
        const ahead = go() ? lead * next.playbackRate : 0;
        next.currentTime = d > 0 && isFinite(d) ? (cur.currentTime + ahead) % d : 0;
      }, { once: true });
    };
    const setView = (v) => {
      if (v === view || !set[accent] || !set[accent][v]) return;
      view = v;
      viewBtns.forEach((b) => press(b, b.getAttribute('data-view') === v));
      change();
    };
    const setAccent = (a) => {
      if (a === accent || !set[a] || !set[a][view]) return;
      accent = a;
      change();
    };
    // AV1 only where the browser says it decodes this size smoothly and power-efficiently: it loops for as long as it shows.
    const probe = () => {
      const mc = navigator.mediaCapabilities;
      if (!webmType || !cur.canPlayType(webmType)) return Promise.resolve(false);
      if (!mc || !mc.decodingInfo) return Promise.resolve(cur.canPlayType(webmType) === 'probably');
      return mc.decodingInfo({
        type: 'file',
        video: { contentType: webmType, width: cur.width || 1040, height: cur.height || 1040, bitrate: 400000, framerate: 60 },
      }).then((r) => !!(r && r.supported && r.smooth && r.powerEfficient));
    };

    if (pp) pp.addEventListener('click', () => {
      want = !want;
      if (want) asked = true;
      showWant();
      sync();
    });
    if (halfBtn) halfBtn.addEventListener('click', () => {
      half = !half;
      press(halfBtn, half);
      rate(cur);
      if (spare) rate(spare);
    });
    viewBtns.forEach((b) => b.addEventListener('click', () => setView(b.getAttribute('data-view'))));
    const narrowView = el.getAttribute('data-narrow-view');
    if (narrowView && matchMedia('(max-width: 599px)').matches && set[accent] && set[accent][narrowView]) {
      view = narrowView;
      viewBtns.forEach((b) => press(b, b.getAttribute('data-view') === view));
    }
    // The markup's poster is burgundy's 3/4. Another accent's, or another view's, waits unseen until it's in (or the
    // file itself, should that come first).
    const first = files();
    if (first && cur.getAttribute('poster') !== first.poster) {
      cur.classList.add('am-swap');
      cur.addEventListener('loadeddata', () => reveal(cur), { once: true });
      poster(cur, first.poster);
    } else {
      reveal(cur);
    }
    onAccent(setAccent);
    showWant();
    let answer;
    try { answer = probe(); } catch { answer = Promise.resolve(false); }
    answer.then((ok) => { webm = ok; }, () => {}).then(() => {
      ready = true;
      sync();
    });
    watch(el, (inView) => {
      seen = inView;
      sync();
    }, { rootMargin: '100px 0px' });
    return {
      sync,
      stop() {
        want = false;
        showWant();
        sync();
      },
    };
  }

  function stages() {
    const env = { loaded: false };
    const list = [];
    document.querySelectorAll('[data-stage]').forEach((el) => {
      const s = stage(el, env);
      if (s) list.push(s);
    });
    if (!list.length) return;
    const all = () => list.forEach((s) => s.sync());
    const start = () => {
      env.loaded = true;
      all();
    };
    if (document.readyState === 'complete') start();
    else addEventListener('load', start, { once: true });
    document.addEventListener('visibilitychange', all);
    addEventListener('pageshow', all);
    onChange(reduce, () => { if (reduce.matches) list.forEach((s) => s.stop()); });
  }

  // The hero's dust. It loads once the page has, draws the still's own picture and takes its place. Reduce Motion, a
  // browser that can't draw it, a slow or metered connection, and a device that can't keep it up all keep the still.
  function hero() {
    const el = document.querySelector('.hero');
    const canvas = el && el.querySelector('.dust');
    if (!canvas || !hasIO || !('DecompressionStream' in window) || !('WebGL2RenderingContext' in window)) return;
    const link = navigator.connection;
    if (link && (link.saveData || /(^|-)2g$/.test(link.effectiveType || ''))) return;
    let dust = null;
    let asked = false;
    let seen = false;
    let settled = false;
    const still = () => {
      dust = null;
      el.classList.remove('is-live');
    };
    const sync = () => { if (dust) dust.run(settled && seen && !document.hidden && !reduce.matches); };
    const load = () => {
      if (asked || reduce.matches || !seen) return;
      asked = true;
      import(canvas.getAttribute('data-src')).then((m) => m.start({
        canvas,
        hero: el,
        stage: el.querySelector('.hero-stage'),
        body: canvas.getAttribute('data-body'),
        accent: accentNow(),
        onStop: still,
      })).then((d) => {
        dust = d;
        dust.setAccent(accentNow());
        el.classList.toggle('is-live', !reduce.matches);
        // It moves once it has faded in over the still, which is the same picture.
        setTimeout(() => {
          settled = true;
          sync();
        }, 550);
      }).catch((err) => {
        still();
        if (window.console) console.warn('The hero stays still:', err);
      });
    };
    onAccent((accent) => { if (dust) dust.setAccent(accent); });
    document.addEventListener('visibilitychange', sync);
    addEventListener('pageshow', sync);
    onChange(reduce, () => {
      if (dust) el.classList.toggle('is-live', !reduce.matches);
      sync();
      load();
    });
    const begin = () => watch(el, (inView) => {
      seen = inView;
      sync();
      load();
    });
    if (document.readyState === 'complete') begin();
    else addEventListener('load', begin, { once: true });
  }

  function strip() {
    const box = document.querySelector('.strip');
    const track = box && box.querySelector('.track');
    if (!track) return;
    // The same speed for every lift, however many there are: site.css gives each 10 s.
    const lifts = track.querySelectorAll('.lift:not(.copy)').length;
    if (lifts) track.style.setProperty('--lifts', String(lifts));
    watch(box, (inView) => track.classList.toggle('idle', !inView));
  }

  // The hero's still (data-hero), the strip's lifts (data-lift) and the Up Next card's body (data-body), in the accent. One that has shown an image
  // gets the new one once it's in, so the old one shows until then; the rest just change, and load when they're near.
  // The first time, with burgundy's file in the markup and another accent, each waits unseen until its own is in.
  function images() {
    if (!media) return;
    const list = [];
    document.querySelectorAll('img[data-lift]').forEach((img) => {
      const files = media.lift && media.lift[img.getAttribute('data-lift')];
      if (files) list.push({ img, files });
    });
    document.querySelectorAll('img[data-hero]').forEach((img) => { if (media.hero) list.push({ img, files: media.hero }); });
    document.querySelectorAll('img[data-body]').forEach((img) => { if (media.body) list.push({ img, files: media.body }); });
    const wanted = new WeakMap();
    const show = (accent, first) => list.forEach(({ img, files }) => {
      const url = files[accent];
      wanted.set(img, url);
      if (!url || img.getAttribute('src') === url) return reveal(img);
      if (first) {
        img.classList.add('am-swap');
        const done = () => {
          img.removeEventListener('load', done);
          img.removeEventListener('error', done);
          reveal(img);
        };
        img.addEventListener('load', done);
        img.addEventListener('error', done);
        img.src = url;
      } else if (img.complete && img.naturalWidth) {
        decoded(url).then(() => { if (wanted.get(img) === url) img.src = url; });
      } else {
        img.src = url;
      }
    });
    show(accentNow(), true);
    onAccent((accent) => show(accent, false));
  }

  function colour() {
    const radios = Array.from(document.querySelectorAll('input[name="accent"]'));
    const label = document.querySelector('.swname');
    const apply = (name, save) => {
      if (!NAMES[name]) return;
      const changed = name !== accentNow();
      root.setAttribute('data-accent', name);
      radios.forEach((r) => { r.checked = r.value === name; });
      if (label) label.textContent = NAMES[name];
      if (save) {
        try { localStorage.setItem(KEY, name); } catch { /* private mode: this page only */ }
      }
      if (changed) accentListeners.forEach((fn) => {
        try {
          fn(name);
        } catch (err) {
          later(err);
        }
      });
    };
    const saved = () => {
      let name = null;
      try { name = localStorage.getItem(KEY); } catch { /* none */ }
      return NAMES[name] ? name : root.getAttribute('data-accent') || 'burgundy';
    };
    radios.forEach((r) => r.addEventListener('change', () => { if (r.checked) apply(r.value, true); }));
    apply(saved(), false);
    addEventListener('pageshow', () => apply(saved(), false));
    addEventListener('storage', (e) => { if (e.key === KEY && NAMES[e.newValue]) apply(e.newValue, false); });
  }

  function rise() {
    if (reduce.matches || !hasIO) return;
    const els = document.querySelectorAll('[data-rise]');
    if (!els.length) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('in');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -10% 0px' });
    const edge = innerHeight * 0.9;
    els.forEach((el) => {
      if (el.getBoundingClientRect().top < edge) el.classList.add('in', 'now');
      else io.observe(el);
    });
    root.classList.add('rise');
  }

  [nav, rows, hero, stages, strip, images, colour, rise].forEach((part) => {
    try {
      part();
    } catch (err) {
      later(err);
    }
  });
  // What no part took in hand (no #accent-media, a part that failed first) shows as the markup has it, without waiting.
  document.querySelectorAll('.am:not(.am-swap):not(.am-ok)').forEach(reveal);
})();
