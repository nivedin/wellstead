import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import type { ReactElement } from 'react';

import { useConfirm } from '@/components/confirm';
import { Menu, type MenuProps } from '@/components/menu';
import { saveWorkoutAsTemplate } from '@/db/templates';
import type { Db } from '@/db/types';
import { copyWorkout, deleteWorkout } from '@/db/workouts';
import { startedPage } from '@/lib/use-begin';

type About = {
  db: Db;
  workoutId: string;
  /** False while another workout is in progress: only one runs at a time. */
  canCopy: boolean;
  confirm: ReturnType<typeof useConfirm>[0];
};

/** What can be done with a finished workout. */
export const workoutActions = ({ db, workoutId, canCopy, confirm }: About): MenuProps['actions'] => [
  {
    title: 'Share Workout',
    icon: { ios: 'square.and.arrow.up', android: 'share' },
    onPress: () => router.push({ pathname: '/workout-share', params: { id: workoutId } }),
  },
  {
    title: 'Save as Template',
    icon: { ios: 'doc.badge.plus', android: 'note_add' },
    onPress: async () => {
      const templateId = await saveWorkoutAsTemplate(db, workoutId);
      if (templateId) router.push({ pathname: '/template/[id]', params: { id: templateId } });
    },
  },
  canCopy && {
    title: 'Copy Workout',
    icon: { ios: 'doc.on.doc', android: 'content_copy' },
    onPress: async () => {
      if (await copyWorkout(db, workoutId)) router.push(await startedPage(db));
    },
  },
  {
    title: 'Edit Workout',
    icon: { ios: 'pencil', android: 'edit' },
    onPress: () => router.push({ pathname: '/workout', params: { id: workoutId } }),
  },
  {
    title: 'Delete Workout',
    icon: { ios: 'trash', android: 'delete' },
    destructive: true,
    onPress: async () => {
      // Its own page leaves once it finds the workout gone.
      if (await confirm({ title: 'Delete workout?', action: 'Delete Workout' })) deleteWorkout(db, workoutId);
    },
  },
];

type Props = Pick<About, 'workoutId' | 'canCopy'> & {
  /** The ⋯ that opens the menu. */
  children: ReactElement;
};

/** The same as a menu, on the workout's own screen. */
export function WorkoutMenu({ workoutId, canCopy, children }: Props) {
  const db = useSQLiteContext();
  const [confirm, confirmSheet] = useConfirm();
  return (
    <>
      <Menu label="Options" actions={workoutActions({ db, workoutId, canCopy, confirm })}>
        {children}
      </Menu>
      {confirmSheet}
    </>
  );
}
