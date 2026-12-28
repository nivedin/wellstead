import { createContext } from 'react';

/**
 * Whether this page is still behind the one whose place it takes. What's in it is then there at once: it's being drawn
 * where nobody sees it, and a page that opens on its own is what fades are for.
 */
export const Behind = createContext(false);
