import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { formatPhone } from '../../../../shared/lib/phone';
import { logout } from '../../../auth/api/auth.api';
import { CabinetEmailBanner } from '../../components/CabinetEmail';
import { ProfileAccountDeletionRow, ProfileConfirmSheet, ProfileSupportRow } from '../../components/ProfileSheets';
import { useCabinetEmail } from '../../model/cabinet-email';
import { ContractorEquipmentSection } from './ContractorEquipmentSection';

const chevron = require('../../../../../assets/contractor-profile/chevron-right.svg');

export function ContractorProfileScreen() {
  const router = useRouter();
  const { user } = useCabinetEmail();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  function closeLogout() {
    if (!loggingOut) {
      setLogoutOpen(false);
      setLogoutError('');
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError('');
    try {
      await logout();
      setLogoutOpen(false);
      router.replace('/');
    } catch (cause) {
      setLogoutError(cause instanceof Error ? cause.message : 'Не удалось выйти. Попробуйте снова.');
    } finally {
      setLoggingOut(false);
    }
  }

  const name = user?.name?.trim() || user?.company_name?.trim() || '';
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toLocaleUpperCase('ru');

  return (
    <>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <CabinetEmailBanner profile />
        {user ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Редактировать профиль"
            onPress={() => router.push('/cabinet/contractor/profile/edit')}
            style={styles.user}
          >
            <View style={styles.avatar}>
              <Text style={styles.initials}>{initials}</Text>
            </View>
            <View style={styles.userText}>
              {name ? <Text numberOfLines={1} style={styles.name}>{name}</Text> : null}
              <Text style={styles.phone}>{formatPhone(user.phone)}</Text>
            </View>
            <Image source={chevron} style={styles.icon} contentFit="contain" />
          </Pressable>
        ) : (
          <View style={styles.userSkeleton} accessibilityLabel="Загружаем профиль">
            <View style={[styles.skeleton, styles.avatarSkeleton]} />
            <View style={styles.userSkeletonLines}>
              <View style={[styles.skeleton, styles.nameSkeleton]} />
              <View style={[styles.skeleton, styles.phoneSkeleton]} />
            </View>
          </View>
        )}

        <ContractorEquipmentSection />

        <View style={styles.helpGroup}>
          <Text accessibilityRole="header" style={styles.groupTitle}>Помощь и аккаунт</Text>
          <View style={styles.helpCard}>
            <ProfileSupportRow />
            <ProfileAccountDeletionRow />
            <Pressable accessibilityRole="button" onPress={() => setLogoutOpen(true)} style={[styles.helpRow, styles.rowDivider]}>
              <Text style={[styles.rowText, styles.logoutText]}>Выйти</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
      {logoutOpen && (
        <ProfileConfirmSheet
          title="Выход"
          description="Вы действительно хотите выйти из личного кабинета?"
          confirmLabel="Выйти"
          error={logoutError}
          busy={loggingOut}
          onClose={closeLogout}
          onConfirm={() => void handleLogout()}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f1f1f1' },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 24 },
  user: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#191919', fontFamily: 'Roboto_500Medium', fontSize: 20, lineHeight: 24 },
  userText: { flex: 1, gap: 4 },
  name: { color: '#191919', fontFamily: 'Roboto_500Medium', fontSize: 20, lineHeight: 24 },
  phone: { color: '#808080', fontFamily: 'Roboto_400Regular', fontSize: 14, lineHeight: 18 },
  icon: { width: 24, height: 24 },
  helpGroup: { gap: 8 },
  groupTitle: { color: '#808080', fontFamily: 'Roboto_500Medium', fontSize: 14, lineHeight: 18 },
  helpCard: { borderRadius: 12, backgroundColor: '#ffffff', overflow: 'hidden' },
  helpRow: { minHeight: 52, paddingLeft: 16, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowDivider: { borderTopWidth: 1, borderTopColor: '#c5c4bc' },
  rowText: { color: '#191919', fontFamily: 'Roboto_400Regular', fontSize: 16, lineHeight: 20 },
  logoutText: { color: '#e0533b' },
  userSkeleton: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  userSkeletonLines: { gap: 8 },
  skeleton: { backgroundColor: '#e5e5e5', borderRadius: 6 },
  avatarSkeleton: { width: 48, height: 48, borderRadius: 24 },
  nameSkeleton: { width: 160, height: 20 },
  phoneSkeleton: { width: 120, height: 14 },
});
