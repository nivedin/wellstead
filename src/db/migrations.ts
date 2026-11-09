import { exerciseLibrary, nameKey } from './exercise-library';
import type { Db } from './types';

const timestamps = `
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER`;

const setTag = `tag TEXT NOT NULL DEFAULT 'normal' CHECK (tag IN ('normal', 'warmup', 'drop', 'failure'))`;

const v1 = `
CREATE TABLE exercise (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('weight_reps', 'bodyweight_reps', 'duration')),
  equipment TEXT NOT NULL,
  muscle TEXT NOT NULL,
  rest_seconds INTEGER,
  is_custom INTEGER NOT NULL DEFAULT 0,${timestamps}
);

CREATE TABLE template_folder (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  position INTEGER NOT NULL,${timestamps}
);

CREATE TABLE template (
  id TEXT PRIMARY KEY,
  folder_id TEXT REFERENCES template_folder (id),
  name TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL,${timestamps}
);

CREATE TABLE template_exercise (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES template (id),
  exercise_id TEXT NOT NULL REFERENCES exercise (id),
  position INTEGER NOT NULL,
  superset_id TEXT,
  rest_seconds INTEGER,
  notes TEXT NOT NULL DEFAULT '',${timestamps}
);
CREATE INDEX template_exercise_template ON template_exercise (template_id);

CREATE TABLE template_set (
  id TEXT PRIMARY KEY,
  template_exercise_id TEXT NOT NULL REFERENCES template_exercise (id),
  position INTEGER NOT NULL,
  ${setTag},
  weight_kg REAL,
  reps INTEGER,
  seconds INTEGER,${timestamps}
);
CREATE INDEX template_set_exercise ON template_set (template_exercise_id);

CREATE TABLE workout (
  id TEXT PRIMARY KEY,
  template_id TEXT REFERENCES template (id),
  name TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  rest_ends_at INTEGER,
  rest_seconds INTEGER,${timestamps}
);
CREATE INDEX workout_ended ON workout (ended_at);

CREATE TABLE workout_exercise (
  id TEXT PRIMARY KEY,
  workout_id TEXT NOT NULL REFERENCES workout (id),
  exercise_id TEXT NOT NULL REFERENCES exercise (id),
  position INTEGER NOT NULL,
  superset_id TEXT,
  rest_seconds INTEGER,
  notes TEXT NOT NULL DEFAULT '',${timestamps}
);
CREATE INDEX workout_exercise_workout ON workout_exercise (workout_id);
CREATE INDEX workout_exercise_exercise ON workout_exercise (exercise_id);

CREATE TABLE workout_set (
  id TEXT PRIMARY KEY,
  workout_exercise_id TEXT NOT NULL REFERENCES workout_exercise (id),
  position INTEGER NOT NULL,
  ${setTag},
  weight_kg REAL,
  reps INTEGER,
  seconds INTEGER,
  rpe REAL,
  completed_at INTEGER,${timestamps}
);
CREATE INDEX workout_set_exercise ON workout_set (workout_exercise_id);

CREATE TABLE setting (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

/**
 * Library exercises added since it first shipped, for databases made before them. One already there
 * by that name, as an import may have made, keeps its place; one the user deleted stays deleted.
 * They're dated 0, as every phone's copy is the same: an edit on any phone is newer when they sync.
 */
export async function addLibraryExercises(db: Db): Promise<void> {
  const names = new Set(
    (await db.getAllAsync<{ name: string }>('SELECT name FROM exercise WHERE deleted_at IS NULL')).map((e) =>
      nameKey(e.name),
    ),
  );
  for (const e of exerciseLibrary) {
    if (names.has(nameKey(e.name))) continue;
    await db.runAsync(
      `INSERT OR IGNORE INTO exercise (id, name, kind, equipment, muscle, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      e.id,
      e.name,
      e.kind,
      e.equipment,
      e.muscle,
      0,
      0,
    );
  }
}

