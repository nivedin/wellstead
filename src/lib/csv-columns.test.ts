import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  canParse,
  dateOrderOf,
  guessColumns,
  parseDuration,
  parseMapped,
  readWorkoutFile,
  unitOfHeader,
} from './csv-columns';

const local = (y: number, mo: number, d: number, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

describe('column guessing', () => {
  it('finds the usual column names whatever their case or punctuation', () => {
    const map = guessColumns(['Workout Date', 'Routine', 'Exercise', 'Weight (kgs)', 'Reps', 'Time', 'Comment']);
    assert.deepEqual(map, { date: 0, workout: 1, exercise: 2, weight: 3, reps: 4, seconds: 5, notes: 6 });
  });

  it('never gives one column two jobs', () => {
    const map = guessColumns(['Date', 'Exercise', 'Exercise Weight']);
    assert.equal(map.exercise, 1);
    assert.equal(map.weight, 2);
  });

  it('needs a date, an exercise and something measured', () => {
    assert.equal(canParse({ date: 0, exercise: 1, reps: 2 }), true);
    assert.equal(canParse({ date: 0, exercise: 1 }), false);
    assert.equal(canParse({ exercise: 1, reps: 2 }), false);
  });

  it('reads the unit out of a header', () => {
    assert.equal(unitOfHeader('Weight (kgs)'), 'kg');
    assert.equal(unitOfHeader('weight_lbs'), 'lb');
    assert.equal(unitOfHeader('Pounds'), 'lb');
    assert.equal(unitOfHeader('Weight'), null);
  });
});

describe('dates', () => {
  it('works out the order when a value proves it, and admits when none does', () => {
    assert.equal(dateOrderOf(['28/06/2024', '03/04/2024']), 'dmy');
    assert.equal(dateOrderOf(['06/28/2024', '03/04/2024']), 'mdy');
    assert.equal(dateOrderOf(['03/04/2024', '05/06/2024']), null);
  });

  it('has no opinion on dates that are not ambiguous', () => {
    assert.equal(dateOrderOf(['2024-06-28', '2024-03-04']), 'dmy');
  });
});

describe('durations', () => {
  it('reads seconds, clock times and spelled-out times', () => {
    assert.equal(parseDuration('90'), 90);
    assert.equal(parseDuration('1:30'), 90);
    assert.equal(parseDuration('1:02:03'), 3723);
    assert.equal(parseDuration('1h 5m'), 3900);
    assert.equal(parseDuration(''), null);
  });
});

describe('mapped import', () => {
  const rows = [
    ['2024-06-28', 'Push', 'Bench Press', '100', '5'],
    ['2024-06-28', 'Push', 'Bench Press', '105', '3'],
    ['2024-06-28', 'Push', 'Dips', '', '12'],
    ['2024-06-30', 'Pull', 'Row', '80', '8'],
    ['not a date', 'Pull', 'Row', '80', '8'],
  ];
  const map = { date: 0, workout: 1, exercise: 2, weight: 3, reps: 4 };

  it('groups rows into workouts and exercises, and counts what it could not read', () => {
    const { workouts, skippedRows } = parseMapped(rows, map, { unit: 'kg', dateOrder: 'dmy' });
    assert.equal(workouts.length, 2);
    assert.equal(skippedRows, 1);
    assert.equal(workouts[0].name, 'Push');
    assert.equal(workouts[0].started_at, local(2024, 6, 28));
    assert.deepEqual(
      workouts[0].exercises.map((e) => [e.name, e.sets.length]),
      [
        ['Bench Press', 2],
        ['Dips', 1],
      ],
    );
    assert.equal(workouts[0].exercises[0].sets[1].weight_kg, 105);
    assert.equal(workouts[0].exercises[1].sets[0].weight_kg, null);
  });

  it('converts pounds, per the chosen unit or a unit column', () => {
    const lb = parseMapped([['2024-06-28', 'Bench', '100', '5']], { date: 0, exercise: 1, weight: 2, reps: 3 }, {
      unit: 'lb',
      dateOrder: 'dmy',
    });
    assert.ok(Math.abs(lb.workouts[0].exercises[0].sets[0].weight_kg! - 45.36) < 0.01);

    const perRow = parseMapped(
      [['2024-06-28', 'Bench', '100', 'kgs', '5']],
      { date: 0, exercise: 1, weight: 2, unit: 3, reps: 4 },
      { unit: 'lb', dateOrder: 'dmy' },
    );
    assert.equal(perRow.workouts[0].exercises[0].sets[0].weight_kg, 100);
  });

  it('honours the date order, and names a workout after its day when there is no name column', () => {
    const dmy = parseMapped([['03/04/2024', 'Bench', '5']], { date: 0, exercise: 1, reps: 2 }, { unit: 'kg', dateOrder: 'dmy' });
    const mdy = parseMapped([['03/04/2024', 'Bench', '5']], { date: 0, exercise: 1, reps: 2 }, { unit: 'kg', dateOrder: 'mdy' });
    assert.equal(dmy.workouts[0].started_at, local(2024, 4, 3));
    assert.equal(mdy.workouts[0].started_at, local(2024, 3, 4));
    assert.equal(dmy.workouts[0].name, 'Workout');
  });

  it('repeats a row when a column counts its sets', () => {
    const { workouts } = parseMapped(
      [['2024-06-28', 'Bench', '3', '100', '5']],
      { date: 0, exercise: 1, sets: 2, weight: 3, reps: 4 },
      { unit: 'kg', dateOrder: 'dmy' },
    );
    assert.equal(workouts[0].exercises[0].sets.length, 3);
  });

  it('skips rows with nothing measured rather than inventing empty sets', () => {
    const { workouts, skippedRows } = parseMapped(
      [
        ['2024-06-28', 'Bench', '', ''],
        ['2024-06-28', 'Bench', '100', '5'],
      ],
      { date: 0, exercise: 1, weight: 2, reps: 3 },
      { unit: 'kg', dateOrder: 'dmy' },
    );
    assert.equal(workouts[0].exercises[0].sets.length, 1);
    assert.equal(skippedRows, 1);
  });
});

describe('reading a file', () => {
  it('recognises Hevy and Strong outright', () => {
    const hevy = 'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe\nPush,"28 Jun 2024, 18:05","28 Jun 2024, 19:05",,Bench,,,0,normal,100,5,,,\n';
    const result = readWorkoutFile(hevy, 'kg');
    assert.equal(result.type, 'parsed');
    if (result.type === 'parsed') assert.equal(result.file.source, 'Hevy');
  });

  it('offers column matching for a csv it does not know', () => {
    const result = readWorkoutFile('When,Lift,Kilos,Times\n2024-06-28,Bench,100,5\n', 'kg');
    assert.equal(result.type, 'columns');
    if (result.type === 'columns') {
      assert.deepEqual(result.header, ['When', 'Lift', 'Kilos', 'Times']);
      assert.equal(result.rows.length, 1);
    }
  });

  it('says so when a file has no rows to read', () => {
    assert.equal(readWorkoutFile('', 'kg').type, 'empty');
    assert.equal(readWorkoutFile('Date,Exercise\n', 'kg').type, 'empty');
  });
});

describe('apps it knows', () => {
  const parsed = (text: string, unit: 'kg' | 'lb' = 'kg') => {
    const result = readWorkoutFile(text, unit);
    assert.equal(result.type, 'parsed');
    return result.type === 'parsed' ? result : assert.fail();
  };

  it('reads FitNotes, taking the unit from each row', () => {
    const { file } = parsed(
      `Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time,Comment
2026-08-04,Lat Pulldown,Back,35.0,kgs,10,,,,""
2026-08-04,Lat Pulldown,Back,100,lbs,8,,,,""
2026-08-05,Plank,Abs,,,,,,0:01:30,held
`,
    );
    assert.equal(file.source, 'FitNotes');
    assert.equal(file.unitKnown, true);
    assert.equal(file.workouts.length, 2);
    const [first, second] = file.workouts[0].exercises[0].sets;
    assert.equal(first.weight_kg, 35);
    assert.ok(Math.abs(second.weight_kg! - 45.36) < 0.01);
    assert.equal(file.workouts[1].exercises[0].sets[0].seconds, 90);
    assert.equal(file.workouts[1].exercises[0].notes, 'held');
  });

  it('reads the older FitNotes layout with the unit in the header', () => {
    const { file } = parsed(
      'Date,Exercise,Category,Weight (lbs),Reps,Distance,Distance Unit,Time,Comment\n2024-06-28,Bench,Chest,100,5,,,,\n',
    );
    assert.ok(Math.abs(file.workouts[0].exercises[0].sets[0].weight_kg! - 45.36) < 0.01);
  });

  it('reads Fitbod: spaced numbers, warm-ups, and a zoned timestamp, without using its multiplier', () => {
    const { file } = parsed(
      `Date,Exercise,Reps,Weight(kg),Duration(s),Distance(m),Incline,Resistance,isWarmup,Note,multiplier
2023-10-24 18:24:59 +0000,Back Squat, 5,100.0,0.0,0.0,0.0,0.0,true,"felt heavy, stop at 8", 2.0
2023-10-24 18:24:59 +0000,Back Squat, 5,120.0,0.0,0.0,0.0,0.0,false,, 2.0
`,
    );
    assert.equal(file.source, 'Fitbod');
    assert.equal(file.workouts[0].started_at, Date.UTC(2023, 9, 24, 18, 24, 59));
    const sets = file.workouts[0].exercises[0].sets;
    assert.equal(sets[0].tag, 'warmup');
    assert.equal(sets[1].tag, 'normal');
    assert.equal(sets[1].weight_kg, 120);
    assert.equal(sets[1].reps, 5);
  });

  it('reads Lyfta, whose Duration is the workout not the set, and asks for its unit', () => {
    const text = `Title,Date,Duration,Description,Notes,Exercise,Exercise Note,Superset id,Weight,Reps,RIR/RPE,Distance,Time,Set Type,RecordLevel: gold/silver/bronze,RecordType: 1RM / max_weight / volume / reps
Pull Day,2026-04-17 16:00:05,01:19:33,,,Bench Press,,,60.000,10,,null,null,NORMAL_SET,,
`;
    const { file, parse } = parsed(text);
    assert.equal(file.source, 'Lyfta');
    assert.equal(file.unitKnown, false);
    const [workout] = file.workouts;
    assert.equal(workout.name, 'Pull Day');
    assert.equal(workout.ended_at - workout.started_at, 4773_000);
    assert.equal(workout.exercises[0].sets[0].seconds, null);
    assert.equal(workout.exercises[0].sets[0].weight_kg, 60);
    assert.ok(Math.abs(parse('lb').workouts[0].exercises[0].sets[0].weight_kg! - 27.22) < 0.01);
  });

  it('reads StrongLifts, one row per exercise, leaving out failed and unused sets', () => {
    const { file } = parsed(
      `Date (yyyy/mm/dd),Workout,Workout Name,Program Name,Body Weight (KG),Exercise,Sets×Reps,Sets×Time,Top Set (Reps×KG),e1RM (KG),Reps,Volume (KG),Workout Volume (KG),Duration (hours),Start Time (h:mm),End Time (h:mm),Notes,Set 1 (Reps),Set 1 (KG),Set 2 (Reps),Set 2 (KG),Set 3 (Reps),Set 3 (KG)
2026/08/11,1,"Workout A","Stronglifts 5×5",83.5,"Squat",5/5/-,,5×55,63.7,10,550,3330.0,0.5,10:56 PM,11:26 PM,"",5,55,5,57.5,0,55
`,
    );
    assert.equal(file.source, 'StrongLifts');
    const [workout] = file.workouts;
    assert.equal(workout.name, 'Workout A');
    assert.equal(workout.started_at, new Date(2026, 7, 11, 22, 56).getTime());
    assert.equal(workout.ended_at, new Date(2026, 7, 11, 23, 26).getTime());
    assert.deepEqual(
      workout.exercises[0].sets.map((s) => [s.weight_kg, s.reps]),
      [
        [55, 5],
        [57.5, 5],
      ],
    );
  });

  it('takes pounds from a StrongLifts header', () => {
    const { file } = parsed(
      'Date (yyyy/mm/dd),Workout Name,Exercise,Start Time (h:mm),Set 1 (Reps),Set 1 (LB)\n2026/08/11,A,Squat,10:56 PM,5,100\n',
    );
    assert.ok(Math.abs(file.workouts[0].exercises[0].sets[0].weight_kg! - 45.36) < 0.01);
  });

  it('reads GymRun without mistaking its clock time for a set length', () => {
    const { file } = parsed(
      `Date;Time;Routine;Exercise;Set;Weight;Reps;Duration;Distance;Para6;Para7;Para8;Para9;Para10;Note;Type;Book;Version1
29.04.2025;12:00:00;Chest and Triceps;Barbell Flat Bench Press;1;100;10;;;;;;;;;1;1;1
`,
    );
    assert.equal(file.source, 'GymRun');
    assert.equal(file.unitKnown, false);
    assert.equal(file.workouts[0].name, 'Chest and Triceps');
    assert.equal(file.workouts[0].started_at, local(2025, 4, 29));
    assert.equal(file.workouts[0].exercises[0].sets[0].seconds, null);
  });

  it('names the formats it can not read instead of offering to match their columns', () => {
    const jefit = '### EXERCISE LOGS ########\nUSERID,TIMESTAMP,belongSys,logs\n4242,"2023-04-01 10:00:00",1,"40.0x8"\n';
    const alpha = '\ufeff\n"Lower1 · Day 2";"2025-01-07 12:29 h";"1:06 hr"\n"1. Sumo Squats · Machine · 15 reps"\n#;KG;REPS\n1;60;15\n';
    assert.deepEqual(readWorkoutFile(jefit, 'kg'), { type: 'unsupported', app: 'JEFIT' });
    assert.deepEqual(readWorkoutFile(alpha, 'kg'), { type: 'unsupported', app: 'Alpha Progression' });
  });
});
