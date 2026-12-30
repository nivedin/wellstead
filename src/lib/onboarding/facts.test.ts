import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Settings } from '@/db/settings';

import { proteinSum } from '../protein';
import {
  answersOf,
  bodyOf,
  choicesFor,
  giveDay,
  inTall,
  inUnit,
  knownOf,
  markOf,
  newFacts,
  opened,
  passes,
  saysOf,
  shownWeek,
  tapDay,
  told,
  turnDay,
  turnedTo,
  turnTell,
  typedTo,
  valueOf,
  type Facts,
} from './facts';
import { pageOf, spotOf } from './layout';
import { paintOf } from './pieces';
import { figureOf, showOf, turnedOf } from './show';
import { steps } from './steps';

const settings = { name: '', unit: 'kg', water_goal_ml: 2500, step_goal: 10000, evening_reminder: '21:00', protein_reminder: '', accent: 'burgundy' } as Settings;
const TUESDAY = 1;
const start = newFacts(settings, TUESDAY);
const told_ = (some: Partial<Facts>): Facts => ({ ...start, ...some });

describe('what the pages know', () => {
  it('starts with nothing answered', () => {
    const { kg, cm, grams, days, tells, name } = answersOf(start);
    assert.deepEqual([kg, cm, grams, days, tells, name], [null, null, null, null, null, '']);
    assert.equal(newFacts({ ...settings, unit: 'lb' }, 0).tall, 'ft');
  });

  it('has the usual days till they choose their own, the first to come touched', () => {
    const usual = opened('days', told_({ years: 'some' }), 'muscle');
    assert.deepEqual([usual.days, usual.touched], [[0, 1, 3, 5], 1]);
    assert.equal(opened('days', told_({ years: 'new', today: 6 }), 'muscle').touched, 0);
    const chosen = { ...usual, ...turnDay(usual, 6) };
    assert.deepEqual([chosen.days, chosen.touched, chosen.chosen], [[0, 1, 3, 5, 6], 6, true]);
    assert.deepEqual(opened('days', { ...chosen, years: 'new' }, 'muscle').days, [0, 1, 3, 5, 6]);
    assert.deepEqual(answersOf(chosen).days, [0, 1, 3, 5, 6]);
  });

  it('never has no day to train on', () => {
    const one = told_({ days: [3], chosen: true });
    assert.deepEqual({ ...one, ...turnDay(one, 3) }.days, [3]);
    assert.equal(turnDay(one, 3).touched, 3);
  });

  it('looks at another day they train on when it’s tapped, and turns the one they’re on', () => {
    let facts = opened('days', told_({ years: 'some' }), 'muscle');
    const tap = (day: number) => (facts = { ...facts, ...tapDay(facts, day) });
    // Thursday, which they train on: only looked at, so nothing's chosen yet.
    assert.deepEqual([tap(3).days, facts.touched, facts.chosen], [[0, 1, 3, 5], 3, false]);
    assert.deepEqual([tap(3).days, facts.touched, facts.chosen], [[0, 1, 5], 3, true]);
    assert.deepEqual([tap(3).days, tap(6).days, facts.touched], [[0, 1, 3, 5], [0, 1, 3, 5, 6], 6]);
  });

  it('gives a day the workout they choose, and leaves the rest of the week as it was', () => {
    let facts = opened('days', told_({ years: 'long' }), 'muscle');
    const short = () => shownWeek(facts).map((kind) => kind?.split(' ')[0] ?? '–').join(' ');
    const give = (...to: Parameters<typeof giveDay> extends [Facts, ...infer Rest] ? Rest : never) => (facts = { ...facts, ...giveDay(facts, ...to) });
    // In turn from today, a Tuesday.
    assert.equal(short(), 'Pull Push Pull – Leg Push –');
    // The one it has already isn't a choice.
    assert.deepEqual([give(0, 'Pull Day').week, facts.chosen, facts.touched], [null, false, 0]);
    give(0, 'Push Day');
    assert.equal(short(), 'Push Push Pull – Leg Push –');
    assert.deepEqual([facts.chosen, facts.touched], [true, 0]);
    // A day of rest given one is trained on; one given rest isn't, and has what it had when it's back.
    give(6, 'Leg Day');
    give(1, null);
    assert.equal(short(), 'Push – Pull – Leg Push Leg');
    assert.deepEqual(facts.days, [0, 2, 4, 5, 6]);
    facts = { ...facts, ...tapDay(facts, 1) };
    assert.equal(short(), 'Push Push Pull – Leg Push Leg');
    // One that had none gets what suits it.
    facts = { ...facts, ...tapDay(facts, 3) };
    assert.equal(short(), 'Push Push Pull Push Leg Push Leg');
    // It's kept, there and back and whatever else they say.
    facts = opened('days', { ...facts, years: 'new' }, 'muscle');
    assert.equal(short(), 'Push Push Pull Push Leg Push Leg');
    assert.deepEqual(answersOf(facts).week, facts.week);
    facts = { ...facts, gear: 'none' };
    assert.equal(short(), 'Upper Upper Upper Upper Lower Upper Lower');
    facts = { ...facts, gear: 'dumbbells' };
    assert.equal(short(), 'Push Push Pull Push Leg Push Leg');
  });

  it('has the split change with the days till they’ve chosen a workout, by rest too', () => {
    const facts = opened('days', told_({ years: 'some' }), 'muscle');
    const after = { ...facts, ...giveDay(facts, 1, null) };
    assert.deepEqual([after.week, after.days, new Set(shownWeek(after))], [null, [0, 3, 5], new Set(['Full Body', null])]);
  });

  it('lets a day be anything they’ve the equipment for, and rest unless it’s the only one', () => {
    const facts = told_({ days: [3], chosen: true });
    assert.deepEqual([choicesFor(facts, 3).length, choicesFor(facts, 4).length, choicesFor(facts, 4)[0]], [6, 7, null]);
    assert.deepEqual(choicesFor({ ...facts, gear: 'none' }, 3), ['Full Body', 'Upper Body', 'Lower Body']);
    assert.deepEqual({ ...facts, ...giveDay(facts, 3, null) }.days, [3]);
  });

  it('works protein out from the weight, and again only when what it’s from changes', () => {
    const facts = opened('protein', told_({ goal: 'muscle', kg: 78.5, weighed: true, cm: 181, measured: true }), 'fitness');
    assert.equal(facts.grams, 140);
    const mine = { ...facts, grams: 160 };
    assert.equal(opened('protein', mine, 'fitness').grams, 160);
    for (const kg of [60, 90]) assert.equal(opened('daily', { ...mine, kg }, 'fitness').grams, proteinSum('muscle', kg, 181).grams);
    // Without one there's nothing to work it out from.
    assert.equal(opened('daily', start, 'muscle').grams, 0);
    assert.equal(answersOf({ ...start, grams: 120 }).grams, null);
    // What they train for is what it was before, if they don't say.
    assert.equal(opened('protein', told_({ kg: 80, weighed: true }), 'fitness').grams, 110);
  });
});

