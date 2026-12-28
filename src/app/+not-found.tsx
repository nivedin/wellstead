import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

/** A link to a page that isn't there, as an older version's can be, leaves what was open as it was. */
export default function NotFound() {
  useFocusEffect(
    useCallback(() => {
      if (router.canGoBack()) router.back();
      else router.replace('/');
    }, []),
  );
  return null;
}
