import { createContext, useContext } from 'react';
import type { SelfResponse } from '../../auth/api/auth.api';
import type { useEmailVerification } from './use-email-verification';

export const CabinetEmailContext = createContext<{
  user: SelfResponse | null;
  offline: boolean;
  retryConnection: () => void;
  onProfileChange: (user: SelfResponse) => void;
  showSuccessToast: (message: string) => void;
  verification: ReturnType<typeof useEmailVerification>;
} | null>(null);

export function useCabinetEmail() {
  const context = useContext(CabinetEmailContext);
  if (!context) throw new Error('Missing cabinet context');
  return context;
}
