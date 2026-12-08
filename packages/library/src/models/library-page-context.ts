import { createContext } from 'react';

/**
 * Tells a library browser whether its page is the shown screen. A hidden library page stays
 * mounted under the catalog and settings screens, so it must not change their URL.
 */
export const LibraryPageActiveContext = createContext(true);
