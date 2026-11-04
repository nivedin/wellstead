import { Button, Host, Menu as SwiftMenu, RNHostView } from '@expo/ui/swift-ui';

import type { MenuAction, MenuProps } from './menu';

function Items({ actions }: { actions: MenuProps['actions'] }) {
  return actions
    .filter((a): a is MenuAction => !!a)
    .map((action) =>
      action.actions ? (
        <SwiftMenu key={action.title} label={action.title} systemImage={action.icon}>
          <Items actions={action.actions} />
        </SwiftMenu>
      ) : (
        <Button
          key={action.title}
          label={action.title}
          systemImage={action.selected ? 'checkmark' : action.icon}
          role={action.destructive ? 'destructive' : undefined}
          onPress={action.onPress}
        />
      ),
    );
}

/** Native SwiftUI menu opened by tapping `children`. */
export function Menu({ actions, children, fill }: MenuProps) {
  return (
    <Host matchContents={fill ? { vertical: true } : true} style={fill && { alignSelf: 'stretch' }}>
      <SwiftMenu label={<RNHostView matchContents={fill ? { vertical: true } : true}>{children}</RNHostView>}>
        <Items actions={actions} />
      </SwiftMenu>
    </Host>
  );
}
