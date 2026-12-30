import assert from 'node:assert/strict';
import { test } from 'node:test';

import { accents } from '@/constants/accents';

import { aiKinds } from '../plus-protocol';
import { advance, eases, goes, newMove, put, setOff, TAKES } from './change';
import { newCounter, placesOf, roll, say } from './counter';
import { COUNT, lay, LENGTH, MOVERS, paintOf, plain, SCENE, SIZE, waitOf, type Place, type Shown, type Turned } from './pieces';
import { ACROSS, pictures } from './plus';
import { answer, beat, comes, leaves, letGo, newRun, pull, putOn, release, restate, tick, turnBy, turnPage, turnTo, writtenAt, type Run, type Show } from './run';
import { steps } from './steps';
import { spin } from './wheel';

const shown: Shown = {
  goal: 'muscle',
  years: 'some',
  gear: 'gym',
  days: [0, 1, 3, 5],
  touched: 1,
  today: 1,
  health: false,
  shares: [0.4, 0.6, 0.5],
  tells: [true, true, false],
  feature: 'program',
  acts: false,
  paint: paintOf({ ...accents.burgundy.gradient }),
  pages: { splash: plain('#8C1D40'), today: [0, 0, 0] },
};
const turned: Turned = { weight: 140, height: 175, protein: 25, beat: 0 };
const ends = { weight: { least: 40, most: 600 }, height: { least: 130, most: 215 }, protein: { least: 8, most: 60 } };
const page = (place: Place, some: Partial<Shown> = {}): Show => ({
  place,
  spot: { x: 201, y: 400, k: 1, wide: 354, rows: [270, 458, 646] },
  shown: { ...shown, ...some },
  marks: { weight: 2, height: 5 },
  ends,
  figure:
    place === 'weight'
      ? { dial: 'weight', text: '', beside: 'kg' }
      : place === 'height'
        ? { dial: 'height', text: '', beside: 'cm' }
        : place === 'goal'
          ? { dial: null, text: '12', beside: 'sets' }
          : { dial: null, text: '', beside: '' },
  read: place === 'height' ? 'cm' : 'kg',
});
const laid = (show: Show, at = turned) => {
  const out = new Float32Array(LENGTH);
  lay(out, show.place, show.shown, at, show.marks, show.spot);
  return out;
};
/** Everything on until nothing moves, and what came of it. */
function through(run: Run, each?: (ms: number) => void, frame = 16) {
  let ms = 0;
  for (; ms < 6000; ms += frame) {
    const told = tick(run, frame);
    each?.(ms);
    if (!told.pieces && !told.words && !told.number) return ms;
  }
  return assert.fail('it never comes to rest');
}
const near = (a: ArrayLike<number>, b: ArrayLike<number>, by = 1e-3) => {
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) <= by, `${i}: ${a[i]} for ${b[i]}`);
};
const places: Place[] = ['splash', ...steps];

test('every page has a place for every piece', () => {
  for (const place of places) {
    for (const some of [{}, { goal: null, years: null, gear: null }, { goal: 'lean', years: 'long', gear: 'dumbbells' }, { goal: 'fitness', years: 'new', gear: 'none', days: [6] }, { goal: 'strength', days: [0, 1, 2, 3, 4, 5, 6] }] as Partial<Shown>[]) {
      const out = laid(page(place, some));
      out.forEach((v, i) => assert.ok(Number.isFinite(v), `${place} ${i}`));
      for (let i = 0; i < COUNT; i++) {
        const [w, h, d, corner, bevel] = [3, 4, 5, 6, 7].map((j) => out[i * SIZE + j]);
        // A rod out of sight is all but gone along itself.
        if (i < MOVERS) assert.ok(w > 0 && h > 0 && d >= 0, `${place} ${i} has a size`);
        assert.ok(bevel <= corner + 1e-4 || i >= MOVERS, `${place} ${i}'s edge fits its corner`);
      }
    }
  }
});

