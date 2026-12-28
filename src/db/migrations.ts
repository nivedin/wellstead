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

/**
 * Sync keeps the newer of two copies of a row by `updated_at`, so a change must never carry an
 * older one than the row had: that happens after a row arrives from a phone whose clock runs
 * fast, or when this one's is set back. Such a change is dated just after what it replaces.
 */
async function keepNewer(db: Db, table: string, key = 'id'): Promise<void> {
  await db.execAsync(`
    CREATE TRIGGER ${table}_newer AFTER UPDATE ON ${table}
    WHEN NEW.updated_at <= OLD.updated_at
    BEGIN
      UPDATE ${table} SET updated_at = OLD.updated_at + 1 WHERE ${key} = NEW.${key};
    END;
  `);
}

export const migrations: ((db: Db) => Promise<void>)[] = [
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
  async (db) => {
    await db.execAsync(`
      ALTER TABLE account ADD COLUMN epoch INTEGER;
      CREATE INDEX workout_started ON workout (started_at);
    `);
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
      await keepNewer(db, table);
    }
    await keepNewer(db, 'setting', 'key');
  },
  async (db) => {
    const now = Date.now();
    // Help from a machine is weight taken off, stored negative. It used to be kept as typed.
    const assisted = `SELECT id FROM exercise WHERE kind = 'bodyweight_reps' AND equipment = 'machine'`;
    await db.runAsync(
      `UPDATE workout_set SET weight_kg = -weight_kg, updated_at = ?
       WHERE weight_kg > 0
         AND workout_exercise_id IN (SELECT id FROM workout_exercise WHERE exercise_id IN (${assisted}))`,
      now,
    );
    await db.runAsync(
      `UPDATE template_set SET weight_kg = -weight_kg, updated_at = ?
       WHERE weight_kg > 0
         AND template_exercise_id IN (SELECT id FROM template_exercise WHERE exercise_id IN (${assisted}))`,
      now,
    );
    // A finished workout holds only done sets. One added to it later and filled in was left unchecked;
    // one left empty was never a set.
    const unchecked = `completed_at IS NULL AND deleted_at IS NULL AND workout_exercise_id IN (
      SELECT we.id FROM workout_exercise we JOIN workout w ON w.id = we.workout_id WHERE w.ended_at IS NOT NULL)`;
    await db.runAsync(
      `UPDATE workout_set SET updated_at = ?, completed_at = (
         SELECT w.ended_at FROM workout_exercise we JOIN workout w ON w.id = we.workout_id
         WHERE we.id = workout_set.workout_exercise_id)
       WHERE (reps IS NOT NULL OR seconds IS NOT NULL) AND ${unchecked}`,
      now,
    );
    await db.runAsync(`UPDATE workout_set SET deleted_at = ?, updated_at = ? WHERE ${unchecked}`, now, now);
  },
  async (db) => {
    // The unit one exercise is shown and typed in, for a machine marked in the other one. Null follows the app's.
    await db.execAsync('ALTER TABLE exercise ADD COLUMN unit TEXT');
  },
  // Saving to Health Connect is each phone's own business too: its switch stays out of sync, and
  // health_change holds the finished workouts and weights it has yet to write while it's on.
  async (db) => {
    const saving = `EXISTS (SELECT 1 FROM setting WHERE key = 'health_write' AND value = 'true')`;
    await db.execAsync(`
      DROP TRIGGER setting_insert_sync;
      DROP TRIGGER setting_update_sync;

      CREATE TABLE health_change (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tbl TEXT NOT NULL,
        row_id TEXT NOT NULL
      );
      CREATE TRIGGER workout_insert_health AFTER INSERT ON workout
      WHEN NEW.ended_at IS NOT NULL AND ${saving}
      BEGIN
        INSERT INTO health_change (tbl, row_id) VALUES ('workout', NEW.id);
      END;
      CREATE TRIGGER workout_update_health AFTER UPDATE OF name, started_at, ended_at, deleted_at ON workout
      WHEN NEW.ended_at IS NOT NULL AND ${saving}
      BEGIN
        INSERT INTO health_change (tbl, row_id) VALUES ('workout', NEW.id);
      END;
      CREATE TRIGGER body_weight_insert_health AFTER INSERT ON body_weight
      WHEN ${saving}
      BEGIN
        INSERT INTO health_change (tbl, row_id) VALUES ('body_weight', NEW.id);
      END;
      CREATE TRIGGER body_weight_update_health AFTER UPDATE OF kg, logged_at, deleted_at ON body_weight
      WHEN ${saving}
      BEGIN
        INSERT INTO health_change (tbl, row_id) VALUES ('body_weight', NEW.id);
      END;
    `);
    const local = ['onboarded', 'health_connected', 'background_steps_asked', 'health_write', 'health_write_since'];
    await recordChanges(db, 'setting', 'key', `NEW.key NOT IN (${local.map((key) => `'${key}'`).join(', ')})`);
  },
  // The ways into the signed-in account, Apple's and Google's, as a JSON list: Settings shows them.
  async (db) => {
    await db.execAsync(`ALTER TABLE account ADD COLUMN identities TEXT NOT NULL DEFAULT '[]'`);
  },
  // Heart rate a watch measured through a workout. It's health data, so it never syncs: no
  // recordChanges, no syncedTables entry. Like health_change it's local bookkeeping outside the row
  // rules: keyed by its workout, written once, never edited, gone with its workout.
  //
  // No trigger on a hard delete, on purpose: signing in with the account's data deletes every workout
  // and brings the same ids back. sync.ts deletes it where workouts are deleted outright.
  async (db) => {
    await db.execAsync(`
      CREATE TABLE workout_heart (
        workout_id TEXT PRIMARY KEY NOT NULL,
        samples TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TRIGGER workout_soft_delete_heart AFTER UPDATE OF deleted_at ON workout
      WHEN NEW.deleted_at IS NOT NULL
      BEGIN
        DELETE FROM workout_heart WHERE workout_id = NEW.id;
      END;
      CREATE TRIGGER workout_heart_insert_health AFTER INSERT ON workout_heart
      WHEN EXISTS (SELECT 1 FROM setting WHERE key = 'health_write' AND value = 'true')
      BEGIN
        INSERT INTO health_change (tbl, row_id) VALUES ('workout', NEW.workout_id);
      END;

      DROP TRIGGER setting_insert_sync;
      DROP TRIGGER setting_update_sync;
    `);
    // Whether Health Connect let this phone write heart rate at its last save: its own business too.
    const local = [
      'onboarded',
      'health_connected',
      'background_steps_asked',
      'health_write',
      'health_write_since',
      'health_heart',
    ];
    await recordChanges(db, 'setting', 'key', `NEW.key NOT IN (${local.map((key) => `'${key}'`).join(', ')})`);
  },
  // Weekly Review: each week's facts and Claude's answer, kept so the review stays the same all week.
  // The phone's own bookkeeping, like `health_change`: it doesn't sync.
  async (db) => {
    await db.execAsync(`
      CREATE TABLE weekly_review (
        week_start INTEGER PRIMARY KEY,
        data TEXT NOT NULL,
        done_at INTEGER
      );
    `);
  },
  // Voice logging is turned on per phone, where its microphone was allowed: it doesn't sync.
  async (db) => {
    await db.execAsync(`
      DROP TRIGGER setting_insert_sync;
      DROP TRIGGER setting_update_sync;
    `);
    const local = [
      'onboarded',
      'health_connected',
      'background_steps_asked',
      'health_write',
      'health_write_since',
      'health_heart',
      'voice_logging',
    ];
    await recordChanges(db, 'setting', 'key', `NEW.key NOT IN (${local.map((key) => `'${key}'`).join(', ')})`);
  },
  // Weekly Review's table again, for a phone whose test build came from another branch: two branches each added a
  // migration at the same place, so it ran that branch's there and skipped this table.
  async (db) => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS weekly_review (
        week_start INTEGER PRIMARY KEY,
        data TEXT NOT NULL,
        done_at INTEGER
      );
    `);
  },
  // The workout chosen for today stays on the phone it was chosen on: it doesn't sync.
  async (db) => {
    await db.execAsync(`
      DROP TRIGGER IF EXISTS setting_insert_sync;
      DROP TRIGGER IF EXISTS setting_update_sync;
    `);
    const local = [
      'onboarded',
      'health_connected',
      'background_steps_asked',
      'health_write',
      'health_write_since',
      'health_heart',
      'voice_logging',
      'today_choice',
    ];
    await recordChanges(db, 'setting', 'key', `NEW.key NOT IN (${local.map((key) => `'${key}'`).join(', ')})`);
  },
  // Protein, logged as water is. `remainder` is 1 for what was left of a day's goal, which a Yes to its question logs.
  // It can run twice: another branch adds a migration at the same place.
  async (db) => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS protein (
        id TEXT PRIMARY KEY,
        grams REAL NOT NULL,
        remainder INTEGER NOT NULL DEFAULT 0,
        logged_at INTEGER NOT NULL,${timestamps}
      );
      CREATE INDEX IF NOT EXISTS protein_logged ON protein (logged_at);
      DROP TRIGGER IF EXISTS protein_insert_sync;
      DROP TRIGGER IF EXISTS protein_update_sync;
      DROP TRIGGER IF EXISTS protein_newer;
    `);
    await recordChanges(db, 'protein');
    await keepNewer(db, 'protein');
  },
  // AI Review of a workout, kept so it can be read again. This phone's own, like `workout_heart`, and it goes the same
  // ways, as it may speak of heart rate: with its workout here, and in sync.ts where workouts are deleted outright.
  async (db) => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS workout_review (
        workout_id TEXT PRIMARY KEY NOT NULL,
        data TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TRIGGER IF NOT EXISTS workout_soft_delete_review AFTER UPDATE OF deleted_at ON workout
      WHEN NEW.deleted_at IS NOT NULL
      BEGIN
        DELETE FROM workout_review WHERE workout_id = NEW.id;
      END;
    `);
  },
  // Workouts an Apple Watch saved to Apple Health itself, which this phone never writes there: each
  // app can only replace or delete what it saved, so a second copy would stay beside the first. This
  // phone's own bookkeeping, like health_change: it never syncs. A phone that ran a test build of the
  // watch app has it already.
  async (db) => {
    await db.execAsync('CREATE TABLE IF NOT EXISTS health_by_watch (workout_id TEXT PRIMARY KEY NOT NULL)');
  },
  // The settings written as the database was made go while they're still what's assumed without them: dated the day the
  // app was installed, a new phone's beat the choices an account had made before it. One chosen back and not yet sent
  // stays. And the account is read once more from the start: a version of the app from before a table passes its rows
  // by, as 1.2.0 did protein's.
  async (db) => {
    await db.execAsync(`
      DELETE FROM setting WHERE (key, value) IN (VALUES
        ('unit', 'kg'), ('default_rest_seconds', '90'), ('water_goal_ml', '2500'), ('step_goal', '10000'),
        ('water_reminders', 'true'))
        AND key NOT IN (SELECT row_id FROM sync_change WHERE tbl = 'setting');
      UPDATE account SET cursor = 0;
    `);
    // The half of a rep, which an imported file could bring, goes: a watch can't read a workout with it.
    for (const table of ['workout_set', 'template_set']) {
      await db.runAsync(
        `UPDATE ${table} SET reps = CAST(reps AS INTEGER), seconds = CAST(seconds AS INTEGER),
           updated_at = MAX(updated_at + 1, ?)
         WHERE typeof(reps) = 'real' OR typeof(seconds) = 'real'`,
        Date.now(),
      );
    }
  },
  // The people a trainer trains. What each has done is in a database of their own, made by these same migrations; here
  // is since when they're training, if they are now, and till when they rest, so the list of them needn't open those.
  // They're on this phone only, and so is being a trainer.
  async (db) => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS client (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        training_since INTEGER,
        rest_ends_at INTEGER,${timestamps}
      );
      DROP TRIGGER IF EXISTS setting_insert_sync;
      DROP TRIGGER IF EXISTS setting_update_sync;
    `);
    const local = [
      'onboarded',
      'health_connected',
      'background_steps_asked',
      'health_write',
      'health_write_since',
      'health_heart',
      'voice_logging',
      'today_choice',
      'trainer',
    ];
    await recordChanges(db, 'setting', 'key', `NEW.key NOT IN (${local.map((key) => `'${key}'`).join(', ')})`);
  },
  // The list of a trainer's clients says what each is doing, or did last.
  async (db) => {
    const has = (await db.getAllAsync<{ name: string }>('PRAGMA table_info(client)')).map((column) => column.name);
    for (const column of ['workout TEXT', 'sets_done INTEGER', 'sets_total INTEGER', 'last_at INTEGER']) {
      if (!has.includes(column.split(' ')[0])) await db.execAsync(`ALTER TABLE client ADD COLUMN ${column}`);
    }
  },
];

export async function migrate(db: Db): Promise<void> {
  // NORMAL is as safe as FULL against a crashed app in WAL mode, without a disk sync on every write.
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  for (let version = row?.user_version ?? 0; version < migrations.length; version++) {
    await db.withTransactionAsync(async () => {
      await migrations[version](db);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
