import { useRef, useState, type ReactElement } from 'react';
import { Pressable } from 'react-native';

import type { IconName } from '@/components/icon';
import { Sheet, SheetGroup, SheetRow } from '@/components/sheet';

export type MenuAction = {
  title: string;
  /** The current setting, shown in grey on the right (e.g. "2:00"). */
  value?: string;
  icon?: IconName;
  destructive?: boolean;
  selected?: boolean;
  onPress?: () => void;
  /** Opens a nested list instead of acting. */
  actions?: MenuAction[];
};

export type MenuProps = {
  actions: (MenuAction | null | false)[];
  children: ReactElement;
  /** Shown at the top of the sheet. */
  title?: string;
  /** Stretch the trigger to the full width of its container. */
  fill?: boolean;
  /** Said by a screen reader for a trigger that's only an icon. */
  label?: string;
  /** Room around the trigger that still counts as it. Icons need it to make a 44pt target; rows don't. */
  hitSlop?: number;
};

const visible = (list: MenuProps['actions']) => list.filter((a): a is MenuAction => !!a);

/** Tapping `children` opens a sheet of actions. Destructive actions are grouped last. */
export function Menu({ actions, children, title, fill, label, hitSlop }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState<MenuAction[]>([]);
  // Actions run after the sheet has closed, so a follow-up sheet or screen never fights the closing one.
  const pending = useRef<(() => void) | undefined>(undefined);

  const nested = path.at(-1);
  const list = visible(nested ? (nested.actions ?? []) : actions);
  const groups = [list.filter((a) => !a.destructive), list.filter((a) => a.destructive)].filter((g) => g.length > 0);

  const choose = (action: MenuAction) => {
    if (action.actions) {
      setPath([...path, action]);
      return;
    }
    pending.current = action.onPress;
    setOpen(false);
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={hitSlop}
        onPress={() => {
          setPath([]);
          setOpen(true);
        }}
        style={({ pressed }) => [fill && { alignSelf: 'stretch' }, { opacity: pressed ? 0.6 : 1 }]}>
        {children}
      </Pressable>
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        onClosed={() => {
          const run = pending.current;
          pending.current = undefined;
          run?.();
        }}
        title={nested?.title ?? title}
        onBack={nested ? () => setPath(path.slice(0, -1)) : undefined}>
        {groups.map((group, i) => (
          <SheetGroup key={i}>
            {group.map((action, j) => (
              <SheetRow
                key={j}
                title={action.title}
                value={action.value}
                icon={action.icon}
                destructive={action.destructive}
                selected={action.selected}
                nested={!!action.actions}
                separator={j > 0}
                onPress={() => choose(action)}
              />
            ))}
          </SheetGroup>
        ))}
      </Sheet>
    </>
  );
}