test('each of Plus’s pictures has all the pieces, on the page and as large as they are, whatever the week', () => {
  const [half, tall] = [ACROSS / 2 + 1, 68];
  for (const feature of aiKinds)
    for (const acts of [false, true])
      for (const days of [[2], [0, 3], [0, 2, 4], [0, 1, 3, 5], [0, 1, 2, 4, 5], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]]) {
        const out = laid(page('plus', { feature, acts, days }));
        for (let i = 0; i < MOVERS; i++) {
          const [x, y, , w, h, , corner, bevel] = Array.from({ length: 8 }, (_, j) => out[i * SIZE + j]);
          const said = `${feature}${acts ? ', done' : ''}, ${days.length} days, ${i}`;
          assert.ok(w > 0 && h > 0 && bevel <= corner + 1e-4, said);
          assert.ok(Math.abs(x - 201) + w / 2 <= half && Math.abs(y - 400) + h / 2 <= tall, `${said}: ${x} ${y}`);
        }
      }
  // As many marks as are said, and only the ones it speaks of.
  const { review, photo, workout } = pictures;
  assert.equal(review.rows.reduce((sum, { sets }) => sum + sets, review.more) <= MOVERS, true);
  assert.equal(photo.marks.length, photo.board.reduce((sum, { sets }) => sum + sets, 0));
  assert.ok(workout.said.text.toLowerCase().includes(workout.label.text.toLowerCase()));
});

test('the plus beside the logo is there only once it’s theirs, and comes last', () => {
  const beside = (place: Place) => [64, 65].map((i) => laid(page(place))[i * SIZE + 3]);
  assert.ok(beside('yours').every((w) => w > 10));
  assert.ok(beside('plus').every((w) => w < 0.1) && beside('save').every((w) => w < 0.1));
  for (let i = MOVERS; i < COUNT; i++) assert.equal(waitOf('plus', 'yours', i), 1);
  for (let i = MOVERS; i < COUNT; i++) assert.ok(waitOf('yours', 'name', i) < 0.2);
});

test('each waits its turn, and the last still arrives in time', () => {
  for (const from of places) for (const to of steps) for (let i = 0; i < MOVERS; i++) {
    const wait = waitOf(from, to, i);
    assert.ok(wait >= -1e-9 && wait <= 1 + 1e-9, `${from} ${to} ${i}: ${wait}`);
  }
});

test('the curves start at nothing, end at all of it, and never turn back', () => {
  for (const curve of [goes, eases]) {
    assert.equal(curve(-1), 0);
    assert.equal(curve(0), 0);
    assert.equal(curve(1), 1);
    assert.equal(curve(2), 1);
    let last = 0;
    for (let t = 0; t <= 1; t += 0.001) {
      const now = curve(t);
      assert.ok(now >= last - 1e-6);
      last = now;
    }
  }
});

test('pieces end exactly where they were going', () => {
  const move = newMove();
  move.goal.set(laid(page('goal')));
  put(move);
  move.goal.set(laid(page('years')));
  setOff(move, 'page', TAKES.page, (i) => waitOf('goal', 'years', i));
  assert.equal(advance(move, 500), 'going');
  assert.equal(advance(move, 5000), 'there');
  near(move.now, laid(page('years')), 0);
  assert.equal(move.on, false);
});

test('a plate that stays on the bar lights up as one', () => {
  const run = newRun(page('gear', { gear: null }), turned, false);
  answer(run, page('gear', { gear: 'gym' }), TAKES.answer);
  let moved = 0;
  through(run, () => {
    const { now } = run.move;
    // Ten to a plate: whatever the first does, the others do.
    for (let i = 0; i < MOVERS; i++) for (let j = 0; j < SIZE; j++) assert.equal(now[i * SIZE + j], now[(i - (i % 10)) * SIZE + j]);
    moved = Math.max(moved, now[2]);
  });
  assert.ok(moved > 1);
  // One that goes elsewhere comes apart on its way.
  answer(run, page('gear', { gear: 'dumbbells' }), TAKES.answer);
  tick(run, 200);
  assert.notEqual(run.move.now[0], run.move.now[SIZE]);
});

