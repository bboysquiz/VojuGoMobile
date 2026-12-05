import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

const android = Platform.OS === 'android';
const closeIcon = require('../../../../assets/contractor-vehicle/close.svg');
const chevronIcon = require('../../../../assets/contractor-profile/chevron-right.svg');
const supportTelegramUsername = 'vozhugo';
const supportTelegramUrl = `https://t.me/${supportTelegramUsername}`;
const accountDeletionDraft = 'Здравствуйте! Прошу удалить мой аккаунт в приложении «ВожуГо».';
const supportOptions = [
  {
    title: 'Написать в Telegram',
    subtitle: 'Поддержка ВожуГо в чате',
    href: supportTelegramUrl,
    icon: require('../../../../assets/contractor-profile/telegram.svg'),
  },
  {
    title: 'Написать на почту',
    subtitle: 'info@vozhugo.ru',
    href: 'mailto:info@vozhugo.ru',
    icon: require('../../../../assets/navigation/mail.svg'),
  },
];

function ProfileSheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <Modal
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}
    >
      <SafeAreaProvider style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={onClose} />
        <SafeAreaView
          edges={android ? ['left', 'right', 'bottom'] : ['left', 'right']}
          style={[styles.sheet, android ? styles.androidSheet : styles.iosSheet]}
        >
          <ScrollView style={styles.sheetScroll} accessibilityViewIsModal>
            <View style={[styles.handle, android && styles.androidHandle]} />
            {children}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

export function ProfileSupportRow() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={styles.supportRow}>
        <Text style={styles.supportRowTitle}>Поддержка</Text>
        <Text style={styles.optionSubtitle}>Telegram, почта</Text>
        <Image source={chevronIcon} style={styles.icon} contentFit="contain" />
      </Pressable>
      {open && <ProfileSupportSheet onClose={() => setOpen(false)} />}
    </>
  );
}

export function ProfileAccountDeletionRow() {
  const [openFailed, setOpenFailed] = useState(false);

  async function openDeletionChat() {
    setOpenFailed(false);
    const text = encodeURIComponent(accountDeletionDraft);
    const webUrl = `${supportTelegramUrl}?text=${text}`;
    const appUrl = `tg://resolve?domain=${supportTelegramUsername}&text=${text}`;

    try {
      if (Platform.OS === 'web') {
        await Linking.openURL(webUrl);
      } else {
        await Linking.openURL(appUrl).catch(() => Linking.openURL(webUrl));
      }
    } catch {
      setOpenFailed(true);
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => void openDeletionChat()}
        style={[styles.supportRow, styles.rowDivider]}
      >
        <Text style={styles.supportRowTitle}>Запрос на удаление аккаунта</Text>
        <Image source={chevronIcon} style={styles.icon} contentFit="contain" />
      </Pressable>
      {openFailed && (
        <Text accessibilityLiveRegion="polite" style={styles.linkError}>
          Не удалось открыть Telegram. Попробуйте ещё раз.
        </Text>
      )}
    </>
  );
}

function ProfileSupportSheet({ onClose }: { onClose: () => void }) {
  return (
    <ProfileSheet onClose={onClose}>
      <View style={[styles.supportHeader, android && styles.androidSupportHeader]}>
        <Text accessibilityRole="header" style={[styles.sheetTitle, android && styles.androidHeading]}>Поддержка</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.close}>
          <Image source={closeIcon} style={styles.icon} contentFit="contain" />
        </Pressable>
      </View>
      <View style={[styles.supportOptions, !android && styles.iosSupportOptions]}>
        {supportOptions.map(({ title, subtitle, href, icon }) => (
          <Pressable key={href} accessibilityRole="link" style={styles.supportOption} onPress={() => void Linking.openURL(href)}>
            <View style={styles.supportIconBox}>
              <Image source={icon} style={styles.icon} contentFit="contain" />
            </View>
            <View style={styles.optionText}>
              <Text style={styles.optionTitle}>{title}</Text>
              <Text style={styles.optionSubtitle}>{subtitle}</Text>
            </View>
            <Image source={chevronIcon} style={styles.icon} contentFit="contain" />
          </Pressable>
        ))}
      </View>
    </ProfileSheet>
  );
}

