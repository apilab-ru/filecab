import { createContext } from 'react';
import type { createOperatorApi } from '../operator-api';

/** Supplies the operator client and reports a refused operator request to the panel. */
export interface AdminContextValue {
  ownerId: string;
  api: ReturnType<typeof createOperatorApi>;
  deny: () => void;
}

export const AdminContext = createContext<AdminContextValue | null>(null);