test('with less motion nothing is between two pages', () => {
  const run = newRun(page('goal'), turned, true);
  turnPage(run, page('years'));
  const [from, to] = [laid(page('goal')), laid(page('years'))];
  through(run, () => {
    const at = run.move.now[0];
    assert.ok(at === from[0] || at === to[0]);
  });
  near(run.move.now, to, 0);
});

test('a page comes from the last one without a jump, whatever is pressed on the way', () => {
  const run = newRun(page('welcome'), turned, false);
  let last = Float32Array.from(run.move.now);
  let most = 0;
  const watch = () => {
    for (let i = 0; i < COUNT * SIZE; i++) if (i % SIZE < 3) most = Math.max(most, Math.abs(run.move.now[i] - last[i]));
    last = Float32Array.from(run.move.now);
  };
  const on = (ms: number) => {
    for (let t = 0; t < ms; t += 8) {
      tick(run, 8);
      watch();
    }
  };
  turnPage(run, page('goal', { goal: null }));
  on(500);
  answer(run, page('goal', { goal: 'lean' }), TAKES.answer);
  watch();
  on(200);
  turnPage(run, page('years'));
  watch();
  on(350);
  turnPage(run, page('gear'));
  watch();
  on(120);
  answer(run, page('gear', { gear: 'none' }), TAKES.answer);
  watch();
  through(run, watch, 8);
  near(run.move.now, laid(page('gear', { gear: 'none' })));
  // A piece crosses some 400 points in half a second: at its fastest that's so far in 8 ms.
  assert.ok(most < 34, `${most} points in one frame`);
});

test('a finger takes the page there and back', () => {
  const run = newRun(page('goal'), turned, false);
  through(run);
  const start = Float32Array.from(run.move.now);
  turnPage(run, page('years'), true);
  for (const p of [0.02, 0.1, 0.22, 0.35]) {
    pull(run, p);
    tick(run, 16);
  }
  for (let i = 0; i < 100; i++) tick(run, 16);
  assert.equal(run.p, 0.35, 'it stays with the finger');
  assert.equal(run.changing, true);
  letGo(run, false);
  through(run);
  assert.equal(run.show.place, 'goal');
  assert.equal(run.counter.text, '12');
  near(run.move.now, start);
  turnPage(run, page('years'), true);
  pull(run, 0.5);
  tick(run, 16);
  letGo(run, true);
  through(run);
  assert.equal(run.show.place, 'years');
  near(run.move.now, laid(page('years')));
});

test('a page pressed while one goes back has the right one behind it', () => {
  const run = newRun(page('goal'), turned, false);
  turnPage(run, page('years'), true);
  pull(run, 0.3);
  tick(run, 16);
  letGo(run, false);
  tick(run, 16);
  turnPage(run, page('gear'));
  assert.equal(run.was.place, 'goal');
  assert.ok(run.base > 0 && run.base < 1);
  through(run);
  assert.equal(run.show.place, 'gear');
  near(run.move.now, laid(page('gear')));
});

test('words of the last page are gone before the next one’s come', () => {
  assert.equal(leaves(0), 1);
  assert.equal(comes(1), 1);
  for (let p = 0; p <= 1; p += 0.01) assert.ok(leaves(p) < 0.01 || comes(p) === 0);
});

test('a wheel runs on and stops on a mark, between its ends', () => {
  for (const speed of [0, 0.002, 0.05, -0.2, 3]) {
    let [state, ms] = [{ at: 141.3, speed, on: true }, 0];
    while (state.on && ms < 5000) {
      state = spin(state, 16, 40, 600);
      ms += 16;
    }
    assert.ok(ms < 2600, `${speed} stops after ${ms} ms`);
    assert.equal(state.at, Math.round(state.at));
    assert.ok(state.at >= 40 && state.at <= 600);
  }
});

