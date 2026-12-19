import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';

type Value = string | number | null | undefined;
export type Sort<K extends string> = { key: K; desc: boolean };

/** Missing values last whichever way; text by the reader's alphabet, numbers by size. */
export function compare(a: Value, b: Value): number {
  if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

/** `rows` ordered by one column at a time; ties keep the order they came in. */
export function sortRows<T, K extends string>(
  rows: readonly T[],
  keys: Record<K, (row: T) => Value>,
  sort: Sort<K>,
): T[] {
  const get = keys[sort.key];
  return rows
    .map((row, i) => ({ row, i, v: get(row) }))
    .sort((a, b) => {
      if (a.v == null || b.v == null) return compare(a.v, b.v) || a.i - b.i;
      return (sort.desc ? -compare(a.v, b.v) : compare(a.v, b.v)) || a.i - b.i;
    })
    .map((r) => r.row);
}

/**
 * Sorting by clicking a column's title: the first click on a column sorts numbers largest first and text A to Z,
 * the next click turns it around.
 */
export function useSort<T, K extends string>(
  rows: readonly T[] | null | undefined,
  keys: Record<K, (row: T) => Value>,
  initial: Sort<NoInfer<K>>,
) {
  const [sort, setSort] = useState(initial);
  const sorted = useMemo(() => (rows ? sortRows(rows, keys, sort) : []), [rows, keys, sort]);
  const by = (key: K) => () =>
    setSort((s) => {
      if (s.key === key) return { key, desc: !s.desc };
      const first = rows?.map(keys[key]).find((v) => v != null);
      return { key, desc: typeof first === 'number' };
    });
  return { sorted, sort, by };
}

/** A column title that sorts the table by its column. */
export function SortTh<K extends string>({
  column,
  sort,
  by,
  num,
  style,
  children,
}: {
  column: K;
  sort: Sort<K>;
  by: (key: K) => () => void;
  num?: boolean;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const active = sort.key === column;
  return (
    <th
      scope="col"
      className={[num && 'num', active && 'sorted'].filter(Boolean).join(' ') || undefined}
      style={style}
      aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button type="button" className="sort" onClick={by(column)}>
        {children}
        <svg
          aria-hidden="true"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round">
          <path d={active && !sort.desc ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
        </svg>
      </button>
    </th>
  );
}