/**
 * Records each insert and update of `table` in sync_change, while an account is signed in, for the
 * next sync to send. A table added later calls this in its own migration to sync.
 */
async function recordChanges(db: Db, table: string, key = 'id', when = 'TRUE'): Promise<void> {
  for (const event of ['INSERT', 'UPDATE']) {
    await db.execAsync(`
      CREATE TRIGGER ${table}_${event.toLowerCase()}_sync AFTER ${event} ON ${table}
      WHEN EXISTS (SELECT 1 FROM account) AND ${when}
      BEGIN
        INSERT INTO sync_change (tbl, row_id) VALUES ('${table}', NEW.${key});
      END;
    `);
  }
}

const migrations: ((db: Db) => Promise<void>)[] = [
  async (db) => {
    await db.execAsync(v1);
    const now = Date.now();
    for (const e of exerciseLibrary) {
      await db.runAsync(
        `INSERT INTO exercise (id, name, kind, equipment, muscle, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        e.id,
        e.name,
        e.kind,
        e.equipment,
        e.muscle,
        now,
        now,
      );
    }
    await db.runAsync(
      `INSERT INTO setting (key, value, updated_at) VALUES ('unit', 'kg', ?), ('default_rest_seconds', '90', ?)`,
      now,
      now,
    );
  },
  // Phase 2: water, and the goals and reminder switch.
  async (db) => {
    await db.execAsync(`
      CREATE TABLE water (
        id TEXT PRIMARY KEY,
        ml REAL NOT NULL,
        logged_at INTEGER NOT NULL,${timestamps}
      );
      CREATE INDEX water_logged ON water (logged_at);
    `);
    const now = Date.now();
    await db.runAsync(
      `INSERT INTO setting (key, value, updated_at)
       VALUES ('water_goal_ml', '2500', ?), ('step_goal', '10000', ?), ('water_reminders', 'true', ?)`,
      now,
      now,
      now,
    );
  },
  async (db) => {
    await db.execAsync(`
      CREATE TABLE body_weight (
        id TEXT PRIMARY KEY,
        kg REAL NOT NULL,
        logged_at INTEGER NOT NULL,${timestamps}
      );
      CREATE INDEX body_weight_logged ON body_weight (logged_at);
    `);
  },
  async (db) => {
    await db.execAsync(`
      CREATE TABLE schedule (
        id TEXT PRIMARY KEY,
        weekday INTEGER NOT NULL,
        template_id TEXT NOT NULL,${timestamps}
      );
    `);
  },
  addLibraryExercises,
  // Sign-in and sync: the account on this phone, and the changes it hasn't sent yet.
  async (db) => {
    await db.execAsync(`
      CREATE TABLE account (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        email TEXT NOT NULL,
        name TEXT NOT NULL,
        photo TEXT,
        cursor INTEGER NOT NULL DEFAULT 0,
        synced_at INTEGER
      );
      CREATE TABLE sync_change (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tbl TEXT NOT NULL,
        row_id TEXT NOT NULL
      );
    `);
    // Untouched library exercises are the same on every phone; dated 0, an edit anywhere beats them.
    await db.runAsync('UPDATE exercise SET created_at = 0, updated_at = 0 WHERE is_custom = 0 AND updated_at = created_at');
    for (const table of [
      'exercise',
      'template_folder',
      'template',
      'template_exercise',
      'template_set',
      'workout',
      'workout_exercise',
      'workout_set',
      'water',
      'body_weight',
      'schedule',
    ]) {
      await recordChanges(db, table);
    }
    // Whether this phone finished onboarding or reads steps is its own business.
    await recordChanges(
      db,
      'setting',
      'key',
      "NEW.key NOT IN ('onboarded', 'health_connected', 'background_steps_asked')",
    );
  },
];

export async function migrate(db: Db): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  for (let version = row?.user_version ?? 0; version < migrations.length; version++) {
    await db.withTransactionAsync(async () => {
      await migrations[version](db);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
