import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { getAccessToken } from '../../../shared/api/auth-token-storage';
import { apiRequest } from '../../../shared/api/http';

const INSTALLATION_ID_KEY = 'vojugo_push_installation_id';

let registration: Promise<boolean> | null = null;
let logout: Promise<void> | null = null;

export function isInstallationLogoutInProgress() {
  return logout !== null;
}

export function registerPushInstallation(expoPushToken: string, isActive: () => boolean) {
  const previous = registration;
  async function register() {
    await previous?.catch(() => undefined);
    if (!isActive() || logout || !getAccessToken()) return false;

    let installationId = await SecureStore.getItemAsync(INSTALLATION_ID_KEY);
    if (!installationId) {
      installationId = randomUUID();
      await SecureStore.setItemAsync(INSTALLATION_ID_KEY, installationId);
    }
    if (!isActive() || logout || !getAccessToken()) return false;

    await apiRequest('/user/installations', {
      method: 'POST',
      body: { installation_id: installationId, expo_push_token: expoPushToken },
    });
    return true;
  }

  const pending = register().finally(() => {
    if (registration === pending) registration = null;
  });
  registration = pending;
  return pending;
}

export function withInstallationLogout(endSession: (installationId?: string) => Promise<void>) {
  if (logout) return logout;

  async function deactivate() {
    // Finish any registration already sent so it cannot reactivate the installation after logout.
    await registration?.catch(() => undefined);
    const installationId = Platform.OS === 'android' || Platform.OS === 'ios'
      ? await SecureStore.getItemAsync(INSTALLATION_ID_KEY)
      : null;
    await endSession(installationId ?? undefined);
  }

  logout = deactivate().finally(() => { logout = null; });
  return logout;
}
