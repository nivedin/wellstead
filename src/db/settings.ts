import type { Db, Unit } from './types';

export type Settings = {
  unit: Unit;
  default_rest_seconds: number;
};

export async function getSettings(db: Db): Promise<Settings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM setting');
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    unit: map.unit === 'lb' ? 'lb' : 'kg',
    default_rest_seconds: Number(map.default_rest_seconds ?? 90),
  };
}

export async function updateSetting<K extends keyof Settings>(db: Db, key: K, value: Settings[K]): Promise<void> {
  await db.runAsync(
    `INSERT INTO setting (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    key,
    String(value),
    Date.now(),
  );
}
