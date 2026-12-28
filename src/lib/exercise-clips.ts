import { nameKey } from '@/db/exercise-library';

import { clips, type Clip } from './motion/clips';

/** Which clip shows each library exercise. Exercises not here show the turnable body. */
const clipFor: Record<string, string> = {
  // Barbell
  'Bench Press (Barbell)': 'bench_press',
  'Close-Grip Bench Press (Barbell)': 'close_grip_bench',
  'Incline Bench Press (Barbell)': 'incline_bench_press',
  'Squat (Barbell)': 'squat',
  'Front Squat (Barbell)': 'front_squat',
  'Deadlift (Barbell)': 'deadlift',
  'Sumo Deadlift (Barbell)': 'sumo_deadlift',
  'Romanian Deadlift (Barbell)': 'romanian_deadlift',
  'Stiff-Leg Deadlift (Barbell)': 'stiff_leg_deadlift',
  'Good Morning (Barbell)': 'good_morning',
  'Hip Thrust (Barbell)': 'hip_thrust',
  'Overhead Press (Barbell)': 'overhead_press',
  'Push Press (Barbell)': 'push_press',
  'Upright Row (Barbell)': 'upright_row',
  'Shrug (Barbell)': 'shrug_bb',
  'Bent-Over Row (Barbell)': 'bent_over_row',
  'Pendlay Row (Barbell)': 'pendlay_row',
  'Bicep Curl (Barbell)': 'bicep_curl_bb',
  'EZ-Bar Curl': 'ez_bar_curl',
  'Reverse Curl (Barbell)': 'reverse_curl',
  'Skull Crusher (Barbell)': 'skull_crusher_bb',
  // Dumbbell
  'Bench Press (Dumbbell)': 'bench_press_db',
  'Incline Bench Press (Dumbbell)': 'incline_bench_press_db',
  'Chest Fly (Dumbbell)': 'chest_fly_db',
  'Romanian Deadlift (Dumbbell)': 'romanian_deadlift_db',
  'Lunge (Dumbbell)': 'lunge_db',
  'Bulgarian Split Squat (Dumbbell)': 'bulgarian_split_squat',
  'Calf Raise (Dumbbell)': 'calf_raise_db',
  'Seated Overhead Press (Dumbbell)': 'seated_overhead_press_db',
  'Arnold Press (Dumbbell)': 'arnold_press',
  'Lateral Raise (Dumbbell)': 'lateral_raise',
  'Front Raise (Dumbbell)': 'front_raise',
  'Rear Delt Fly (Dumbbell)': 'rear_delt_fly',
  'Shrug (Dumbbell)': 'shrug_db',
  'Bicep Curl (Dumbbell)': 'bicep_curl',
  'Hammer Curl (Dumbbell)': 'hammer_curl',
  'Incline Curl (Dumbbell)': 'incline_curl',
  'Triceps Kickback (Dumbbell)': 'triceps_kickback',
  // Bodyweight. A weighted version moves the same way.
  'Push-Up': 'push_up',
  'Plank': 'plank',
  'Crunch': 'crunch',
  'Glute Bridge': 'glute_bridge',
  'Air Squat': 'air_squat',
  'Calf Raise': 'calf_raise',
  'Standing Calf Raise (Machine)': 'calf_raise',
  'Pull-Up': 'pull_up',
  'Pull-Up (Weighted)': 'pull_up',
  'Chin-Up': 'chin_up',
  'Chin-Up (Weighted)': 'chin_up',
  'Hanging Leg Raise': 'hanging_leg_raise',
  'Triceps Dip': 'triceps_dip',
  'Triceps Dip (Weighted)': 'triceps_dip',
  'Chest Dip': 'chest_dip',
  'Chest Dip (Weighted)': 'chest_dip',
  // Cable. A machine version moves the same way.
  'Triceps Pushdown (Cable)': 'triceps_pushdown',
  'Rope Pushdown (Cable)': 'rope_pushdown',
  'Bicep Curl (Cable)': 'cable_curl',
  'Straight-Arm Pulldown (Cable)': 'straight_arm_pulldown',
  'Lat Pulldown (Cable)': 'lat_pulldown',
  'Lat Pulldown (Machine)': 'lat_pulldown',
  'Seated Cable Row': 'seated_cable_row',
  'Seated Row (Machine)': 'seated_cable_row',
  'Face Pull (Cable)': 'face_pull',
  'Cable Fly': 'cable_fly',
  // Machine
  'Leg Extension (Machine)': 'leg_extension',
  'Lying Leg Curl (Machine)': 'lying_leg_curl',
  'Leg Press (Machine)': 'leg_press',
  'Squat (Smith Machine)': 'smith_squat',
  // Kettlebell and band
  'Kettlebell Swing': 'kettlebell_swing',
  'Band Pull-Apart': 'band_pull_apart',
};

const byKey = new Map(Object.entries(clipFor).map(([name, id]) => [nameKey(name), id]));

/** The clip for an exercise, by its name as the library has it. */
export function exerciseClip(name: string): Clip | null {
  const id = byKey.get(nameKey(name));
  return (id && clips.find((c) => c.id === id)) || null;
}

export const clipNames = Object.keys(clipFor);