test('what a hand turns is where the hand has it, and then on the mark', () => {
  const run = newRun(page('weight'), turned, false);
  through(run);
  assert.equal(run.counter.text, '70.0');
  turnBy(run, 'weight', 143.4);
  const told = tick(run, 16);
  assert.deepEqual([told.dial, told.byHand, told.pieces], ['weight', true, true]);
  near(run.move.now, laid(page('weight'), { ...turned, weight: 143.4 }));
  assert.equal(run.counter.text, '71.5');
  release(run, 'weight', 0.02);
  const rests: string[] = [];
  for (let i = 0; i < 200; i++) {
    const { rested } = tick(run, 16);
    if (rested) rests.push(rested);
  }
  assert.deepEqual(rests, ['weight']);
  assert.equal(run.turned.weight, Math.round(run.turned.weight));
  turnBy(run, 'weight', -50);
  assert.equal(run.turned.weight, 40);
});

test('left while it runs on, a wheel is on its mark', () => {
  const run = newRun(page('weight'), turned, false);
  release(run, 'weight', 0.05);
  tick(run, 16);
  turnPage(run, page('height'));
  assert.equal(run.turned.weight, Math.round(run.turned.weight));
  through(run);
  assert.equal(run.counter.text, '175');
});

test('it turns itself to what Health says, even as its page comes', () => {
  const run = newRun(page('health'), turned, false);
  turnPage(run, page('weight'));
  turnTo(run, 'weight', 156.8, 420, 1100);
  through(run);
  assert.equal(run.turned.weight, 156.8);
  assert.equal(run.counter.text, '78.4');
  near(run.move.now, laid(page('weight'), { ...turned, weight: 156.8 }));
  putOn(run, 'weight', 145.4);
  tick(run, 16);
  assert.equal(run.counter.text, '72.7');
});

test('what the number says is drawn, with motion and without', () => {
  for (const still of [false, true]) {
    const run = newRun(page('weight'), turned, still);
    let drawn = '';
    const on = (frames = 200) => {
      for (let i = 0; i < frames; i++) if (tick(run, 16).number) drawn = JSON.stringify(run.counter.columns.map(({ at, there }) => [at, there]));
      const now = newCounter();
      say(now, run.counter.text, true);
      const shows = now.columns.map(({ at, there }) => [there > 0 ? at : 0, there]);
      assert.deepEqual((JSON.parse(drawn) as number[][]).map(([at, there]) => [there > 0 ? at : 0, there]), shows, `${run.counter.text}, still ${still}`);
    };
    on();
    turnBy(run, 'weight', 143);
    on();
    release(run, 'weight', 0.02);
    on();
    turnPage(run, page('goal'));
    on();
    // Another digit in the same place, and nothing else.
    answer(run, { ...page('goal'), figure: { dial: null, text: '13', beside: 'sets' } }, TAKES.answer);
    on();
    restate(run, { ...page('goal'), figure: { dial: null, text: '14', beside: 'sets' } });
    on();
  }
});

test('the heart beats once and is still again', () => {
  const run = newRun(page('health'), turned, false);
  beat(run);
  let most = 0;
  through(run, () => (most = Math.max(most, run.turned.beat)));
  assert.ok(most > 0.95);
  assert.equal(run.turned.beat, 0);
  near(run.move.now, laid(page('health')));
});

test('nothing is drawn while nothing moves', () => {
  const run = newRun(page('goal'), turned, false);
  through(run);
  for (let i = 0; i < 10; i++) {
    const told = tick(run, 16);
    assert.deepEqual([told.pieces, told.words, told.number, told.settled], [false, false, false, false]);
  }
});

