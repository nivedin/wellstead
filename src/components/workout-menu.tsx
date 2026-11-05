import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import type { ReactElement } from 'react';
import { Share } from 'react-native';

import { useConfirm } from '@/components/confirm';
import { Menu } from '@/components/menu';
import { getSettings } from '@/db/settings';
import { saveWorkoutAsTemplate } from '@/db/templates';
import { copyWorkout, deleteWorkout, getWorkoutDetail } from '@/db/workouts';
import { workoutText } from '@/lib/workout-text';

type Props = {
  workoutId: string;
  /** False while another workout is in progress: only one runs at a time. */
  canCopy: boolean;
  onDeleted?: () => void;
  /** The button that opens the menu. */
  children: ReactElement;
};

/** What can be done with a finished workout, from its History card or its own screen. */
export function WorkoutMenu({ workoutId, canCopy, onDeleted, children }: Props) {
  const db = useSQLiteContext();
  const [confirm, confirmSheet] = useConfirm();

  return (
    <>
      <Menu
        actions={[
          {
            title: 'Share Workout',
            icon: { ios: 'square.and.arrow.up', android: 'share' },
            onPress: async () => {
              const [workout, settings] = await Promise.all([getWorkoutDetail(db, workoutId), getSettings(db)]);
              if (workout) Share.share({ message: workoutText(workout, settings.unit) });
            },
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
              if (await copyWorkout(db, workoutId)) router.push('/workout');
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
              if (!(await confirm({ title: 'Delete workout?', action: 'Delete Workout' }))) return;
              await deleteWorkout(db, workoutId);
              onDeleted?.();
            },
          },
        ]}>
        {children}
      </Menu>
      {confirmSheet}
    </>
  );
}
