import {
  type SelfResponse,
  getSelf,
} from '../../auth/api/auth.api';

import {
  apiRequest,
} from '../../../shared/api/http';

export interface UpdateProfileRequest {
  name?: string;
  city?: string;
  company_name?: string;
  email?: string | null;
}

export { getSelf };

export function updateProfile(
  payload: UpdateProfileRequest,
  signal?: AbortSignal,
) {
  return apiRequest<SelfResponse>(
    '/self',
    {
      method: 'PATCH',
      body: payload,
      signal,
    }
  );
}

export function sendProfileEmailCode(signal?: AbortSignal) {
  return apiRequest<void>('/user/email/verify/send', { method: 'POST', signal });
}

export function confirmProfileEmail(code: string, signal?: AbortSignal) {
  return apiRequest<SelfResponse>('/user/email/verify/confirm', {
    method: 'POST',
    body: { code },
    signal,
  });
}
