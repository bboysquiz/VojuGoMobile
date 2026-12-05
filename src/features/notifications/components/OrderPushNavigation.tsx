import { isRunningInExpoGo } from 'expo';
import type { EventSubscription, NotificationResponse } from 'expo-notifications';
import { useRootNavigationState, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { getAccessToken } from '../../../shared/api/auth-token-storage';
import { getSelf } from '../../auth/api/auth.api';
import { isInstallationLogoutInProgress } from '../model/push-installation';

const ORDERS_ROUTE = '/cabinet/contractor';

export function OrderPushNavigation() {
  const router = useRouter();
  const navigationKey = useRootNavigationState()?.key;

  useEffect(() => {
    if (!navigationKey || Platform.OS === 'web' || isRunningInExpoGo()) return;

    let active = true;
    let subscription: EventSubscription | undefined;
    let handledId: string | undefined;

    async function observe() {
      const notifications = await import('expo-notifications');
      if (!active) return;

      notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldPlaySound: true,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });

      function openOrders(response: NotificationResponse) {
        const { identifier, content } = response.notification.request;
        if (response.actionIdentifier !== notifications.DEFAULT_ACTION_IDENTIFIER || identifier === handledId) return;
        if (content.data?.url !== ORDERS_ROUTE && content.title?.trim() !== 'Новая заявка') return;

        handledId = identifier;
        if (notifications.getLastNotificationResponse()?.notification.request.identifier === identifier) {
          notifications.clearLastNotificationResponse();
        }
        if (isInstallationLogoutInProgress()) return;

        // This also restores an existing session when a push opens the app from a cold start.
        void getSelf().then((user) => {
          if (active && handledId === identifier && getAccessToken() && !isInstallationLogoutInProgress() &&
            user.status === 'active' && user.roles.includes('contractor')) {
            router.navigate(ORDERS_ROUTE);
          }
        }).catch(() => undefined);
      }

      subscription = notifications.addNotificationResponseReceivedListener(openOrders);
      const lastResponse = notifications.getLastNotificationResponse();
      if (lastResponse) openOrders(lastResponse);
    }

    void observe().catch(() => {
      if (__DEV__ && active) console.warn('Не удалось подключить обработку пушей');
    });
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [navigationKey, router]);

  return null;
}