test('it says once that everything has settled', () => {
  const run = newRun(page('goal'), turned, false);
  turnPage(run, page('years'));
  tick(run, 400);
  answer(run, page('years', { years: 'long' }), TAKES.answer);
  let times = 0;
  for (let i = 0; i < 200; i++) if (tick(run, 16).settled) times++;
  assert.equal(times, 1);
});

test('a number has its digits in their places', () => {
  assert.deepEqual(placesOf(''), Array(9).fill(null));
  assert.deepEqual(placesOf('173'), [1, 7, 3, null, null, null, null, null, null]);
  assert.deepEqual(placesOf('70.5'), [null, 7, 0, 0, 5, null, null, null, null]);
  assert.deepEqual(placesOf('72.'), [null, 7, 2, 0, null, null, null, null, null]);
  assert.deepEqual(placesOf('5′9″'), [null, null, 5, null, null, 0, null, 9, 0]);
  assert.deepEqual(placesOf('5′11″'), [null, null, 5, null, null, 0, 1, 1, 0]);
});

test('a number is gone before the next page’s words come, where they have none', () => {
  const run = newRun(page('goal'), turned, false);
  through(run);
  const seen = ({ counter: { light, columns } }: Run) => light * Math.max(...columns.map((c) => c.there));
  turnPage(run, page('years'));
  let last = seen(run);
  through(run, () => {
    assert.ok(seen(run) <= last + 1e-9 && (run.p < 0.33 || seen(run) < 0.01), `${seen(run)} of it at ${run.p}`);
    if (run.p < 0.33) assert.deepEqual([run.counter.columns[1].room, run.counter.columns[2].room], [1, 1], 'it stands as it was');
    last = seen(run);
  });
  assert.equal(run.counter.light, 1);
  // Let go half way it's all there again.
  const back = newRun(page('goal'), turned, false);
  through(back);
  turnPage(back, page('years'), true);
  pull(back, 0.25);
  for (let i = 0; i < 20; i++) tick(back, 16);
  letGo(back, false);
  through(back);
  assert.equal(seen(back), 1);
});

test('its digits roll to the next number and stop on it', () => {
  const counter = newCounter();
  const says = () => counter.columns.map((c) => (c.there < 0.5 ? null : c.sign ? 0 : c.at));
  for (const text of ['12', '3', '173', '70.0', '69.5', '175', '5′9″', '300', '40', '']) {
    say(counter, text);
    let ms = 0;
    while (roll(counter, 16) && ms < 3000) ms += 16;
    assert.ok(ms < 1500, `${text} takes ${ms} ms`);
    assert.deepEqual(says(), placesOf(text));
  }
  say(counter, '88');
  assert.equal(roll(counter, 16, true), true);
  assert.equal(counter.columns[1].at, 8, 'with less motion it’s there at once');
});

test('a digit goes the short way round', () => {
  const counter = newCounter();
  say(counter, '9', true);
  say(counter, '1');
  roll(counter, 16);
  assert.ok(counter.columns[2].at > 9, 'from 9 on to 0 and 1');
});

test('what’s turned is written in its unit', () => {
  assert.equal(writtenAt('weight', 140.3, 'kg'), '70.0');
  assert.equal(writtenAt('weight', 144.6, 'kg', true), '72.3');
  assert.equal(writtenAt('weight', 154.4, 'lb'), '154');
  assert.equal(writtenAt('weight', 172.5, 'lb', true), '172.5');
  assert.equal(writtenAt('height', 175.4, 'cm'), '175');
  assert.equal(writtenAt('height', 71.7, 'ft'), '6′0″');
  assert.equal(writtenAt('protein', 25.2, 'g'), '125');
});

test('what’s said again moves nothing', () => {
  const run = newRun(page('goal'), turned, false);
  through(run);
  restate(run, { ...page('goal'), figure: { dial: null, text: '8', beside: 'sets' } });
  const told = tick(run, 16);
  assert.deepEqual([told.pieces, told.number], [false, true]);
});

test('the scene’s own parts follow the pieces in the list', () => assert.equal(SCENE, COUNT * SIZE));
