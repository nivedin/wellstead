/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { csvField, parseCsv } from './csv';
import { inferKind, number, parseDate, parseStrongDuration, parseWorkoutCsv, toHevyCsv } from './workout-csv';

const hevyFile = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds","rpe"
"Push","28 Jun 2024, 18:05","28 Jun 2024, 19:10","","Bench Press (Barbell)","","","0","warmup","95","10","","",""
"Push","28 Jun 2024, 18:05","28 Jun 2024, 19:10","","Bench Press (Barbell)","","","1","normal","225","5","","","8"
"Push","28 Jun 2024, 18:05","28 Jun 2024, 19:10","","Pull Up","0","Slow, controlled","0","normal","","8","","",""
"Push","28 Jun 2024, 18:05","28 Jun 2024, 19:10","","Plank","0","","0","normal","","","","60",""
`;

const strongFile = `Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE
2023-01-15 08:30:00;Legs;1h 5m;Squat (Barbell);W;60;5;0;0;;;
2023-01-15 08:30:00;Legs;1h 5m;Squat (Barbell);1;100,5;5;0;0;;;
2023-01-15 08:30:00;Legs;1h 5m;Squat (Barbell);Rest Timer;0;0;0;120;;;
2023-01-17 07:00:00;Upper;45m;Bench Press (Barbell);1;80;8;0;0;;;
`;

describe('csv', () => {
  it('handles quotes, embedded commas and line breaks, CRLF and a BOM', () => {
    assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","say ""hi""\nthere"\r\n'), [
      ['a', 'b'],
      ['x, y', 'say "hi"\nthere'],
    ]);
  });

  it('reads a quote inside a field as a character, not the start of a quoted one', () => {
    assert.deepEqual(parseCsv('a,b\nJump,24" box\nRow,next\n'), [
      ['a', 'b'],
      ['Jump', '24" box'],
      ['Row', 'next'],
    ]);
  });

  it('writes text a spreadsheet would run as a formula so that it can’t', () => {
    assert.equal(csvField('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
    assert.equal(csvField('@home'), "'@home");
    assert.equal(csvField('-5'), '-5');
    assert.equal(csvField(-5), '-5');
    assert.equal(csvField('Push'), 'Push');
  });

  it('reads numbers with a decimal comma or a thousands one', () => {
    assert.equal(number('62,5'), 62.5);
    assert.equal(number('1,234.5'), 1234.5);
    assert.equal(number('100'), 100);
    assert.equal(number(' -2.5 '), -2.5);
  });

  it('reads only digits as a number', () => {
    for (const text of ['', ' ', 'Infinity', '-Infinity', '0x10', '1e9', 'NaN', '12kg', '9'.repeat(400)]) {
      assert.equal(number(text), null, text);
    }
  });

  it('reads a duration of a day at most', () => {
    assert.equal(parseStrongDuration('50'), 50);
    assert.equal(parseStrongDuration('9'.repeat(400)), 86_400);
    assert.equal(parseStrongDuration('99999h'), 86_400);
  });
});

describe('workout csv', () => {
  it('reads the dates these apps write, in local time', () => {
    const expected = new Date(2024, 5, 28, 18, 5).getTime();
    assert.equal(parseDate('28 Jun 2024, 18:05'), expected);
    assert.equal(parseDate('2024-06-28 18:05:00'), expected);
    assert.equal(parseDate('Jun 28, 2024, 6:05 PM'), expected);
    assert.equal(parseDate('yesterday'), null);
    assert.equal(parseStrongDuration('1h 5m'), 3900);
    assert.equal(parseStrongDuration('45m'), 2700);
  });

  it('reads a Hevy export, converting pounds and keeping tags, notes and supersets', () => {
    const file = parseWorkoutCsv(hevyFile)!;
    assert.equal(file.source, 'Hevy');
    assert.equal(file.workouts.length, 1);
    const [w] = file.workouts;
    assert.equal(w.ended_at - w.started_at, 65 * 60 * 1000);
    assert.deepEqual(
      w.exercises.map((e) => e.name),
      ['Bench Press (Barbell)', 'Pull Up', 'Plank'],
    );
    const [bench, pullUp, plank] = w.exercises;
    assert.equal(bench.sets[0].tag, 'warmup');
    assert.ok(Math.abs(bench.sets[1].weight_kg! - 102.058) < 0.01);
    assert.equal(bench.sets[1].rpe, 8);
    assert.equal(pullUp.notes, 'Slow, controlled');
    assert.equal(pullUp.superset, '0');
    assert.equal(plank.superset, '0');
    assert.equal(plank.sets[0].seconds, 60);
    assert.equal(inferKind(bench.sets), 'weight_reps');
    assert.equal(inferKind(pullUp.sets), 'bodyweight_reps');
    assert.equal(inferKind(plank.sets), 'duration');
  });

  it('reads a semicolon Strong export in the chosen unit, skipping rest timer rows', () => {
    const file = parseWorkoutCsv(strongFile, 'lb')!;
    assert.equal(file.source, 'Strong');
    assert.equal(file.unitKnown, false);
    assert.equal(file.workouts.length, 2);
    const [legs] = file.workouts;
    assert.equal(legs.ended_at - legs.started_at, 3900 * 1000);
    const squat = legs.exercises[0];
    assert.equal(squat.sets.length, 2);
    assert.equal(squat.sets[0].tag, 'warmup');
    assert.ok(Math.abs(squat.sets[1].weight_kg! - 100.5 * 0.45359237) < 1e-9);
  });

  it('rejects files from other apps', () => {
    assert.equal(parseWorkoutCsv('date,steps\n2024-01-01,9000\n'), null);
  });

  it('exports in a layout it reads back', () => {
    const [w] = parseWorkoutCsv(hevyFile)!.workouts;
    const back = parseWorkoutCsv(toHevyCsv([w]))!.workouts[0];
    assert.equal(back.started_at, w.started_at);
    assert.deepEqual(
      back.exercises.map((e) => [e.name, e.sets.length, e.superset != null]),
      w.exercises.map((e) => [e.name, e.sets.length, e.superset != null]),
    );
    assert.ok(Math.abs(back.exercises[0].sets[1].weight_kg! - w.exercises[0].sets[1].weight_kg!) < 0.01);
  });

  it('reads back notes it had to make safe for a spreadsheet', () => {
    const [w] = parseWorkoutCsv(hevyFile)!.workouts;
    const back = parseWorkoutCsv(toHevyCsv([{ ...w, notes: '-5 kg from last week' }]))!.workouts[0];
    assert.equal(back.notes, '-5 kg from last week');
  });
});