describe('what’s turned, typed and heard from Health', () => {
  it('turns by hand to whole marks, and then it isn’t Health’s any more', () => {
    const facts = told_({ kg: 78.3, weighed: true, known: true });
    assert.deepEqual(turnedTo('weight', 157, facts), { kg: 78.5, weighed: true, known: false });
    assert.deepEqual(turnedTo('height', 181, facts), { cm: 181, measured: true });
    assert.deepEqual(turnedTo('protein', 28, facts), { grams: 140 });
  });

  it('takes a weight as it’s typed, within what one can be', () => {
    assert.deepEqual(typedTo('weight', '78.3', start), { typed: '78.3', kg: 78.3, weighed: true, known: false });
    assert.equal(typedTo('weight', '7', start).kg, 20);
    assert.equal(typedTo('weight', '999', start).kg, 300);
    assert.deepEqual(typedTo('weight', '', start), { typed: '' });
    assert.deepEqual(typedTo('weight', '0', start), { typed: '0' });
    assert.equal(typedTo('protein', '137', start).grams, 137);
    assert.equal(typedTo('protein', '9', start).grams, 40);
    const pounds = typedTo('weight', '173.1', told_({ unit: 'lb' })).kg!;
    assert.ok(Math.abs(pounds - 78.52) < 0.01);
  });

  it('keeps a weight as it was in another unit, and starts on a whole mark there', () => {
    const own = { ...told_({ kg: 78.5, weighed: true }), ...inUnit('lb', told_({ kg: 78.5, weighed: true })) };
    assert.deepEqual([own.kg, own.tall], [78.5, 'ft']);
    const unsaid = { ...start, ...inUnit('lb', start) };
    assert.equal(markOf.weight(unsaid.kg, 'lb') % 1, 0);
    assert.deepEqual([inUnit('kg', unsaid).kg, inUnit('kg', unsaid).cm], [70, 175]);
    // A height they've given stays in the unit it was given in.
    assert.equal(inUnit('lb', told_({ cm: 181, measured: true })).tall, 'cm');
    assert.equal(inTall('ft', told_({ cm: 181, measured: true })).cm, 181);
  });

  it('opens a page on what Health has, once', () => {
    const told = told_({ said: { kg: 78.3, cm: 181 } });
    const weighed = opened('weight', told, 'muscle');
    assert.deepEqual([weighed.kg, weighed.weighed, weighed.known, weighed.said.kg, weighed.said.cm], [78.3, true, true, null, 181]);
    const measured = opened('height', weighed, 'muscle');
    assert.deepEqual([measured.cm, measured.measured, measured.said.cm], [181, true, null]);
    const mine = { ...measured, ...turnedTo('weight', 160, measured) };
    assert.equal(opened('weight', mine, 'muscle').kg, 80);
    assert.deepEqual(bodyOf({ kg: 11, cm: 240 }), { kg: null, cm: null });
    assert.deepEqual(bodyOf({ kg: 78.3, cm: null }), { kg: 78.3, cm: null });
  });

  it('asks for a name only where nobody gave one', () => {
    const phone = { healthy: true, signsIn: true, sells: true };
    assert.deepEqual(knownOf(start, phone), { healthy: true, weighed: false, saved: false, sells: true, bought: false, named: false });
    assert.equal(knownOf(newFacts({ ...settings, name: 'Sam' }, 0), phone).named, false);
    assert.equal(knownOf(newFacts({ ...settings, name: 'Sam' }, 0, true), phone).named, true);
    assert.equal(knownOf(start, { ...phone, signsIn: false }).saved, true);
  });

  it('offers Plus to who can keep it and hasn’t got it', () => {
    const sells = (some: Partial<Facts>, phone = {}) => knownOf(told_(some), { healthy: true, signsIn: true, sells: true, ...phone }).sells;
    assert.equal(sells({}), true);
    assert.equal(sells({}, { sells: false }), false);
    // It's kept with an account.
    assert.equal(sells({}, { signsIn: false }), false);
    assert.equal(sells({ signed: true }, { signsIn: false }), true);
    assert.equal(sells({ plus: 'has' }), false);
    assert.equal(knownOf(told_({ plus: 'has' }), { healthy: true, signsIn: true, sells: true }).bought, false);
    assert.deepEqual([sells({ plus: 'bought' }), knownOf(told_({ plus: 'bought' }), { healthy: true, signsIn: true, sells: true }).bought], [false, true]);
  });

  it('opens Plus on the first of its pictures, which nothing has happened in unless nothing may move', () => {
    const left = told_({ feature: 'paste', acts: true });
    assert.deepEqual([opened('plus', left, 'muscle').feature, opened('plus', left, 'muscle').acts], ['program', false]);
    assert.equal(opened('plus', left, 'muscle', true).acts, true);
  });
});

