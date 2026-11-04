import * as Haptics from 'expo-haptics';
import { useRef, useState, type ReactElement } from 'react';

import { Sheet, SheetButton } from '@/components/sheet';

type ConfirmOptions = {
  title: string;
  /** The button that confirms, e.g. "Delete". */
  action: string;
  /** Red text and a warning haptic. Defaults to true. */
  destructive?: boolean;
  /** The label of the button that backs out, or false for none. Defaults to "Cancel". */
  cancel?: string | false;
};

type Request = { options: ConfirmOptions; resolve: (confirmed: boolean) => void };

/**
 * Asks a question in a sheet. Render the returned element anywhere in the screen;
 * `confirm` resolves once the sheet has closed, true if the action was chosen.
 */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, ReactElement] {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);
  const confirmed = useRef(false);

  const confirm = (options: ConfirmOptions) =>
    new Promise<boolean>((resolve) => {
      confirmed.current = false;
      setRequest({ options, resolve });
      setOpen(true);
    });

  const options = request?.options;
  const destructive = options?.destructive ?? true;
  const cancel = options?.cancel ?? 'Cancel';

  const element = (
    <Sheet
      visible={open}
      onClose={() => setOpen(false)}
      onClosed={() => request?.resolve(confirmed.current)}
      title={options?.title}>
      {options && (
        <SheetButton
          title={options.action}
          tone={destructive ? 'destructive' : 'accent'}
          onPress={() => {
            if (destructive) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            confirmed.current = true;
            setOpen(false);
          }}
        />
      )}
      {cancel !== false && <SheetButton title={cancel} tone="cancel" onPress={() => setOpen(false)} />}
    </Sheet>
  );

  return [confirm, element];
}
