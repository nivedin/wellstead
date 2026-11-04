import { DropdownMenu, DropdownMenuItem, Host, RNHostView, Text } from '@expo/ui/jetpack-compose';
import { useState, type ReactElement } from 'react';
import { Pressable } from 'react-native';
import type { IosSymbol } from './icon';

export type MenuAction = {
  title: string;
  /** SF Symbol, shown on iOS. */
  icon?: IosSymbol;
  destructive?: boolean;
  selected?: boolean;
  onPress?: () => void;
  /** Opens a submenu instead of acting. */
  actions?: MenuAction[];
};

export type MenuProps = {
  actions: (MenuAction | null | false)[];
  children: ReactElement;
  /** Stretch the trigger to the full width of its container. */
  fill?: boolean;
};

const destructiveRed = '#D32F2F';

/** Native dropdown menu opened by tapping `children`. Android implementation; see menu.ios.tsx. */
export function Menu({ actions, children, fill }: MenuProps) {
  const [path, setPath] = useState<MenuAction[] | null>(null);
  const visible = (list: MenuProps['actions']) => list.filter((a): a is MenuAction => !!a);
  const current = path === null ? [] : path.length === 0 ? visible(actions) : visible(path.at(-1)!.actions ?? []);
  const close = () => setPath(null);

  return (
    <Host matchContents={fill ? { vertical: true } : true} style={fill && { alignSelf: 'stretch' }}>
      <DropdownMenu expanded={path !== null} onDismissRequest={close}>
        <DropdownMenu.Trigger>
          <RNHostView matchContents={fill ? { vertical: true } : true}>
            <Pressable onPress={() => setPath([])}>{children}</Pressable>
          </RNHostView>
        </DropdownMenu.Trigger>
        <DropdownMenu.Items>
          {current.map((action) => (
            <DropdownMenuItem
              key={action.title}
              elementColors={action.destructive ? { textColor: destructiveRed } : undefined}
              onClick={() => {
                if (action.actions) {
                  setPath([...(path ?? []), action]);
                  return;
                }
                close();
                action.onPress?.();
              }}>
              <DropdownMenuItem.Text>
                <Text>{`${action.selected ? '✓  ' : ''}${action.title}${action.actions ? '  ›' : ''}`}</Text>
              </DropdownMenuItem.Text>
            </DropdownMenuItem>
          ))}
        </DropdownMenu.Items>
      </DropdownMenu>
    </Host>
  );
}