describe('the messages', () => {
  const all = told_({ kg: 80, weighed: true, grams: 145 });
  it('ask about protein only where there is any', () => {
    assert.equal(told(all).length, 3);
    assert.equal(told(start).length, 2);
  });
  it('are left as they were till the phone allows them', () => {
    assert.equal(answersOf(all).tells, null);
    assert.deepEqual(answersOf({ ...all, allowed: true }).tells, { rest: true, tomorrow: '21:00', protein: '21:30' });
    assert.deepEqual(answersOf({ ...all, allowed: true, tells: [true, false, true], times: [all.times[0], { hour: 20, minute: 5 }] }).tells, { rest: true, tomorrow: '', protein: '20:05' });
  });
  it('are off once the phone has said no, till one’s wanted again', () => {
    const refused = { ...all, allowed: false };
    assert.deepEqual(told(refused), [false, false, false]);
    assert.deepEqual(answersOf(refused).tells, { rest: true, tomorrow: '', protein: '' });
    assert.deepEqual(answersOf({ ...refused, tells: [false, true, true] }).tells, { rest: false, tomorrow: '', protein: '' });
    const again = { ...refused, ...turnTell(refused, 1, true) };
    assert.deepEqual(told(again), [false, true, false]);
    assert.equal(saysOf('tells', refused)?.title, 'Continue');
    assert.equal(saysOf('tells', again)?.title, 'Turn On');
    assert.deepEqual(told({ ...all, ...turnTell(all, 1, false) }), [true, false, true]);
  });
  it('are off with none wanted, whatever the phone allows', () => {
    assert.deepEqual(answersOf({ ...all, tells: [false, false, false] }).tells, { rest: false, tomorrow: '', protein: '' });
    // The one that isn't there doesn't count.
    assert.deepEqual(answersOf({ ...start, tells: [false, false, true] }).tells, { rest: false, tomorrow: '', protein: '' });
  });
});

