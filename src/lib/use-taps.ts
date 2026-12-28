import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import type { Db } from '@/db/types';

/**
 * Writes down what's been tapped outside the app, where none of its JavaScript runs: as it starts, each time it comes to
 * the front, and when `hear` tells of a tap. `write` may be given one twice. Returns the ids of those last written down,
 * for the phone to let go of once what it's shown has them in it; null until the first are.
 */
export function useTaps<T extends { id: string }>(
  read: () => Promise<T[]>,
  write: (db: Db, tap: T) => Promise<unknown>,
  hear?: (listener: () => void) => { remove: () => void },
): string[] | null {
  const db = useSQLiteContext();
  const [written, setWritten] = useState<string[] | null>(null);

  useEffect(() => {
    const writeDown = async () => {
      const done: string[] = [];
      try {
        for (const tap of await read()) {
          await write(db, tap);
          done.push(tap.id);
        }
      } catch (error) {
        // It waits for the next time, and those after it with it.
        console.warn('Could not write down what was tapped outside the app', error);
      }
      setWritten((last) => (last && last.join() === done.join() ? last : done));
    };
    // One at a time, so that a second pass can't start on a tap the first is still writing down.
    let queue: Promise<void> = Promise.resolve();
    const takeIn = () => {
      queue = queue.then(writeDown);
    };
    takeIn();
    const taps = hear?.(takeIn);
    const front = AppState.addEventListener('change', (state) => {
      if (state === 'active') takeIn();
    });
    return () => {
      taps?.remove();
      front.remove();
    };
  }, [db, read, write, hear]);

  return written;
}