export function ProfileConfirmSheet({ title, description, confirmLabel, cancelLabel = 'Отмена', error, busy, onClose, onConfirm }: {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  error?: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ProfileSheet onClose={onClose}>
      <View style={[styles.confirmContent, android && styles.androidConfirmContent]}>
        <Text accessibilityRole="header" style={[styles.sheetTitle, android && styles.androidHeading]}>{title}</Text>
        <Text style={[styles.confirmDescription, android && styles.androidDescription]}>{description}</Text>
        {error ? <Text accessibilityLiveRegion="polite" style={styles.confirmError}>{error}</Text> : null}
        <View style={styles.confirmActions}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={onConfirm} style={[styles.confirmButton, styles.confirmPrimary]}>
            <Text style={[styles.buttonText, styles.confirmText]}>{confirmLabel}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={onClose} style={[styles.confirmButton, android && styles.cancelAndroid]}>
            <Text style={[styles.buttonText, android && styles.cancelTextAndroid]}>{cancelLabel}</Text>
          </Pressable>
        </View>
      </View>
    </ProfileSheet>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#ffffff', maxHeight: '95%', overflow: 'hidden' },
  sheetScroll: { flexGrow: 0 },
  androidSheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 16 },
  iosSheet: { marginHorizontal: 8, marginBottom: 8, borderRadius: 40, paddingTop: 8 },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: '#c5c4bc' },
  androidHandle: { width: 32 },
  sheetTitle: { color: '#191919', fontFamily: 'Roboto_500Medium', fontSize: 18, lineHeight: 24, textAlign: 'center', includeFontPadding: false },
  androidHeading: { textAlign: 'left' },
  supportHeader: { marginTop: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 56 },
  androidSupportHeader: { marginTop: 16, alignItems: 'flex-start', paddingLeft: 16 },
  close: { position: 'absolute', right: 12, minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  icon: { width: 24, height: 24 },
  supportRow: { minHeight: 52, paddingLeft: 16, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowDivider: { borderTopWidth: 1, borderTopColor: '#c5c4bc' },
  supportRowTitle: { flex: 1, color: '#191919', fontFamily: 'Roboto_400Regular', fontSize: 16, lineHeight: 20 },
  linkError: { marginHorizontal: 16, marginBottom: 12, color: '#e0533b', fontFamily: 'Roboto_400Regular', fontSize: 14, lineHeight: 18 },
  supportOptions: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16, gap: 8 },
  iosSupportOptions: { paddingBottom: 24 },
  supportOption: { minHeight: 66, borderRadius: 12, padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: '#f3f3f3' },
  supportIconBox: { width: 40, height: 40, borderRadius: 8, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  optionText: { flex: 1, gap: 4 },
  optionTitle: { color: '#191919', fontFamily: 'Roboto_500Medium', fontSize: 16, lineHeight: 20 },
  optionSubtitle: { color: '#808080', fontFamily: 'Roboto_400Regular', fontSize: 14, lineHeight: 18 },
  confirmContent: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 24 },
  androidConfirmContent: { paddingTop: 24 },
  confirmDescription: { maxWidth: 248, alignSelf: 'center', marginTop: 8, color: '#808080', fontFamily: 'Roboto_400Regular', fontSize: 14, lineHeight: 18, textAlign: 'center', includeFontPadding: false },
  androidDescription: { maxWidth: '100%', alignSelf: 'stretch', textAlign: 'left' },
  confirmError: { color: '#e0533b', marginTop: 8, fontFamily: 'Roboto_400Regular', fontSize: 14, lineHeight: 18 },
  confirmActions: { marginTop: 24, gap: 8 },
  confirmButton: { minHeight: 56, borderRadius: 12, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
  confirmPrimary: { backgroundColor: '#e0533b' },
  cancelAndroid: { borderWidth: 1, borderColor: '#c5c4bc' },
  cancelTextAndroid: { fontSize: 14, lineHeight: 18 },
  buttonText: { color: '#191919', fontFamily: 'Roboto_500Medium', fontSize: 16, lineHeight: 20 },
  confirmText: { color: '#ffffff', fontSize: 14, lineHeight: 18 },
});