describe('the main button', () => {
  const title = (at: Parameters<typeof saysOf>[0], some: Partial<Facts> = {}) => {
    const says = saysOf(at, told_(some));
    return says && [says.title, says.quiet ?? false, says.other];
  };
  it('skips what isn’t answered, quietly', () => {
    assert.deepEqual(title('goal'), ['Skip', true, undefined]);
    assert.deepEqual(title('goal', { goal: 'lean' }), ['Continue', false, undefined]);
    assert.deepEqual(title('weight'), ['Skip', true, undefined]);
    assert.deepEqual(title('name', { name: '  ' }), ['Skip', true, undefined]);
    assert.deepEqual(title('name', { name: 'Sam' }), ['Continue', false, undefined]);
    assert.deepEqual(title('days'), ['Continue', false, undefined]);
  });
  it('goes on with a file that was chosen', () => {
    assert.equal(saysOf('years', start)?.title, 'Skip');
    assert.deepEqual(saysOf('years', start, true), { title: 'Continue' });
    assert.equal(saysOf('gear', start, true)?.title, 'Skip');
  });
  it('asks the phone once', () => {
    assert.deepEqual(title('health'), ['Connect', false, 'Not Now']);
    assert.deepEqual(title('health', { health: true }), ['Continue', false, undefined]);
    assert.deepEqual(title('tells'), ['Turn On', false, 'Not Now']);
    assert.deepEqual(title('tells', { allowed: false }), ['Continue', false, undefined]);
    assert.deepEqual(title('tells', { tells: [false, false, true] }), ['Continue', false, undefined]);
  });
  it('gives way to the ones to sign in and to buy with', () => {
    assert.equal(title('save'), null);
    assert.equal(title('signin'), null);
    assert.equal(title('plus'), null);
  });
  it('is done with the keys first', () => {
    assert.deepEqual(title('weight', { typed: '80' }), ['Done', false, undefined]);
    assert.equal(passes('weight', told_({ typed: '80' })), false);
  });
  it('is all a finger may do in its place', () => {
    assert.deepEqual(steps.filter((step) => passes(step, start)), ['goal', 'years', 'gear', 'days', 'weight', 'height', 'protein', 'daily', 'color', 'plus', 'yours']);
  });
});

