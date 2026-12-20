import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  MathUtils,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';

import { day, grouped } from './format';

export type Star = {
  id: string;
  name: string;
  joined: number;
  provider: 'apple' | 'google' | null;
  plus: boolean;
  /** Rows written in the last 30 days: the star's size. */
  rows: number;
  /** Synced in the last day: it pulses. */
  recent: boolean;
};

const COLORS = { apple: '#E0607E', google: '#4C95EA', none: '#C9B6BC' };
/** The camera's distance from the centre, and its tilt above the disc, in the units the spiral is laid out in. */
const DISTANCE = 700;
const TILT = 0.55;

/** Every account on a spiral by when it joined, oldest at the centre. */
export function Constellation({ stars, now, joinedToday, onOpen }: {
  stars: Star[];
  now: number;
  joinedToday: number;
  onOpen: (id: string) => void;
}) {
  const host = useRef<HTMLElement>(null);
  const sky = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const labels = useRef<(HTMLSpanElement | null)[]>([]);
  const open = useRef(onOpen);
  const [hover, setHover] = useState<number | null>(null);
  const named = useMemo(
    () =>
      stars
        .map((_, i) => i)
        .filter((i) => stars[i].rows > 0)
        .sort((a, b) => stars[b].rows - stars[a].rows)
        .slice(0, 3),
    [stars],
  );

  useEffect(() => {
    open.current = onOpen;
  });

  useEffect(() => {
    if (!host.current || !sky.current) return;
    return drawSky(host.current, sky.current, stars, {
      labels: labels.current,
      named,
      tip: tip.current,
      hover: setHover,
      open: (i) => open.current(stars[i].id),
    });
  }, [stars, named]);

  const hovered = hover === null ? undefined : stars[hover];
  return (
    <section ref={host} className="hero" aria-label="Accounts">
      <div ref={sky} className="sky" role="img" aria-label="Accounts on a spiral by when they joined, sized by rows written in 30 days" />
      <div className="hero-count">
        <span>Accounts</span>
        <b>{grouped(stars.length)}</b>
        {joinedToday > 0 && <small>+{grouped(joinedToday)} today</small>}
      </div>
      <div className="legend" aria-hidden="true">
        <span><i className="swatch" style={{ background: COLORS.apple }} />Apple</span>
        <span><i className="swatch" style={{ background: COLORS.google }} />Google</span>
        <span><i className="swatch ring" />Plus</span>
        <span><i className="sizes"><i /><i /><i /></i>Rows written</span>
      </div>
      {named.map((i, slot) => (
        <span
          key={stars[i].id}
          ref={(label) => {
            labels.current[slot] = label;
          }}
          className="star-label"
        >
          {stars[i].name}
        </span>
      ))}
      <div ref={tip} className="tip" hidden={!hovered}>
        {hovered && (
          <>
            <b>{grouped(hovered.rows)} rows</b>
            <span>
              {hovered.name} · joined {day(hovered.joined, now)}
            </span>
          </>
        )}
      </div>
    </section>
  );
}

type Overlay = {
  labels: (HTMLElement | null)[];
  named: number[];
  tip: HTMLElement | null;
  hover: (i: number | null) => void;
  open: (i: number) => void;
};

