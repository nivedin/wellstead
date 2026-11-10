import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Whether VoiceOver or TalkBack is on, for offering another way to do what otherwise takes a drag. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let current = true;
    AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
      if (current) setOn(enabled);
    });
    const changes = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => {
      current = false;
      changes.remove();
    };
  }, []);
  return on;
}
