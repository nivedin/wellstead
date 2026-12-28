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

  it('reads every layout Strong has written, with the units its columns name', () => {
    const named = parseWorkoutCsv(
      `"Workout #";"Date";"Workout Name";"Duration (sec)";"Exercise Name";"Set Order";"Weight (kg)";"Reps";"RPE";"Distance (meters)";"Seconds";"Notes";"Workout Notes"
"1";"2024-02-05 07:15:00";"Morning Lift";"3300";"Overhead Press (Barbell)";"Note";"0";"0";"";"0";"0";"Strict";""
"1";"2024-02-05 07:15:00";"Morning Lift";"3300";"Overhead Press (Barbell)";"W";"20";"5";"";"0";"0";"";""
"1";"2024-02-05 07:15:00";"Morning Lift";"3300";"Overhead Press (Barbell)";"1";"42,5";"5";"7";"0";"0";"";""
`,
      'lb',
    )!;
    assert.deepEqual([named.source, named.unitKnown], ['Strong', true]);
    const [lift] = named.workouts;
    assert.equal(lift.ended_at - lift.started_at, 3300 * 1000);
    assert.equal(lift.exercises[0].notes, 'Strict');
    assert.deepEqual(
      lift.exercises[0].sets.map((s) => [s.tag, s.weight_kg, s.reps]),
      [
        ['warmup', 20, 5],
        ['normal', 42.5, 5],
      ],
    );

    const newest = parseWorkoutCsv(
      `Date,Timezone,Workout,Workout Duration (s),Group,Exercise,Set,Weight (lb),Reps,RPE,Distance (ft),Duration (s),Rest Timer (s),Workout Notes,Exercise Notes
2026-01-05 18:30:00,Europe/London (+00:00) [device],Upper,3600,,Bench Press (Barbell),W,45,10,,,,90,Good session,
2026-01-05 18:30:00,Europe/London (+00:00) [device],Upper,3600,,Bench Press (Barbell),F,185,3,,,,180,Good session,Paused
2026-01-05 18:30:00,Europe/London (+00:00) [device],Upper,3600,A,Pull Up,1,,8,,,,60,Good session,
2026-01-05 18:30:00,Europe/London (+00:00) [device],Upper,3600,A,Plank,1,,,,,45,60,Good session,
`,
      'kg',
    )!;
    assert.deepEqual([newest.source, newest.unitKnown], ['Strong', true]);
    const [upper] = newest.workouts;
    assert.deepEqual([upper.name, upper.notes, upper.ended_at - upper.started_at], ['Upper', 'Good session', 3600 * 1000]);
    const [bench, pullUp, plank] = upper.exercises;
    assert.deepEqual(
      bench.sets.map((s) => s.tag),
      ['warmup', 'failure'],
    );
    assert.equal(bench.sets[1].weight_kg, 185 * 0.45359237);
    assert.equal(bench.notes, 'Paused');
    assert.deepEqual([pullUp.superset, plank.superset, plank.sets[0].seconds], ['A', 'A', 45]);

    const android = parseWorkoutCsv(
      `Date;Workout Name;Exercise Name;Set Order;Weight;Weight Unit;Reps;RPE;Distance;Distance Unit;Seconds;Notes;Workout Notes;Workout Duration
"2024-03-04 06:45:00";"Upper";"Bench Press (Barbell)";1;135;lbs;8;8;0;;0;"";"Light day";"58m"
`,
    )!;
    assert.equal(android.unitKnown, true);
    assert.equal(android.workouts[0].ended_at - android.workouts[0].started_at, 58 * 60 * 1000);
    assert.equal(android.workouts[0].exercises[0].sets[0].weight_kg, 135 * 0.45359237);
  });

  it('asks for the unit of a Strong file only when a weight in it doesn’t say', () => {
    const layout = 'Date;Workout Name;Exercise Name;Set Order;Weight;Weight Unit;Reps;Distance;Distance Unit;Seconds;Notes;Workout Notes\n';
    const row = (weight: string, unit: string) => `"2023-11-20 19:00:00";"Legs";"Squat (Barbell)";1;${weight};${unit};5;0;;0;"";""\n`;
    assert.equal(parseWorkoutCsv(layout + row('100', ''))!.unitKnown, false);
    assert.equal(parseWorkoutCsv(layout + row('100', 'kg') + row('0', ''))!.unitKnown, true);
  });

  it('reads a 12-hour clock with seconds', () => {
    const at = (h: number, min: number, s: number) => new Date(2025, 0, 30, h, min, s).getTime();
    assert.equal(parseDate('2025-01-30 06:05:07 pm'), at(18, 5, 7));
    assert.equal(parseDate('2025-01-30 12:34:56 am'), at(0, 34, 56));
    assert.equal(parseDate('2025-01-30 12:34:56\u202fpm'), at(12, 34, 56));
    assert.equal(parseDate('2025-01-30 18:05:07'), at(18, 5, 7));
  });

  it('counts whole reps only', () => {
    const [w] = parseWorkoutCsv(hevyFile.replace('"225","5"', '"225","5.5"'))!.workouts;
    assert.equal(w.exercises[0].sets[1].reps, 5);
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
