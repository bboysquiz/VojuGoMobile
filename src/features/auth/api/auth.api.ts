import type { AuthResponse } from '../../../shared/api/auth.types';

import {
  cacheOfflineAccount,
  clearAuthTokens,
  forgetOfflineAccount,
  getAuthGeneration,
  readOfflineAccount,
  saveAuthTokens,
} from '../../../shared/api/auth-token-storage';

import {
  apiRequest,
  refreshSession,
} from '../../../shared/api/http';
import { withInstallationLogout } from '../../notifications/model/push-installation';

export type UserRole =
  | 'customer'
  | 'contractor'
  | 'admin';

export interface SelfResponse {
  id: string;
  phone: string;
  roles: UserRole[];
  status:
    | 'pending_verification'
    | 'active'
    | 'blocked';

  name?: string;
  city?: string;
  company_name?: string;
  email?: string | null;
  email_confirmed: boolean;
  email_verified_at?: string | null;
  telegram_linked?: boolean;
}

export interface LoginRequest {
  phone: string;
  password: string;
}

export interface RegisterRequest {
  phone: string;
  password: string;
  roles: UserRole[];
  name?: string;
  city?: string;
  company_name?: string;
  email?: string | null;
}

export async function login(
  payload: LoginRequest
) {
  const response =
    await apiRequest<AuthResponse>(
      '/auth/login',
      {
        method: 'POST',
        body: payload,
        auth: false,
        retryOnUnauthorized: false,
      }
    );

  await saveAuthTokens(
    response.access_token,
    response.refresh_token
  );

  return response;
}

export async function register(
  payload: RegisterRequest
) {
  const response =
    await apiRequest<AuthResponse | undefined>(
      '/auth/register',
      {
        method: 'POST',
        body: payload,
        auth: false,
        retryOnUnauthorized: false,
        credentials: 'include',
      }
    );

  if (response?.access_token && response.refresh_token) {
    await saveAuthTokens(response.access_token, response.refresh_token);
  } else {
    await clearAuthTokens();
  }

  return response;
}

export async function refreshAuth() {
  return refreshSession();
}

export function resendRegistrationCode(signal?: AbortSignal) {
  return apiRequest<void>('/auth/verify/send', {
    method: 'POST',
    retryOnUnauthorized: false,
    credentials: 'include',
    signal,
  });
}

export async function confirmRegistrationCode(code: string, signal?: AbortSignal) {
  const response = await apiRequest<AuthResponse | undefined>('/auth/verify/confirm', {
    method: 'POST',
    body: { code },
    retryOnUnauthorized: false,
    credentials: 'include',
    signal,
  });
  if (signal?.aborted) return;
  if (response?.access_token && response.refresh_token) {
    await saveAuthTokens(response.access_token, response.refresh_token);
  } else {
    await clearAuthTokens();
    await refreshSession();
  }
}

export async function getSelf(signal?: AbortSignal) {
  const generation = getAuthGeneration();
  const user = await apiRequest<SelfResponse>(
    '/self',
    {
      method: 'GET',
      signal,
    }
  );
  if (generation === getAuthGeneration() && !signal?.aborted) {
    if (user.status === 'active' && user.roles.includes('contractor')) {
      await cacheOfflineAccount(JSON.stringify(user)).catch(() => undefined);
    } else {
      await forgetOfflineAccount().catch(() => undefined);
    }
  }
  return user;
}

export async function getOfflineContractor(): Promise<SelfResponse | null> {
  try {
    const generation = getAuthGeneration();
    const cached = await readOfflineAccount();
    if (!cached || generation !== getAuthGeneration()) return null;
    const user: SelfResponse = JSON.parse(cached);
    return user.id && user.status === 'active' && user.roles.includes('contractor') ? user : null;
  } catch {
    return null;
  }
}

export function logout() {
  return withInstallationLogout(async (installationId) => {
    await apiRequest<void>('/auth/logout', {
      method: 'POST',
      body: installationId ? { installation_id: installationId } : undefined,
    });
    await clearAuthTokens();
  });
}
