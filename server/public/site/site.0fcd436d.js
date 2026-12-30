/*
 * The site's one script. No dependencies. Each part looks for its own elements and does nothing without them,
 * and one part failing leaves the others working.
 *   story   the home page told as it scrolls (story.js, made by site-tools/story): after load, never with Reduce Motion
 *   ai      what Plus does, to try: its days, its photo, and the changes it asks to save
 *   rep     the How-To's 3D rep: pause, view and half speed; it starts after load, never with Reduce Motion
 */
(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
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

  // In view, with its poster in: no more waiting unseen.
  const reveal = (el) => el.classList.remove('is-waiting');
  const frames = (n, fn) => requestAnimationFrame(() => (n > 1 ? frames(n - 1, fn) : fn()));
  // Fetched and decoded, ready to show at once.
  const decoded = (url) => {
    const img = new Image();
    img.src = url;
    if (img.decode) return img.decode().catch(() => {});
    return new Promise((done) => { img.onload = img.onerror = () => done(); });
  };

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

  // The 3D rep and its controls. Its files, by view (q, side and top), are #rep's: a poster, an AV1 WebM and an H.264
  // MP4 each. Before anything has played, a change of view swaps the poster; after, the new file loads on a second
  // video, is lined up with the same point in the rep, and swaps in, playing or paused as it was. Off screen it goes
  // back to the poster, and the new file loads once it's seen. Its name is its stage's (role="img"), the same whether
  // a video can play or not; both videos stay aria-hidden.
  function rep() {
    const el = document.querySelector('[data-rep]');
    if (!el) return;
    let cur = el.querySelector('video.rep-video');
    const set = JSON.parse(document.getElementById('rep').textContent);
    let loaded = false;
    const webmSource = cur.querySelector('source[type^="video/webm"]');
    const webmType = webmSource ? webmSource.getAttribute('type') : '';
    // The script loads each file itself (see load): the sources the markup has for no script go, and the
    // video starts over without them, so no browser fetches one later (it has fetched nothing: preload="none").
    cur.querySelectorAll('source').forEach((s) => s.remove());
    try { cur.load(); } catch { /* nothing to reset */ }
    const pp = el.querySelector('.pp');
    const halfBtn = el.querySelector('.half');
    const viewBtns = Array.from(el.querySelectorAll('[data-view]'));
    let view = 'q';
    viewBtns.forEach((b) => { if (b.getAttribute('aria-pressed') === 'true') view = b.getAttribute('data-view'); });
    const files = () => set[view];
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

    const go = () => want && ready && (loaded || asked) && seen && !document.hidden;
    const rate = (v) => {
      v.defaultPlaybackRate = half ? 0.5 : 1;
      v.playbackRate = half ? 0.5 : 1;
    };
    const showWant = () => { if (pp) pp.setAttribute('aria-pressed', String(!want)); };
    // Give a video the file for the view: AV1 where it decodes smoothly in hardware, else H.264, and H.264
    // if the AV1 file fails. onReady runs once the video has its file, onFail if neither loads.
    const load = (v, onFail, onReady) => {
      const f = files();
      const name = view + (webm ? ' webm' : '');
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
    // waiting unseen for its first (is-waiting) shows a moment later, once the new poster has been drawn.
    const poster = (v, url) => {
      posters.set(v, url);
      const drawn = () => {
        if (v.classList.contains('is-waiting')) frames(2, () => { if (posters.get(v) === url) reveal(v); });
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
    // Show the files for the view now chosen.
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
      if (v === view) return;
      view = v;
      viewBtns.forEach((b) => press(b, b.getAttribute('data-view') === v));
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
    if (narrowView && matchMedia('(max-width: 599px)').matches) {
      view = narrowView;
      viewBtns.forEach((b) => press(b, b.getAttribute('data-view') === view));
    }
    // The markup's poster is the 3/4. Another view's waits unseen until it's in (or the
    // file itself, should that come first).
    const first = files();
    if (cur.getAttribute('poster') !== first.poster) {
      cur.classList.add('is-waiting');
      cur.addEventListener('loadeddata', () => reveal(cur), { once: true });
      poster(cur, first.poster);
    }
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
    const start = () => {
      loaded = true;
      sync();
    };
    if (document.readyState === 'complete') start();
    else addEventListener('load', start, { once: true });
    document.addEventListener('visibilitychange', sync);
    addEventListener('pageshow', sync);
    onChange(reduce, () => {
      if (!reduce.matches) return;
      want = false;
      showWant();
      sync();
    });
  }

  // The story loads once the page has, and starts while the reader is at the top, where the page and the story look the
  // same. Reduce Motion, and a slow or metered connection, keep the plain page of sections.
  function story() {
    const el = document.querySelector('.story');
    if (!el) return;
    const link = navigator.connection;
    if (link && (link.saveData || /(^|-)2g$/.test(link.effectiveType || ''))) return;
    let tale = null;
    let asked = false;
    const sync = () => { if (tale) tale.live(!reduce.matches && (tale.isLive || scrollY < innerHeight / 4)); };
    const load = () => {
      if (asked || reduce.matches) return;
      asked = true;
      import(el.getAttribute('data-src')).then((m) => m.tell(el)).then((t) => {
        tale = t;
        sync();
      }).catch((err) => { if (window.console) console.warn('The page stays as it is:', err); });
    };
    addEventListener('scroll', sync, { passive: true });
    onChange(reduce, () => {
      sync();
      load();
    });
    if (document.readyState === 'complete') load();
    else addEventListener('load', load, { once: true });
  }

  // Each AI feature does a small one of what it does, once touched. Anywhere on its tile counts.
  function ai() {
    const tiles = document.querySelector('.ai');
    if (!tiles) return;
    const wait = (ms) => new Promise((done) => setTimeout(done, reduce.matches ? 0 : ms));
    const move = (el, from, to, duration) =>
      (reduce.matches || !el.animate ? Promise.resolve() : el.animate([from, to], { duration, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }).finished);
    const [here, up, down] = [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }, { opacity: 0, transform: 'translateY(10px)' }];
    // What's there leaves, and `fill` puts the next in its place.
    const change = async (el, fill) => {
      await move(el, here, up, 180);
      fill();
      await move(el, down, here, 420);
    };
    const tile = (name, act) => {
      const el = tiles.querySelector(name);
      const button = el.querySelector('.show > button');
      let busy = false;
      button.disabled = false;
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => {
        if (busy) return;
        busy = true;
        act(el.querySelector('.show > :first-child'), button).catch(later).then(() => { busy = false; });
      });
    };
    const line = (words, amount) => {
      const span = document.createElement('span');
      span.append(words + ' ', Object.assign(document.createElement('b'), { textContent: amount }));
      return span;
    };

    // The days: touch one to train on it or to rest, and the split is dealt again. One to six of them.
    const SPLITS = [, 'Full', 'Upper Lower', 'Push Pull Legs', 'Upper Lower Upper Lower', 'Push Pull Legs Upper Lower', 'Push Pull Legs Push Pull Legs'];
    const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const week = tiles.querySelector('.week');
    const days = [...week.querySelectorAll('button')];
    const deal = () => {
      const on = days.filter((day) => day.classList.contains('on'));
      const split = SPLITS[on.length].split(' ');
      days.forEach((day, i) => {
        const name = on.includes(day) ? split[on.indexOf(day)] : '';
        const label = day.querySelector('b');
        day.setAttribute('aria-label', name ? NAMES[i] + ', ' + name : NAMES[i]);
        if (label.textContent === name) return;
        label.textContent = name;
        move(label, down, here, 420);
      });
    };
    days.forEach((day, i) => {
      day.disabled = false;
      day.addEventListener('click', () => {
        const count = days.filter((d) => d.classList.contains('on')).length;
        const on = !day.classList.contains('on');
        if (!on && count === 1) return;
        press(day, on);
        // A seventh day in a row isn't a program: the next one rests.
        if (count === 6 && on) press(days[(i + 1) % 7], false);
        deal();
      });
    });
    if (hasIO && !reduce.matches) {
      week.classList.add('wait');
      days.forEach((day, i) => day.style.setProperty('--turn', i * 60 + 'ms'));
      const seen = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        week.classList.remove('wait');
        setTimeout(() => days.forEach((day) => day.style.removeProperty('--turn')), 1200);
      }, { threshold: 0.6 });
      seen.observe(week);
    }

    // The photo: what's on the wall is read, and is a workout. The next touch is another wall.
    const WALLS = [
      [['Squat', '5 × 5'], ['Bench', '3 × 8'], ['Row', '3 × 10']],
      [['Deadlift', '3 × 5'], ['Pull-Up', '4 × 6'], ['Curl', '3 × 12']],
      [['Press', '4 × 6'], ['Dip', '3 × 10'], ['Lunge', '3 × 8']],
    ];
    let wall = 0;
    tile('.photo', async (board) => {
      if (!board.classList.contains('raw')) {
        wall = (wall + 1) % WALLS.length;
        await change(board, () => {
          board.replaceChildren(...WALLS[wall].map((l) => line(...l)));
          board.classList.add('raw');
        });
        await wait(260);
      }
      board.classList.remove('raw', 'snap');
      void board.offsetWidth;
      board.classList.add('snap');
      await wait(600);
    });

    // What a finished workout says, saved one at a time.
    const SAID = ['Rest longer on incline.', 'Add a set of rows.', 'Bench is ready for 85.'];
    let said = 0;
    tile('.review', async (words, button) => {
      button.textContent = 'Saved';
      button.classList.add('done');
      await wait(900);
      said = (said + 1) % SAID.length;
      await change(words, () => { words.textContent = SAID[said]; });
      button.textContent = 'Save Change';
      button.classList.remove('done');
    });

    // What the week changes for the next: a lift's weight goes up.
    const LIFTS = [['Bench', 82.5, 2.5], ['Squat', 110, 5], ['Deadlift', 140, 5]];
    let lift = 0;
    tile('.weekly', async (weight, button) => {
      const figure = weight.querySelector('b');
      const [, from, more] = LIFTS[lift];
      button.textContent = 'Added';
      for (const el of [button, weight]) el.classList.add('done');
      for (let step = 1; step <= 5; step++) {
        figure.textContent = from + (more * step) / 5;
        await wait(70);
      }
      await wait(1100);
      lift = (lift + 1) % LIFTS.length;
      await change(weight, () => {
        weight.querySelector('span').textContent = LIFTS[lift][0];
        figure.textContent = LIFTS[lift][1];
        weight.classList.remove('done');
      });
      button.textContent = 'Add ' + LIFTS[lift][2] + ' kg';
      button.classList.remove('done');
    });

    // The text as it's pasted, then as sets, a line at a time.
    const TEXTS = [
      [['Squat', 3, 5, 100], ['Bench', 3, 5, 80], ['Row', 3, 8, 70]],
      [['Deadlift', 1, 5, 140], ['Press', 3, 5, 50], ['Chin-Up', 3, 8, 10]],
    ];
    let text = 0;
    tile('.paste', async (lines, button) => {
      if (lines.querySelector('.set')) {
        text = (text + 1) % TEXTS.length;
        await change(lines, () => lines.replaceChildren(...TEXTS[text].map(([name, sets, reps, kg]) =>
          Object.assign(document.createElement('span'), { textContent: name + ' ' + sets + 'x' + reps + ' @ ' + kg }))));
        await wait(320);
      }
      button.classList.add('done');
      button.textContent = 'Ready';
      await Promise.all([...lines.children].map(async (old, i) => {
        await wait(i * 110);
        const [name, sets, reps, kg] = TEXTS[text][i];
        await change(old, () => {
          old.className = 'set';
          old.replaceChildren(name, line('', sets + ' × ' + reps).lastChild, Object.assign(document.createElement('small'), { textContent: kg + ' kg' }));
        });
      }));
      await wait(700);
      button.classList.remove('done');
      button.textContent = 'Paste';
    });
  }

  [story, ai, rep].forEach((part) => {
    try {
      part();
    } catch (err) {
      later(err);
    }
  });
})();
