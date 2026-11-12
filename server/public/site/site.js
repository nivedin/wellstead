/* The page's one script: the lights, the phone that turns and changes screen as the page passes, and the accent picker. */
(() => {
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const wide = matchMedia('(min-width: 860px)');

  /* The app's accents (src/constants/accents.ts): the swatch is the accent on a dark page, the rest its gradient. */
  const accents = {
    burgundy: { name: 'Burgundy', swatch: '#E0607E', base: '#14050B', left: '#B0244F', right: '#D9506F', low: '#FFC9D3' },
    ember: { name: 'Ember', swatch: '#F0814F', base: '#170804', left: '#BF4413', right: '#E8743C', low: '#FFD6BF' },
    amber: { name: 'Amber', swatch: '#E8A93B', base: '#140D02', left: '#B37400', right: '#E2A32F', low: '#FFE7B3' },
    forest: { name: 'Forest', swatch: '#4FC587', base: '#04120B', left: '#1F7D4F', right: '#44B57B', low: '#C4F2D8' },
    teal: { name: 'Teal', swatch: '#3FC1C9', base: '#031112', left: '#0F7F87', right: '#37B1B9', low: '#BDEFF2' },
    ocean: { name: 'Ocean', swatch: '#64A8F0', base: '#050D18', left: '#2069BC', right: '#5599E6', low: '#CCE2FB' },
    indigo: { name: 'Indigo', swatch: '#9488F0', base: '#0A0817', left: '#5145C8', right: '#8679EA', low: '#DAD5FB' },
    plum: { name: 'Plum', swatch: '#C77DDB', base: '#110514', left: '#8E30A3', right: '#BC6DD2', low: '#F0D2F7' },
  };
  const PAGE = { day: '#f2f1f6', night: '#0c0c0e' };
  /** How long the lights take to turn to another accent, as in the app. */
  const TURN = 500;

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  /** An accent's lights. On a dark page the low one dims toward the right one, so it doesn't glare. */
  function palette(accent, night) {
    const a = accents[accent];
    const c = { base: hex(a.base), left: hex(a.left), right: hex(a.right), low: hex(a.low) };
    if (night) c.low = mix(c.low, c.right, 0.85).map((v) => v * 0.5);
    return c;
  }

  const VERTEX = 'attribute vec2 corner; void main() { gl_Position = vec4(corner, 0.0, 1.0); }';
  /* The shader of src/components/grainy-gradient.tsx, in WebGL's dialect. */
  const FRAGMENT = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform vec2 size;
    uniform float time, bloom, fade;
    uniform vec3 base, left, right, low, page;
    float glow(vec2 uv, vec2 center, vec2 spread) { vec2 d = (uv - center) / spread; return exp(-dot(d, d)); }
    vec3 screen(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - b); }
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec2 xy = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
      vec2 uv = xy / size;
      float swell = 1.0 + 0.3 * bloom;
      float a = glow(uv, vec2(-0.02 + 0.06 * sin(time * 0.29), 0.55 + 0.2 * sin(time * 0.21)), vec2(0.34, 1.0) * swell);
      float b = glow(uv, vec2(1.04 + 0.05 * sin(time * 0.23 + 2.0), 0.2 + 0.15 * sin(time * 0.17 + 1.0)), vec2(0.3, 0.85) * swell);
      float c = glow(uv, vec2(0.55 + 0.12 * sin(time * 0.19 + 4.0), 0.86), vec2(0.32, 0.3) * swell);
      vec3 color = base;
      color = screen(color, left * a);
      color = screen(color, right * b);
      color = screen(color, low * c);
      float n = hash(xy * 7.0) - 0.5;
      float light = dot(color, vec3(0.299, 0.587, 0.114));
      color += n * (0.06 + 0.22 * light);
      color = mix(color, page, fade * smoothstep(0.68, 1.0, uv.y));
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }`;

  const drawn = [];

  /**
   * The lights in `el`, drawn by the shader over the CSS ones. `fade` is how far their foot fades into the page.
   * Without WebGL the CSS ones stay, and still turn to the accent.
   */
  function lights(el, fade) {
    const canvas = el.querySelector('canvas');
    const self = { bloom: 0, page: hex(PAGE.day), show };
    let from, to, now, turned = -TURN;

    function show(accent, night) {
      const next = palette(accent, night);
      from = now ?? next;
      to = next;
      turned = now ? performance.now() : -TURN;
      el.style.setProperty('--base', accents[accent].base);
      for (const k of ['left', 'right', 'low']) el.style.setProperty(`--${k}`, next[k].map((v) => Math.round(v * 255)).join(' '));
    }

    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) return self;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return self;
    gl.useProgram(program);
    // One triangle that covers the canvas.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const at = {};
    for (const k of ['size', 'time', 'bloom', 'fade', 'base', 'left', 'right', 'low', 'page']) at[k] = gl.getUniformLocation(program, k);

    let seen = false, stale = true, lost = false;
    new IntersectionObserver(([entry]) => (seen = entry.isIntersecting)).observe(el);
    new ResizeObserver(() => {
      const density = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(el.clientWidth * density);
      canvas.height = Math.round(el.clientHeight * density);
      stale = true;
    }).observe(el);
    canvas.addEventListener('webglcontextlost', () => {
      lost = true;
      el.classList.remove('lit');
    });

    let bloom, page;
    drawn.push((time) => {
      if (lost || !seen || !to || !canvas.width) return;
      const turning = time - turned < TURN;
      // Standing still they're drawn once, and again when something about them changes.
      if (still.matches && !turning && !stale && bloom === self.bloom && page === self.page) return;
      const t = clamp((time - turned) / TURN);
      const eased = t * t * (3 - 2 * t);
      now = {};
      for (const k of ['base', 'left', 'right', 'low']) gl.uniform3fv(at[k], (now[k] = mix(from[k], to[k], eased)));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at.size, canvas.width, canvas.height);
      gl.uniform1f(at.time, still.matches ? 0 : time / 1000);
      gl.uniform1f(at.bloom, (bloom = self.bloom));
      gl.uniform1f(at.fade, fade);
      gl.uniform3fv(at.page, (page = self.page));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      stale = false;
      el.classList.add('lit');
    });
    return self;
  }

  /* The opening's lights take the device's theme. */
  const hero = lights(document.getElementById('lights'), 1);
  const theme = () => {
    hero.page = hex(dark.matches ? PAGE.night : PAGE.day);
    hero.show('burgundy', dark.matches);
  };
  theme();
  dark.addEventListener('change', theme);

  /* The phone and the chapters that pass it. */
  const phone = document.getElementById('phone');
  const rail = phone.closest('.rail');
  const chapters = [...document.querySelectorAll('.chapter')];
  const opening = chapters[0];
  const yours = document.getElementById('yours');
  const screens = [...phone.querySelectorAll('picture')].map((p) => [p.dataset.screen, p.querySelector('img')]);
  let showing = 0;

  function pass() {
    const view = innerHeight;
    const y = scrollY;

    // The opening: the phone starts turned away, under the words on a small screen, and comes to face you.
    const top = opening.getBoundingClientRect().top + y;
    const words = opening.firstElementChild;
    const under = top + words.offsetTop + words.offsetHeight + 32 - parseFloat(getComputedStyle(rail).paddingTop);
    const lead = wide.matches ? opening.offsetHeight * 0.8 : under;
    const turn = still.matches ? 0 : (1 - clamp(y / lead)) ** 2;
    // On a small screen it rides up with the page until it's where it stays.
    const down = wide.matches ? 0 : Math.max(0, under - y);
    const [rx, ry, rz] = wide.matches ? [8, -24, 3] : [12, -18, 3];
    phone.style.transform = `perspective(1500px) translate3d(0, ${down}px, 0) rotateX(${rx * turn}deg) rotateY(${ry * turn}deg) rotateZ(${rz * turn}deg)`;
    hero.bloom = clamp(y / view);

    // Each chapter's words hold at one line: clear there, fading as they come to it and as the next push them off.
    let active = 0;
    for (let i = 1; i < chapters.length; i++) {
      const words = chapters[i].firstElementChild;
      const stick = parseFloat(getComputedStyle(words).top);
      const from = words.getBoundingClientRect().top - stick;
      words.style.opacity = clamp(1 - Math.max(-from / (view * 0.1), from / (view * 0.11)));
      if (from < view * 0.07) active = i;
    }
    if (active !== showing) {
      showing = active;
      for (const [name, img] of screens) img.classList.toggle('on', name === chapters[active].dataset.screen);
    }
    // Night falls with the first screen captured at night, and lifts at Yours.
    root.classList.toggle('night', chapters[active].hasAttribute('data-night') && yours.getBoundingClientRect().top > view * 0.6);
  }

  let last = '';
  function frame(time) {
    const at = `${scrollY} ${innerWidth} ${innerHeight} ${still.matches}`;
    if (at !== last) {
      last = at;
      pass();
    }
    for (const draw of drawn) draw(time);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* Your colour: the eight accents. The card's lights and the phone's screen turn to the one picked. */
  const card = document.getElementById('colour');
  const group = card.querySelector('.swatches');
  const named = card.querySelector('.named');
  const screen = card.querySelector('.screen');
  const glow = lights(card.querySelector('.lights'), 0);
  let picked = 'burgundy';
  glow.show(picked, true);

  for (const [key, accent] of Object.entries(accents)) {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.dataset.accent = key;
    swatch.setAttribute('role', 'radio');
    swatch.setAttribute('aria-label', accent.name);
    swatch.setAttribute('aria-checked', key === picked);
    swatch.tabIndex = key === picked ? 0 : -1;
    swatch.innerHTML = `<i style="--swatch: ${accent.swatch}; color: ${accent.base}"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg></i>`;
    group.append(swatch);
  }

  /** The other seven screens, fetched once the card is near. */
  function fetchScreens() {
    for (const key of Object.keys(accents)) {
      if (screen.querySelector(`[data-accent="${key}"]`)) continue;
      const img = new Image(600, 1333);
      img.alt = '';
      img.dataset.accent = key;
      img.src = `/site/colour-${key}.webp`;
      screen.append(img);
    }
  }
  new IntersectionObserver(
    ([entry], watching) => {
      if (!entry.isIntersecting) return;
      watching.disconnect();
      fetchScreens();
    },
    { rootMargin: '800px' },
  ).observe(card);

  function pick(key) {
    if (key === picked) return;
    picked = key;
    for (const swatch of group.children) {
      const on = swatch.dataset.accent === key;
      swatch.setAttribute('aria-checked', on);
      swatch.tabIndex = on ? 0 : -1;
    }
    named.textContent = accents[key].name;
    glow.show(key, true);
    navigator.vibrate?.(8);
    fetchScreens();
    const img = screen.querySelector(`[data-accent="${key}"]`);
    // Its screen follows once it's there to show, unless another's been picked since.
    img.decode().then(
      () => {
        if (picked !== key) return;
        for (const other of screen.children) other.classList.toggle('on', other === img);
      },
      () => {},
    );
  }

  group.addEventListener('click', (e) => {
    const swatch = e.target.closest('button');
    if (swatch) pick(swatch.dataset.accent);
  });
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...group.children];
    const next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    next.focus();
    pick(next.dataset.accent);
  });
})();