/** Draws the stars into `mount` and keeps them turning; returns what stops it all and frees the GPU. */
function drawSky(host: HTMLElement, mount: HTMLElement, stars: Star[], overlay: Overlay): () => void {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power' });
  } catch {
    return () => {}; // No WebGL: the count and the table below still say it all.
  }
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(ratio);
  renderer.setClearColor(0x000000, 0);
  mount.appendChild(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 1, 4000);
  camera.position.set(0, DISTANCE * Math.sin(TILT), DISTANCE * Math.cos(TILT));
  camera.lookAt(0, 0, 0);
  const galaxy = new Group();
  scene.add(galaxy);

  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spread = () => (random() + random() + random() - 1.5) / 1.5;

  const n = stars.length;
  const most = Math.max(1, ...stars.map((star) => star.rows));
  const placed = stars.map((star, i) => {
    const f = n > 1 ? i / (n - 1) : 0;
    const turn = 0.6 + f * 8.4;
    const radius = 24 + f * 176;
    return {
      star,
      size: 2.5 + 8 * Math.sqrt(star.rows / most),
      at: new Vector3(Math.cos(turn) * radius, -Math.sin(i * 2.3) * 5, -Math.sin(turn) * radius),
      color: rgb(COLORS[star.provider ?? 'none']),
    };
  });

  const field = { at: [] as number[], color: [] as number[], size: [] as number[] };
  for (let j = 0; j < 260; j++) {
    const turn = random() * Math.PI * 2;
    const radius = 30 + random() * 430;
    field.at.push(Math.cos(turn) * radius, (random() - 0.5) * 300, Math.sin(turn) * radius);
    field.color.push(1, 1, 1, 0.06 + random() * 0.22);
    field.size.push(1);
  }
  const dust = { at: [] as number[], color: [] as number[], size: [] as number[] };
  for (const p of placed) {
    const count = 6 + Math.round(74 * Math.sqrt(p.star.rows / most));
    const reach = 5 + p.size * 1.8;
    for (let j = 0; j < count; j++) {
      dust.at.push(p.at.x + spread() * reach, p.at.y + spread() * 3, p.at.z + spread() * reach);
      dust.color.push(...p.color, 0.2 + random() * 0.45);
      dust.size.push(1.3);
    }
  }

  const material = (vertexShader: string, fragmentShader: string, uniforms: Record<string, { value: number }>) =>
    new ShaderMaterial({
      uniforms: { uPixelRatio: { value: ratio }, ...uniforms },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      premultipliedAlpha: true,
    });
  const points = (geometry: BufferGeometry, shader: ShaderMaterial, order: number) => {
    const object = new Points(geometry, shader);
    object.renderOrder = order;
    object.frustumCulled = false;
    galaxy.add(object);
  };
  const dots = (set: typeof field, perspective: number, order: number) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(set.at, 3));
    geometry.setAttribute('aColor', new Float32BufferAttribute(set.color, 4));
    geometry.setAttribute('aSize', new Float32BufferAttribute(set.size, 1));
    points(geometry, material(DOT_VERTEX, DOT_FRAGMENT, { uPerspective: { value: perspective } }), order);
  };
  dots(field, 0, 0);
  dots(dust, 1, 1);
  if (n > 1) {
    const path = new Line(
      new BufferGeometry().setFromPoints(placed.map((p) => p.at)),
      new LineBasicMaterial({ color: 0xffc9d3, transparent: true, opacity: 0.12, depthTest: false, depthWrite: false }),
    );
    path.renderOrder = 2;
    galaxy.add(path);
  }
  const starGeometry = new BufferGeometry();
  starGeometry.setAttribute('position', new Float32BufferAttribute(placed.flatMap((p) => [p.at.x, p.at.y, p.at.z]), 3));
  starGeometry.setAttribute('aColor', new Float32BufferAttribute(placed.flatMap((p) => p.color), 3));
  starGeometry.setAttribute('aSize', new Float32BufferAttribute(placed.map((p) => p.size), 1));
  starGeometry.setAttribute('aPlus', new Float32BufferAttribute(placed.map((p) => (p.star.plus ? 1 : 0)), 1));
  const pulses = new Float32BufferAttribute(placed.map(() => -1e4), 1);
  starGeometry.setAttribute('aPulse', pulses);
  const starShader = material(STAR_VERTEX, STAR_FRAGMENT, { uTime: { value: 0 } });
  points(starGeometry, starShader, 3);

  let width = 0;
  let height = 0;
  const resize = () => {
    widths.length = 0;
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    // Beside the count, the centre sits a little right of and below the middle; on a phone the spiral takes the width below it.
    const narrow = width < 640;
    const scale = Math.min(width * (narrow ? 0.44 : 0.3), height * 0.66) / 200;
    camera.fov = MathUtils.radToDeg(2 * Math.atan(height / scale / 2 / DISTANCE));
    camera.aspect = width / height;
    camera.setViewOffset(width, height, narrow ? 0 : -0.04 * width, -0.03 * height, width, height);
    host.style.setProperty('--glow', `${Math.round(210 * scale)}px`);
    host.style.setProperty('--glow-x', narrow ? '50%' : '54%');
  };

  const world = new Vector3();
  const view = new Vector3();
  const onScreen = (i: number) => {
    world.copy(placed[i].at).applyMatrix4(galaxy.matrixWorld);
    view.copy(world).applyMatrix4(camera.matrixWorldInverse);
    world.project(camera);
    return { x: ((world.x + 1) / 2) * width, y: ((1 - world.y) / 2) * height, r: placed[i].size * (DISTANCE / -view.z) };
  };

  let hovered: number | null = null;
  const widths: number[] = [];
  const place = () => {
    // Each label sits right of its star; one that would cover a bigger star's label moves a line clear of it.
    const taken: { x: number; y: number; width: number }[] = [];
    overlay.named.forEach((i, slot) => {
      const label = overlay.labels[slot];
      if (!label) return;
      const p = onScreen(i);
      const x = p.x + p.r + 10;
      const width = (widths[slot] ??= label.offsetWidth);
      let y = p.y;
      for (const other of taken) {
        if (Math.abs(y - other.y) < 16 && x < other.x + other.width && other.x < x + width) y = other.y + (y < other.y ? -16 : 16);
      }
      taken.push({ x, y, width });
      label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translateY(-50%)`;
    });
    if (hovered !== null && overlay.tip) {
      const p = onScreen(hovered);
      const right = p.x < width - 240;
      overlay.tip.style.transform = `translate(${Math.round(p.x + (right ? 16 : -16))}px, ${Math.round(p.y - 22)}px)${right ? '' : ' translateX(-100%)'}`;
    }
  };

  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const recent = placed.flatMap((p, i) => (p.star.recent ? [i] : []));
  let yaw = 0.9;
  let last = 0;
  let nextPulse = 0;
  let frame = 0;
  let shown = true;
  const render = () => {
    galaxy.rotation.y = yaw;
    renderer.render(scene, camera);
    place();
  };
  const tick = (at: number) => {
    const seconds = at / 1000;
    if (last && hovered === null) yaw += Math.min(0.1, seconds - last) * 0.045;
    last = seconds;
    starShader.uniforms.uTime.value = seconds;
    if (recent.length && seconds > nextPulse) {
      pulses.setX(recent[Math.floor(Math.random() * recent.length)], seconds);
      pulses.needsUpdate = true;
      nextPulse = seconds + 1.2 + Math.random() * 1.8;
    }
    render();
    frame = requestAnimationFrame(tick);
  };
  const start = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (still.matches || !shown) {
      for (let i = 0; i < n; i++) pulses.setX(i, -1e4);
      pulses.needsUpdate = true;
      render();
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  const pick = (event: MouseEvent): number | null => {
    const box = host.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    let best: number | null = null;
    let nearest = Infinity;
    for (let i = 0; i < n; i++) {
      const p = onScreen(i);
      const distance = Math.hypot(p.x - x, p.y - y);
      if (distance < Math.max(16, p.r + 8) && distance < nearest) {
        best = i;
        nearest = distance;
      }
    }
    return best;
  };
  const point = (i: number | null) => {
    if (i === hovered) return;
    hovered = i;
    host.style.cursor = i === null ? '' : 'pointer';
    overlay.hover(i);
    if (!frame) render();
  };
  const move = (event: PointerEvent) => point(pick(event));
  const leave = () => point(null);
  const click = (event: MouseEvent) => {
    const i = pick(event);
    if (i !== null) overlay.open(i);
  };
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerleave', leave);
  host.addEventListener('click', click);
  const resized = new ResizeObserver(() => {
    resize();
    if (!frame) render();
  });
  resized.observe(host);
  const visible = new IntersectionObserver(([entry]) => {
    shown = entry.isIntersecting;
    start();
  });
  visible.observe(host);
  still.addEventListener('change', start);
  resize();
  start();

  return () => {
    cancelAnimationFrame(frame);
    resized.disconnect();
    visible.disconnect();
    still.removeEventListener('change', start);
    host.removeEventListener('pointermove', move);
    host.removeEventListener('pointerleave', leave);
    host.removeEventListener('click', click);
    host.style.cursor = '';
    galaxy.traverse((object) => {
      if (object instanceof Points || object instanceof Line) {
        object.geometry.dispose();
        for (const used of [object.material].flat()) used.dispose();
      }
    });
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}

/** Colours go to the shaders as written, in sRGB, so they match the page's. */
function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

const DOT_VERTEX = /* glsl */ `
uniform float uPixelRatio;
uniform float uPerspective;
attribute vec4 aColor;
attribute float aSize;
varying vec4 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float k = mix(1.0, ${DISTANCE.toFixed(1)} / -mv.z, uPerspective);
  gl_PointSize = max(1.0, aSize * k * uPixelRatio);
  vColor = aColor;
  gl_Position = projectionMatrix * mv;
}`;

const DOT_FRAGMENT = /* glsl */ `
varying vec4 vColor;
void main() {
  gl_FragColor = vec4(vColor.rgb * vColor.a, vColor.a);
}`;

/** A star: its glow, its disc, a white heart, Plus's ring, and a sync's ring spreading out and fading. */
const STAR_VERTEX = /* glsl */ `
uniform float uPixelRatio;
uniform float uTime;
attribute vec3 aColor;
attribute float aSize;
attribute float aPlus;
attribute float aPulse;
varying vec3 vColor;
varying float vRadius;
varying float vHalf;
varying float vPlus;
varying float vAge;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vRadius = aSize * (${DISTANCE.toFixed(1)} / -mv.z) * uPixelRatio;
  vHalf = max(3.4 * vRadius, vRadius + 34.0 * uPixelRatio) + 2.0;
  vAge = (uTime - aPulse) / 1.6;
  vColor = aColor;
  vPlus = aPlus;
  gl_PointSize = 2.0 * vHalf;
  gl_Position = projectionMatrix * mv;
}`;

const STAR_FRAGMENT = /* glsl */ `
uniform float uPixelRatio;
varying vec3 vColor;
varying float vRadius;
varying float vHalf;
varying float vPlus;
varying float vAge;
vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }
float disc(float d, float radius) { return 1.0 - smoothstep(radius - 0.75, radius + 0.75, d); }
float ring(float d, float radius) {
  float edge = 0.75 * uPixelRatio;
  return 1.0 - smoothstep(edge - 0.75, edge + 0.75, abs(d - radius));
}
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0 * vHalf;
  float glow = 0.5 * clamp(1.0 - d / (3.4 * vRadius), 0.0, 1.0);
  vec4 c = vec4(vColor * glow, glow);
  float body = disc(d, vRadius);
  c = over(vec4(vColor * body, body), c);
  float heart = 0.8 * disc(d, max(0.8 * uPixelRatio, 0.35 * vRadius));
  c = over(vec4(vec3(heart), heart), c);
  if (vPlus > 0.5) {
    float plus = 0.9 * ring(d, vRadius + 4.0 * uPixelRatio);
    c = over(vec4(vec3(plus), plus), c);
  }
  if (vAge >= 0.0 && vAge < 1.0) {
    float pulse = (1.0 - vAge) * 0.8 * ring(d, vRadius + (4.0 + vAge * 28.0) * uPixelRatio);
    c = over(vec4(vColor * pulse, pulse), c);
  }
  if (c.a < 0.002) discard;
  gl_FragColor = c;
}`;
