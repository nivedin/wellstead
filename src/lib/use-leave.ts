import { router, useIsFocused } from 'expo-router';
import { useEffect } from 'react';

/**
 * Goes back from a page once what it shows is `gone`, but only while it's in front: the same thing can be open twice,
 * and a copy underneath would take another page with it. That one leaves as it's come back to.
 */
export function useLeave(gone: boolean) {
  const focused = useIsFocused();
  useEffect(() => {
    if (gone && focused && router.canGoBack()) router.back();
  }, [gone, focused]);
}