describe('a page as it’s drawn', () => {
  const page = pageOf(402, 874, { top: 62, bottom: 34 });
  const look = { paint: paintOf({ left: '#B0244F', right: '#D9506F' }), pages: { splash: [0, 0, 0], today: [0, 0, 0] } };
  const show = (at: Parameters<typeof showOf>[0], facts: Facts) =>
    showOf(at, facts, spotOf(at, page, { insets: { top: 62, bottom: 34 }, bar: 83, weighed: facts.weighed }), look);

  it('has a number for what was answered', () => {
    const says = (at: Parameters<typeof figureOf>[0], some: Partial<Facts> = {}) => figureOf(at, told_(some));
    assert.deepEqual(says('goal'), { dial: null, text: '', beside: '' });
    assert.deepEqual(says('goal', { goal: 'muscle' }), { dial: null, text: '12', beside: 'sets per muscle\na week' });
    assert.deepEqual(says('years', { years: 'new' }), { dial: null, text: '2', beside: 'sets of each\nexercise' });
    assert.equal(says('gear', { gear: 'gym' }).beside, 'exercises');
    assert.deepEqual(says('days', { days: [2] }), { dial: null, text: '1', beside: 'day\na week' });
    assert.deepEqual(says('weight'), { dial: 'weight', text: '', beside: 'kg' });
    assert.deepEqual(says('weight', { typed: '' }), { dial: null, text: '0', beside: 'kg' });
    assert.deepEqual(says('height', { tall: 'ft' }), { dial: 'height', text: '', beside: '' });
    assert.equal(says('color').text, '');
  });

  it('has as many rows as there are things to say', () => {
    for (const weighed of [false, true])
      for (const at of ['daily', 'tells'] as const) {
        const { spot, shown } = show(at, told_({ weighed, grams: 150 }));
        assert.equal(spot.rows.length, weighed ? 3 : 2);
        assert.equal((at === 'daily' ? shown.shares : shown.tells).length, spot.rows.length);
      }
    assert.deepEqual(show('daily', told_({ weighed: true, grams: 150, water: 2000, steps: 5000 })).shown.shares, [0.5, 0.5, 0.25]);
  });

  it('has a height’s line on a whole mark, in centimeters or feet', () => {
    const tall = told_({ cm: 51 * 2.54, measured: true, tall: 'ft' });
    assert.equal(turnedOf(tall).height, 51);
    assert.equal(turnedOf({ ...tall, ...inTall('cm', tall) }).height, 130);
    // What it is stays as it was.
    assert.equal(turnedOf({ ...tall, ...inTall('ft', { ...tall, ...inTall('cm', tall) }) }).height, 51);
  });

  it('puts the dials on what they stand for, and takes it back', () => {
    const { weight, height, protein } = turnedOf(told_({ kg: 78.5, cm: 181, grams: 140 }));
    assert.deepEqual([weight, height, protein], [157, 181, 28]);
    // Pounds are to a tenth of one, as everywhere in the app.
    for (const unit of ['kg', 'lb'] as const) assert.ok(Math.abs(valueOf.weight(markOf.weight(78.3, unit), unit) - 78.3) < 0.025);
    for (const tall of ['cm', 'ft'] as const) assert.ok(Math.abs(valueOf.height(markOf.height(181, tall), tall) - 181) < 1e-9);
    const { ends, marks, read } = show('weight', told_({ unit: 'lb' }));
    assert.deepEqual([ends.weight, marks.weight, read], [{ least: 44, most: 660, long: 5 }, 5, 'lb']);
  });
});
