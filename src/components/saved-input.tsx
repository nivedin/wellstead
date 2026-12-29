import { useRef, useState } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

type Props = Omit<TextInputProps, 'value' | 'defaultValue' | 'onChangeText'> & {
  /** What's stored. */
  value: string;
  onSave: (text: string) => unknown;
  /** Never stored empty: emptied and left, it goes back to what it held when editing began. */
  required?: boolean;
};

/**
 * A text field that saves as it's typed. It starts from `value` and after that belongs to the
 * keyboard: what's stored comes back a moment behind the typing, and fed to the field it would
 * take off the letters typed since. A `value` changed from elsewhere, as by a sync, restarts the
 * field, but only while it isn't being edited.
 */
export function SavedInput({ value, onSave, required, onFocus, onBlur, ...props }: Props) {
  const [typed, setTyped] = useState(value);
  const [shown, setShown] = useState({ text: value, times: 0 });
  const [seen, setSeen] = useState(value);
  const [before, setBefore] = useState(value);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(0);
  const saves = useRef<Promise<unknown>>(Promise.resolve());

  if (value !== seen) {
    setSeen(value);
    if (!editing && saving === 0 && value !== typed) restart(value);
  }

  function restart(text: string) {
    setTyped(text);
    setShown({ text, times: shown.times + 1 });
  }

  const save = (text: string) => {
    setSaving((count) => count + 1);
    saves.current = saves.current
      .then(() => onSave(text))
      .catch(() => {})
      .finally(() => setSaving((count) => count - 1));
  };

  return (
    <TextInput
      {...props}
      key={shown.times}
      // On iPhone a field that starts empty keeps its placeholder's height, unless React has what's typed in it too.
      defaultValue={shown.text || typed}
      onFocus={(e) => {
        setEditing(true);
        setBefore(typed);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setEditing(false);
        if (required && !typed.trim()) restart(before);
        onBlur?.(e);
      }}
      onChangeText={(text) => {
        setTyped(text);
        // While it's empty, what it held before stands.
        save(required && !text.trim() ? before : text);
      }}
    />
  );
}
