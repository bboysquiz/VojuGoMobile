import { Image } from 'expo-image';
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';
import { usePathname, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SuccessToast } from '../../../components/success-toast';
import { useResponsiveLayout } from '../../../hooks/use-responsive-layout';
import { forgetOfflineAccount, getAuthGeneration } from '../../../shared/api/auth-token-storage';
import { ApiError } from '../../../shared/api/http';
import { getOfflineContractor, getSelf, type SelfResponse } from '../../auth/api/auth.api';
import { ContractorPushRegistration } from '../../notifications/components/ContractorPushRegistration';
import { CabinetEmailContext } from '../model/cabinet-email';
import { useEmailVerification } from '../model/use-email-verification';
import { useVehicleDraftSync } from '../contractor/model/use-vehicle-draft-sync';
import {
  CabinetBottomNavigation,
  CustomerCreateButton,
} from './CabinetBottomNavigation';
import { CabinetEmailBanner, CabinetEmailSheet } from './CabinetEmail';

type Role = 'customer' | 'contractor';

export function CabinetShell({
  role,
  children,
}: {
  role: Role;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { isLandscape } = useResponsiveLayout();
  const [contractorConnected, setContractorConnected] = useState(true);
  const [user, setUser] = useState<SelfResponse | null>(null);
  const [offline, setOffline] = useState(false);
  const [accessCheck, setAccessCheck] = useState(0);
  const knownAccountGeneration = useRef<number | null>(null);
  const [successToast, setSuccessToast] = useState<{ message: string } | null>(null);
  const verification = useEmailVerification(user, setUser, () => {
    showSuccessToast('Почта подтверждена');
  });
  const onDraftServerConnected = useCallback(() => setOffline(false), []);
  useVehicleDraftSync(
    role === 'contractor' && user?.status === 'active' ? user.id : undefined,
    contractorConnected,
    onDraftServerConnected,
  );

  function showSuccessToast(message: string) {
    setSuccessToast({ message });
  }

  useEffect(() => {
    if (role !== 'contractor') return;
    let disposed = false;
    let revision = 0;
    function update({ isConnected, isInternetReachable }: NetworkState) {
      if (!disposed) setContractorConnected(isConnected !== false && isInternetReachable !== false);
    }
    function refresh() {
      const current = ++revision;
      void getNetworkStateAsync().then((state) => {
        if (current === revision) update(state);
      }).catch(() => undefined);
    }
    const network = addNetworkStateListener((state) => {
      revision += 1;
      update(state);
    });
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    refresh();
    return () => {
      disposed = true;
      network.remove();
      app.remove();
    };
  }, [role]);

  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => {
      setSuccessToast((current) => current === successToast ? null : current);
    }, 4000);
    return () => clearTimeout(timer);
  }, [successToast]);

  useEffect(() => {
    let cancelled = false;
    let check: AbortController | undefined;
    async function checkAccess() {
      check?.abort();
      const current = new AbortController();
      const generation = getAuthGeneration();
      check = current;
      if (!contractorConnected && knownAccountGeneration.current === generation) return;
      const timeout = role === 'contractor' ? setTimeout(() => current.abort(), 10000) : undefined;
      try {
        if (!contractorConnected) throw new ApiError('Нет подключения к интернету', 'NETWORK_ERROR', 0);
        const user = await getSelf(current.signal);
        if (cancelled || check !== current || generation !== getAuthGeneration()) return;
        if (!user.roles.includes(role)) {
          knownAccountGeneration.current = null;
          setUser(null);
          router.replace('/');
          return;
        }
        knownAccountGeneration.current = generation;
        setUser(user);
        setOffline(false);
      } catch (error) {
        if (cancelled || check !== current) return;
        const unavailable = current.signal.aborted ||
          (error instanceof ApiError && (error.code === 'NETWORK_ERROR' || error.status >= 500));
        if (unavailable && generation !== getAuthGeneration()) return;
        if (role === 'contractor' && unavailable && knownAccountGeneration.current === generation) {
          setOffline(true);
          return;
        }
        const cached = role === 'contractor' && unavailable ? await getOfflineContractor() : null;
        if (cancelled || check !== current || (unavailable && generation !== getAuthGeneration())) return;
        if (cached) {
          knownAccountGeneration.current = generation;
          setUser(cached);
          setOffline(true);
        } else {
          if (role === 'contractor' && generation === getAuthGeneration()) {
            await forgetOfflineAccount().catch(() => undefined);
          }
          if (cancelled || check !== current) return;
          knownAccountGeneration.current = null;
          setUser(null);
          router.replace('/');
        }
      } finally {
        if (timeout) clearTimeout(timeout);
      }
    }
    void checkAccess();
    const subscription = role === 'contractor' ? AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkAccess();
    }) : undefined;
    return () => {
      cancelled = true;
      check?.abort();
      subscription?.remove();
    };
  }, [accessCheck, contractorConnected, role, router]);

  const showCreate =
    role === 'customer' && pathname === '/cabinet/customer/orders';
  const profilePath = `/cabinet/${role}/profile`;
  const isProfile = pathname === profilePath || pathname.startsWith(`${profilePath}/`);
  const usesOwnHeader = role === 'contractor' &&
    (isProfile || pathname.startsWith('/cabinet/contractor/vehicles/'));

  return (
    <CabinetEmailContext.Provider value={{ user, offline: offline || !contractorConnected, retryConnection: () => setAccessCheck((value) => value + 1),
      onProfileChange: setUser, verification, showSuccessToast }}>
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={[styles.frame, usesOwnHeader && styles.content]}
      >
        {role === 'contractor' && user?.status === 'active' && !offline && contractorConnected ? <ContractorPushRegistration accountId={user.id} /> : null}
        {!usesOwnHeader && (
          <View style={[styles.header, isLandscape && styles.headerLandscape]}>
            <Image
              source={require('../../../../assets/landing/logo_mobile.svg')}
              style={styles.logo}
              contentFit="contain"
            />
          </View>
        )}
        <View style={styles.content}>
          {!isProfile && !usesOwnHeader && <CabinetEmailBanner />}
          {role === 'contractor' && !user ? (
            <ActivityIndicator style={styles.content} accessibilityLabel="Открываем кабинет" />
          ) : children}
          {showCreate ? <CustomerCreateButton /> : null}
          <CabinetEmailSheet />
          {successToast ? (
            <SuccessToast
              message={successToast.message}
              top={usesOwnHeader && pathname !== profilePath ? 68 : 12}
            />
          ) : null}
        </View>
        <CabinetBottomNavigation role={role} />
      </SafeAreaView>
    </CabinetEmailContext.Provider>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: '#ffffff' },
  header: {
    height: 64,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
  },
  headerLandscape: { height: 48 },
  logo: { width: 86, height: 28 },
  content: { flex: 1, minHeight: 0, backgroundColor: '#f1f1f1' },
});
