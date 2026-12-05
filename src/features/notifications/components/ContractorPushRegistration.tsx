import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import type { DevicePushToken, EventSubscription } from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { isInstallationLogoutInProgress, registerPushInstallation } from '../model/push-installation';

export function ContractorPushRegistration({ accountId }: { accountId: string }) {
  useEffect(() => {
    const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId || Platform.OS === 'web' || isRunningInExpoGo()) return;

    let active = true;
    let appStateSubscription: ReturnType<typeof AppState.addEventListener> | undefined;
    let tokenSubscription: EventSubscription | undefined;

    async function startRegistration() {
      const notifications = await import('expo-notifications');
      if (!active) return;

      if (Platform.OS === 'android') {
        await notifications.setNotificationChannelAsync('default', {
          name: 'Уведомления ВожуГо',
          importance: notifications.AndroidImportance.HIGH,
        });
      }
      if (!active) return;

      let previousToken: string | undefined;
      let registrationCurrent = false;
      let permissionAsked = false;
      let queue = Promise.resolve();

      function checkRegistration(devicePushToken?: DevicePushToken) {
        queue = queue.then(async () => {
          if (!active || isInstallationLogoutInProgress() || (registrationCurrent && !devicePushToken)) return;
          registrationCurrent = false;

          let permissions = await notifications.getPermissionsAsync();
          if (!active || isInstallationLogoutInProgress()) return;
          if (!permissions.granted && permissions.canAskAgain && !permissionAsked) {
            permissionAsked = true;
            permissions = await notifications.requestPermissionsAsync();
          }
          if (!permissions.granted || !active || isInstallationLogoutInProgress()) return;

          const { data: token } = await notifications.getExpoPushTokenAsync({ projectId, devicePushToken });
          if (__DEV__) console.info('VOZHUGO_PUSH_TEST_TOKEN', token);
          if (token === previousToken || await registerPushInstallation(token, () => active)) {
            previousToken = token;
            registrationCurrent = true;
          }
        }).catch(() => {
          if (__DEV__ && active) console.warn('Не удалось зарегистрировать телефон для пушей');
        });
      }

      appStateSubscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') checkRegistration();
      });
      tokenSubscription = notifications.addPushTokenListener(checkRegistration);
      checkRegistration();
    }

    void startRegistration().catch(() => {
      if (__DEV__ && active) console.warn('Не удалось настроить уведомления');
    });
    return () => {
      active = false;
      appStateSubscription?.remove();
      tokenSubscription?.remove();
    };
  }, [accountId]);

  return null;
}
