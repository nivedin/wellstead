import type { Equipment, ExerciseKind, Muscle } from './types';

type Entry = [name: string, equipment: Equipment, muscle: Muscle, kind?: ExerciseKind];

const entries: Entry[] = [
  // Chest
  ['Bench Press (Barbell)', 'barbell', 'chest'],
  ['Incline Bench Press (Barbell)', 'barbell', 'chest'],
  ['Decline Bench Press (Barbell)', 'barbell', 'chest'],
  ['Bench Press (Dumbbell)', 'dumbbell', 'chest'],
  ['Incline Bench Press (Dumbbell)', 'dumbbell', 'chest'],
  ['Decline Bench Press (Dumbbell)', 'dumbbell', 'chest'],
  ['Floor Press (Dumbbell)', 'dumbbell', 'chest'],
  ['Chest Fly (Dumbbell)', 'dumbbell', 'chest'],
  ['Incline Chest Fly (Dumbbell)', 'dumbbell', 'chest'],
  ['Pullover (Dumbbell)', 'dumbbell', 'chest'],
  ['Bench Press (Smith Machine)', 'machine', 'chest'],
  ['Incline Bench Press (Smith Machine)', 'machine', 'chest'],
  ['Chest Press (Machine)', 'machine', 'chest'],
  ['Incline Chest Press (Machine)', 'machine', 'chest'],
  ['Pec Deck (Machine)', 'machine', 'chest'],
  ['Cable Fly', 'cable', 'chest'],
  ['Low-to-High Cable Fly', 'cable', 'chest'],
  ['High-to-Low Cable Fly', 'cable', 'chest'],
  ['Push-Up', 'bodyweight', 'chest'],
  ['Incline Push-Up', 'bodyweight', 'chest'],
  ['Decline Push-Up', 'bodyweight', 'chest'],
  ['Chest Dip', 'bodyweight', 'chest'],
  ['Chest Dip (Weighted)', 'bodyweight', 'chest', 'weight_reps'],

  // Back
  ['Deadlift (Barbell)', 'barbell', 'back'],
  ['Rack Pull (Barbell)', 'barbell', 'back'],
  ['Bent-Over Row (Barbell)', 'barbell', 'back'],
  ['Pendlay Row (Barbell)', 'barbell', 'back'],
  ['T-Bar Row', 'barbell', 'back'],
  ['Shrug (Barbell)', 'barbell', 'back'],
  ['One-Arm Row (Dumbbell)', 'dumbbell', 'back'],
  ['Chest-Supported Row (Dumbbell)', 'dumbbell', 'back'],
  ['Shrug (Dumbbell)', 'dumbbell', 'back'],
  ['Seated Row (Machine)', 'machine', 'back'],
  ['Lat Pulldown (Machine)', 'machine', 'back'],
  ['Back Extension', 'machine', 'back'],
  ['Seated Cable Row', 'cable', 'back'],
  ['Lat Pulldown (Cable)', 'cable', 'back'],
  ['Close-Grip Lat Pulldown (Cable)', 'cable', 'back'],
  ['Straight-Arm Pulldown (Cable)', 'cable', 'back'],
  ['Pull-Up', 'bodyweight', 'back'],
  ['Chin-Up', 'bodyweight', 'back'],
  ['Neutral-Grip Pull-Up', 'bodyweight', 'back'],
  ['Pull-Up (Assisted)', 'machine', 'back', 'bodyweight_reps'],
  ['Pull-Up (Weighted)', 'bodyweight', 'back', 'weight_reps'],
  ['Chin-Up (Weighted)', 'bodyweight', 'back', 'weight_reps'],
  ['Inverted Row', 'bodyweight', 'back'],

  // Shoulders
  ['Overhead Press (Barbell)', 'barbell', 'shoulders'],
  ['Push Press (Barbell)', 'barbell', 'shoulders'],
  ['Upright Row (Barbell)', 'barbell', 'shoulders'],
  ['Landmine Press', 'barbell', 'shoulders'],
  ['Seated Overhead Press (Dumbbell)', 'dumbbell', 'shoulders'],
  ['Arnold Press (Dumbbell)', 'dumbbell', 'shoulders'],
  ['Lateral Raise (Dumbbell)', 'dumbbell', 'shoulders'],
  ['Front Raise (Dumbbell)', 'dumbbell', 'shoulders'],
  ['Rear Delt Fly (Dumbbell)', 'dumbbell', 'shoulders'],
  ['Shoulder Press (Machine)', 'machine', 'shoulders'],
  ['Lateral Raise (Machine)', 'machine', 'shoulders'],
  ['Reverse Pec Deck (Machine)', 'machine', 'shoulders'],
  ['Lateral Raise (Cable)', 'cable', 'shoulders'],
  ['Rear Delt Fly (Cable)', 'cable', 'shoulders'],
  ['Face Pull (Cable)', 'cable', 'shoulders'],
  ['Band Pull-Apart', 'band', 'shoulders'],
  ['Pike Push-Up', 'bodyweight', 'shoulders'],
  ['Handstand Push-Up', 'bodyweight', 'shoulders'],

  // Biceps
  ['Bicep Curl (Barbell)', 'barbell', 'biceps'],
  ['EZ-Bar Curl', 'barbell', 'biceps'],
  ['Preacher Curl (EZ-Bar)', 'barbell', 'biceps'],
  ['Bicep Curl (Dumbbell)', 'dumbbell', 'biceps'],
  ['Hammer Curl (Dumbbell)', 'dumbbell', 'biceps'],
  ['Incline Curl (Dumbbell)', 'dumbbell', 'biceps'],
  ['Concentration Curl (Dumbbell)', 'dumbbell', 'biceps'],
  ['Spider Curl (Dumbbell)', 'dumbbell', 'biceps'],
  ['Preacher Curl (Machine)', 'machine', 'biceps'],
  ['Bicep Curl (Cable)', 'cable', 'biceps'],
  ['Hammer Curl (Cable)', 'cable', 'biceps'],

  // Triceps
  ['Close-Grip Bench Press (Barbell)', 'barbell', 'triceps'],
  ['Skull Crusher (Barbell)', 'barbell', 'triceps'],
  ['Skull Crusher (Dumbbell)', 'dumbbell', 'triceps'],
  ['Overhead Triceps Extension (Dumbbell)', 'dumbbell', 'triceps'],
  ['Triceps Kickback (Dumbbell)', 'dumbbell', 'triceps'],
  ['Triceps Extension (Machine)', 'machine', 'triceps'],
  ['Triceps Pushdown (Cable)', 'cable', 'triceps'],
  ['Rope Pushdown (Cable)', 'cable', 'triceps'],
  ['Overhead Triceps Extension (Cable)', 'cable', 'triceps'],
  ['Triceps Dip', 'bodyweight', 'triceps'],
  ['Triceps Dip (Weighted)', 'bodyweight', 'triceps', 'weight_reps'],
  ['Bench Dip', 'bodyweight', 'triceps'],
  ['Diamond Push-Up', 'bodyweight', 'triceps'],

  // Forearms
  ['Wrist Curl (Barbell)', 'barbell', 'forearms'],
  ['Reverse Wrist Curl (Barbell)', 'barbell', 'forearms'],
  ['Reverse Curl (Barbell)', 'barbell', 'forearms'],
  ["Farmer's Carry", 'dumbbell', 'forearms', 'duration'],
  ['Dead Hang', 'bodyweight', 'forearms', 'duration'],

  // Quads
  ['Squat (Barbell)', 'barbell', 'quads'],
  ['Front Squat (Barbell)', 'barbell', 'quads'],
  ['Lunge (Barbell)', 'barbell', 'quads'],
  ['Goblet Squat (Dumbbell)', 'dumbbell', 'quads'],
  ['Bulgarian Split Squat (Dumbbell)', 'dumbbell', 'quads'],
  ['Lunge (Dumbbell)', 'dumbbell', 'quads'],
  ['Walking Lunge (Dumbbell)', 'dumbbell', 'quads'],
  ['Step-Up (Dumbbell)', 'dumbbell', 'quads'],
  ['Goblet Squat (Kettlebell)', 'kettlebell', 'quads'],
  ['Squat (Smith Machine)', 'machine', 'quads'],
  ['Hack Squat (Machine)', 'machine', 'quads'],
  ['Pendulum Squat (Machine)', 'machine', 'quads'],
  ['Leg Press (Machine)', 'machine', 'quads'],
  ['Leg Extension (Machine)', 'machine', 'quads'],
  ['Air Squat', 'bodyweight', 'quads'],
  ['Pistol Squat', 'bodyweight', 'quads'],
  ['Sissy Squat', 'bodyweight', 'quads'],
  ['Wall Sit', 'bodyweight', 'quads', 'duration'],

  // Hamstrings
  ['Romanian Deadlift (Barbell)', 'barbell', 'hamstrings'],
  ['Stiff-Leg Deadlift (Barbell)', 'barbell', 'hamstrings'],
  ['Good Morning (Barbell)', 'barbell', 'hamstrings'],
  ['Romanian Deadlift (Dumbbell)', 'dumbbell', 'hamstrings'],
  ['Single-Leg Romanian Deadlift (Dumbbell)', 'dumbbell', 'hamstrings'],
  ['Lying Leg Curl (Machine)', 'machine', 'hamstrings'],
  ['Seated Leg Curl (Machine)', 'machine', 'hamstrings'],
  ['Nordic Curl', 'bodyweight', 'hamstrings'],

  // Glutes
  ['Hip Thrust (Barbell)', 'barbell', 'glutes'],
  ['Sumo Deadlift (Barbell)', 'barbell', 'glutes'],
  ['Glute Bridge (Barbell)', 'barbell', 'glutes'],
  ['Hip Thrust (Machine)', 'machine', 'glutes'],
  ['Hip Abduction (Machine)', 'machine', 'glutes'],
  ['Cable Kickback', 'cable', 'glutes'],
  ['Cable Pull-Through', 'cable', 'glutes'],
  ['Kettlebell Swing', 'kettlebell', 'glutes'],
  ['Glute Bridge', 'bodyweight', 'glutes'],

  // Adductors
  ['Hip Adduction (Machine)', 'machine', 'adductors'],
  ['Copenhagen Plank', 'bodyweight', 'adductors', 'duration'],

  // Calves
  ['Standing Calf Raise (Machine)', 'machine', 'calves'],
  ['Seated Calf Raise (Machine)', 'machine', 'calves'],
  ['Calf Press (Machine)', 'machine', 'calves'],
  ['Calf Raise (Smith Machine)', 'machine', 'calves'],
  ['Calf Raise (Dumbbell)', 'dumbbell', 'calves'],
  ['Calf Raise', 'bodyweight', 'calves'],

  // Abs
  ['Cable Crunch', 'cable', 'abs'],
  ['Pallof Press (Cable)', 'cable', 'abs'],
  ['Woodchopper (Cable)', 'cable', 'abs'],
  ['Crunch (Machine)', 'machine', 'abs'],
  ['Crunch', 'bodyweight', 'abs'],
  ['Decline Crunch', 'bodyweight', 'abs'],
  ['Bicycle Crunch', 'bodyweight', 'abs'],
  ['Sit-Up', 'bodyweight', 'abs'],
  ['Hanging Leg Raise', 'bodyweight', 'abs'],
  ['Hanging Knee Raise', 'bodyweight', 'abs'],
  ['Lying Leg Raise', 'bodyweight', 'abs'],
  ['Ab Wheel Rollout', 'other', 'abs', 'bodyweight_reps'],
  ['Russian Twist', 'bodyweight', 'abs'],
  ['Dead Bug', 'bodyweight', 'abs'],
  ['Mountain Climber', 'bodyweight', 'abs'],
  ['Dragon Flag', 'bodyweight', 'abs'],
  ['Plank', 'bodyweight', 'abs', 'duration'],
  ['Side Plank', 'bodyweight', 'abs', 'duration'],
  ['Hollow Hold', 'bodyweight', 'abs', 'duration'],
  ['L-Sit', 'bodyweight', 'abs', 'duration'],

  // Full body
  ['Clean (Barbell)', 'barbell', 'full_body'],
  ['Power Clean (Barbell)', 'barbell', 'full_body'],
  ['Clean and Jerk (Barbell)', 'barbell', 'full_body'],
  ['Snatch (Barbell)', 'barbell', 'full_body'],
  ['Thruster (Barbell)', 'barbell', 'full_body'],
  ['Trap Bar Deadlift', 'barbell', 'full_body'],
  ['Turkish Get-Up (Kettlebell)', 'kettlebell', 'full_body'],
  ['Burpee', 'bodyweight', 'full_body'],
  ['Box Jump', 'bodyweight', 'full_body'],
  ['Sled Push', 'other', 'full_body', 'duration'],
  ['Battle Ropes', 'other', 'full_body', 'duration'],

  // Cardio
  ['Treadmill', 'machine', 'cardio', 'duration'],
  ['Stationary Bike', 'machine', 'cardio', 'duration'],
  ['Rowing Machine', 'machine', 'cardio', 'duration'],
  ['Elliptical', 'machine', 'cardio', 'duration'],
  ['Stair Climber', 'machine', 'cardio', 'duration'],
  ['Jump Rope', 'other', 'cardio', 'duration'],
];

/** Lower case and without accents, in any script: "Élévation" and "elevation" are the same word. SQLite lowers only A to Z. */
export const folded = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** "Pull Up", "pull-up" and "Pull-Up" are the same exercise. A name in another script has its letters too, never an empty key. */
export const nameKey = (name: string) => folded(name).replace(/[^\p{L}\p{M}\p{N}]/gu, '') || name.trim();

export function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const exerciseLibrary = entries.map(([name, equipment, muscle, kind]) => ({
  id: slug(name),
  name,
  equipment,
  muscle,
  kind: kind ?? (equipment === 'bodyweight' ? 'bodyweight_reps' : 'weight_reps'),
}));
