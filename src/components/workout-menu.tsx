import { router } from 'expo-router';

import type { useConfirm } from '@/components/confirm';
import type { Carry } from '@/components/glide/glide';
import type { MenuProps } from '@/components/menu';
import { saveWorkoutAsTemplate } from '@/db/templates';
import type { Db } from '@/db/types';
import { copyWorkout, deleteWorkout } from '@/db/workouts';
import { ofClient } from '@/lib/of-client';
import { startAndOpen } from '@/lib/use-begin';

type About = {
  db: Db;
  workoutId: string;
  /** False while another workout is in progress: only one runs at a time. */
  canCopy: boolean;
  confirm: ReturnType<typeof useConfirm>[0];
  /** What of its page goes on to that of its copy. */
  carry?: Carry;
};

/** What can be done with a finished workout. */
export const workoutActions = ({ db, workoutId, canCopy, confirm, carry }: About): MenuProps['actions'] => [
  {
    title: 'Share Workout',
    icon: { ios: 'square.and.arrow.up', android: 'share' },
    onPress: () => router.push({ pathname: '/workout-share', params: { id: workoutId, ...ofClient(db) } }),
  },
  {
    title: 'Save as Template',
    icon: { ios: 'doc.badge.plus', android: 'note_add' },
    onPress: async () => {
      const templateId = await saveWorkoutAsTemplate(db, workoutId);
      if (templateId) router.push({ pathname: '/template/[id]', params: { id: templateId, ...ofClient(db) } });
    },
  },
  canCopy && {
    title: 'Copy Workout',
    icon: { ios: 'doc.on.doc', android: 'content_copy' },
    onPress: () => startAndOpen(db, (db) => copyWorkout(db, workoutId), carry),
  },
  {
    title: 'Edit Workout',
    icon: { ios: 'pencil', android: 'edit' },
    onPress: () => router.push({ pathname: '/workout', params: { id: workoutId, ...ofClient(db) } }),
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
