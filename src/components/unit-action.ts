import type { MenuAction } from '@/components/menu';
import type { Unit } from '@/db/types';

/**
 * The menu row that sets the unit one exercise is shown and typed in, for a machine marked in the
 * other one from the rest of the gym. `own` is the exercise's; null follows the app's.
 */
export function unitAction(own: Unit | null, app: Unit, onChange: (unit: Unit | null) => void): MenuAction {
  return {
    title: 'Unit',
    value: own ?? app,
    icon: { ios: 'scalemass', android: 'scale' },
    actions: [
      { title: `Default (${app})`, unit: null },
      { title: 'kg', unit: 'kg' as const },
      { title: 'lb', unit: 'lb' as const },
    ].map((choice) => ({
      title: choice.title,
      selected: own === choice.unit,
      onPress: () => onChange(choice.unit),
    })),
  };
}
