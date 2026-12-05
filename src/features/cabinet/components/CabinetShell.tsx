import { Image } from 'expo-image';
import { usePathname, useRouter } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SuccessToast } from '../../../components/success-toast';
import { useResponsiveLayout } from '../../../hooks/use-responsive-layout';
import { getSelf, type SelfResponse } from '../../auth/api/auth.api';
import { ContractorPushRegistration } from '../../notifications/components/ContractorPushRegistration';
import { CabinetEmailContext } from '../model/cabinet-email';
import { useEmailVerification } from '../model/use-email-verification';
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
  const [user, setUser] = useState<SelfResponse | null>(null);
  const [successToast, setSuccessToast] = useState<{ message: string } | null>(null);
  const verification = useEmailVerification(user, setUser, () => {
    showSuccessToast('Почта подтверждена');
  });

  function showSuccessToast(message: string) {
    setSuccessToast({ message });
  }

  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => {
      setSuccessToast((current) => current === successToast ? null : current);
    }, 4000);
    return () => clearTimeout(timer);
  }, [successToast]);

  useEffect(() => {
    let cancelled = false;
    async function checkAccess() {
      try {
        const user = await getSelf();
        if (cancelled) return;
        if (!user.roles.includes(role)) router.replace('/');
        else setUser(user);
      } catch {
        if (!cancelled) router.replace('/');
      }
    }
    void checkAccess();
    return () => {
      cancelled = true;
    };
  }, [role, router]);

  const showCreate =
    role === 'customer' && pathname === '/cabinet/customer/orders';
  const profilePath = `/cabinet/${role}/profile`;
  const isProfile = pathname === profilePath || pathname.startsWith(`${profilePath}/`);
  const usesOwnHeader = role === 'contractor' &&
    (isProfile || pathname.startsWith('/cabinet/contractor/vehicles/'));

  return (
    <CabinetEmailContext.Provider value={{ user, onProfileChange: setUser, verification, showSuccessToast }}>
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={[styles.frame, usesOwnHeader && styles.content]}
      >
        {role === 'contractor' && user?.status === 'active' ? <ContractorPushRegistration accountId={user.id} /> : null}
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
          {children}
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
