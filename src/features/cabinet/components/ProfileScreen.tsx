import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ResponsiveGrid } from '../../../components/responsive-grid';
import { AppModal } from '../../../components/app-modal';
import { INVALID_EMAIL_MESSAGE, isValidEmail } from '../../../shared/lib/email';
import { formatPhone } from '../../../shared/lib/phone';

import { useState, type ReactNode } from 'react';

import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  logout,
  type SelfResponse,
} from '../../auth/api/auth.api';

import { updateProfile } from '../api/profile.api';
import { useCabinetEmail } from '../model/cabinet-email';
import { CabinetEmailBanner, ProfileEmailVerifyButton } from './CabinetEmail';
import { OrderStatusBadge } from './OrderStatusBadge';
import { ProfileAccountDeletionRow, ProfileSupportRow } from './ProfileSheets';

type Role =
  | 'customer'
  | 'contractor';

interface Props {
  role: Role;
}

export function ProfileScreen({
  role,
}: Props) {
  const router = useRouter();
  const { user, onProfileChange, verification, showSuccessToast } = useCabinetEmail();

  const [editedName, setEditedName] = useState<string>();
  const [editedCity, setEditedCity] = useState<string>();
  const [editedEmail, setEditedEmail] = useState<{ baseline: SelfResponse | null; value: string }>();
  const [emailError, setEmailError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState('');

  const [
    logoutOpen,
    setLogoutOpen,
  ] = useState(false);

  const loading = user === null;
  const name = editedName ?? user?.name ?? '';
  const city = editedCity ?? user?.city ?? '';
  const phone = user?.phone ?? '';
  const savedEmail = user?.email?.trim() ?? '';
  const email = editedEmail?.baseline === user ? editedEmail.value : savedEmail;
  const emailConfirmed = savedEmail && email.trim() === savedEmail ? user?.email_confirmed : undefined;
  const telegramLinked = user?.telegram_linked === true;
  const saveDisabled = loading || saving || verification.busy;

  async function handleSave() {
    if (saveDisabled) return;
    const normalizedName =
      name.trim();

    const normalizedCity =
      city.trim();
    const normalizedEmail = email.trim();

    if (!normalizedName) {
      setError('Укажите имя');
      return;
    }

    if (!normalizedCity) {
      setError('Укажите город');
      return;
    }

    if (normalizedEmail && !isValidEmail(normalizedEmail)) {
      setEmailError(INVALID_EMAIL_MESSAGE);
      return;
    }

    setSaving(true);
    setError('');

    try {
      const updatedProfile =
        await updateProfile({
          name: normalizedName,
          city: normalizedCity,
          company_name: user?.company_name ?? '',
          ...(normalizedEmail !== savedEmail
            ? { email: normalizedEmail || null }
            : {}),
        });

      onProfileChange(updatedProfile);
      setEditedName(undefined);
      setEditedCity(undefined);
      setEditedEmail(undefined);
      setEmailError('');

      showSuccessToast('Изменения сохранены');
    } catch (currentError) {
      setError(
        currentError instanceof Error
          ? currentError.message
          : 'Не удалось сохранить профиль'
      );
    } finally {
      setSaving(false);
    }
  }

  function closeLogout() {
    if (loggingOut) return;
    setLogoutOpen(false);
    setLogoutError('');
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


  const contractor = role === 'contractor';

  if (loading && !contractor) {
    return (
      <View style={styles.state}>
        <Text style={styles.stateText}>Загружаем профиль…</Text>
      </View>
    );
  }

  const fields = (
    <ResponsiveGrid maxColumns={contractor ? 1 : 2}>
      <ProfileField
        label={contractor ? 'Имя или компания' : 'Имя или название'}
        value={name}
        editable={!saving}
        onChangeText={(value) => {
          setEditedName(value);
          setError('');
        }}
      />
      <ProfileField
        label="Телефон"
        value={contractor ? formatPhone(phone) : phone}
        editable={false}
      />
      <View style={styles.emailGroup}>
        <ProfileField
          label="Электронная почта"
          value={email}
          keyboardType="email-address"
          editable={!saveDisabled}
          placeholder="Электронная почта"
          accessory={typeof emailConfirmed === 'boolean' ? (
            <OrderStatusBadge
              label={emailConfirmed ? 'Подтверждена' : 'Не подтверждена'}
              tone={emailConfirmed ? 'solid-green' : 'yellow'}
            />
          ) : null}
          onChangeText={(value) => {
            setEditedEmail({ baseline: user, value });
            setEmailError('');
            setError('');
          }}
        />
        {emailError ? <Text accessibilityRole="alert" style={styles.error}>{emailError}</Text> : null}
        {emailConfirmed === false ? <ProfileEmailVerifyButton disabled={saving} /> : null}
      </View>
      <ProfileField
        label="Город"
        value={city}
        editable={!saving}
        onChangeText={(value) => {
          setEditedCity(value);
          setError('');
        }}
      />
    </ResponsiveGrid>
  );
  const feedback = error ? <Text style={styles.error}>{error}</Text> : null;
  const saveButton = (
    <Pressable
      accessibilityRole="button"
      disabled={saveDisabled}
      onPress={handleSave}
      style={({ pressed }) => [
        styles.saveButton,
        contractor && styles.personalDataSaveButton,
        pressed && styles.buttonPressed,
        saveDisabled && styles.buttonDisabled,
      ]}
    >
      <Text style={styles.saveText}>
        {saving ? 'Сохраняем…' : 'Сохранить изменения'}
      </Text>
    </Pressable>
  );
  const telegramButton = (
    <Pressable style={styles.telegram} onPress={() => void Linking.openURL('https://t.me/vozugo_bot')}>
      <View>
        <Text style={styles.accountTitle}>Telegram-бот</Text>
        {!telegramLinked ? <Text style={styles.accountSubtitle}>Не подключён</Text> : null}
      </View>
    </Pressable>
  );

  if (contractor) {
    const android = Platform.OS === 'android';
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
        <View style={[styles.personalDataHeader, android && styles.personalDataHeaderAndroid]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Назад"
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/cabinet/contractor/profile');
            }}
            style={styles.backButton}
          >
            <Image
              source={android
                ? require('../../../../assets/contractor-vehicle/back-android.svg')
                : require('../../../../assets/contractor-vehicle/back-ios.svg')}
              style={styles.navigationIcon}
              contentFit="contain"
            />
          </Pressable>
          <Text accessibilityRole="header" style={[styles.personalDataTitle, android && styles.personalDataTitleAndroid]}>
            Личные данные
          </Text>
        </View>
        {loading ? (
          <View style={styles.state}>
            <Text style={styles.stateText}>Загружаем профиль…</Text>
          </View>
        ) : (
          <ScrollView style={styles.screen} contentContainerStyle={styles.personalDataContent} keyboardShouldPersistTaps="handled">
            <CabinetEmailBanner profile disabled={saving} />
            <View style={styles.personalDataCard}>
              {fields}
              {feedback}
            </View>
            <View style={styles.account}>{telegramButton}</View>
          </ScrollView>
        )}
        <View style={styles.personalDataActionBar}>{saveButton}</View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <CabinetEmailBanner profile disabled={saving} />
        <View style={styles.form}>
          <Image
            source={require('../../../../assets/landing/hazard-stripe.svg')}
            style={styles.hazard}
            contentFit="cover"
          />
          <Text style={styles.title}>Профиль компании</Text>
          {fields}
          {feedback}
          {saveButton}
        </View>
        <View style={styles.account}>
          <ProfileSupportRow />
          <ProfileAccountDeletionRow />
        </View>
        <View style={styles.account}>
          {telegramButton}
          <Pressable style={styles.logout} onPress={() => setLogoutOpen(true)}>
            <Text style={styles.logoutText}>Выйти</Text>
          </Pressable>
        </View>
      </ScrollView>

      <AppModal
        visible={logoutOpen}
        dismissOnBackdrop
        animationType="fade"
        onRequestClose={closeLogout}
      >
            <Text
              style={styles.modalTitle}
            >
              Выйти из аккаунта?
            </Text>

            <Text
              style={
                styles.modalDescription
              }
            >
              Вам нужно будет снова войти
              по номеру телефона, чтобы
              продолжить откликаться на
              заявки.
            </Text>

            {logoutError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{logoutError}</Text> : null}

            <View
              style={styles.modalActions}
            >
              <Pressable
                style={
                  styles.modalCancel
                }
                disabled={loggingOut}
                onPress={closeLogout}
              >
                <Text>
                  Отмена
                </Text>
              </Pressable>

              <Pressable
                style={
                  styles.modalConfirm
                }
                disabled={loggingOut}
                onPress={() => void handleLogout()}
              >
                <Text
                  style={
                    styles.modalConfirmText
                  }
                >
                  Выйти
                </Text>
              </Pressable>
            </View>
      </AppModal>
    </>
  );
}

interface ProfileFieldProps {
  label: string;
  value: string;
  editable?: boolean;
  placeholder?: string;
  keyboardType?: 'email-address';
  accessory?: ReactNode;
  onChangeText?: (
    value: string
  ) => void;
}

function ProfileField({
  label,
  value,
  editable = true,
  placeholder,
  keyboardType,
  accessory,
  onChangeText,
}: ProfileFieldProps) {
  const showLabel = !placeholder || value.length > 0;
  return (
    <View style={styles.field}>
      <View style={styles.fieldControl}>
        {showLabel && <Text numberOfLines={1} style={styles.label}>{label}</Text>}
        <TextInput
          accessibilityLabel={label}
          value={value}
          editable={editable}
          placeholder={placeholder}
          placeholderTextColor="#808080"
          keyboardType={keyboardType}
          autoCapitalize={keyboardType === 'email-address' ? 'none' : undefined}
          autoComplete={keyboardType === 'email-address' ? 'email' : undefined}
          autoCorrect={keyboardType === 'email-address' ? false : undefined}
          textContentType={keyboardType === 'email-address' ? 'emailAddress' : undefined}
          onChangeText={onChangeText}
          style={[styles.input, !showLabel && styles.inputWithoutLabel, Boolean(accessory) && styles.inputWithAccessory]}
        />
      </View>
      {accessory ? <View style={styles.fieldAccessory}>{accessory}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  personalDataHeader: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  personalDataHeaderAndroid: { height: 64 },
  backButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  personalDataTitle: { flex: 1, marginRight: 48, color: '#191919', fontFamily: 'Roboto_500Medium', fontSize: 18, lineHeight: 24, textAlign: 'center', includeFontPadding: false },
  personalDataTitleAndroid: { marginRight: 0, textAlign: 'left' },
  personalDataContent: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 24 },
  personalDataCard: { backgroundColor: '#ffffff', borderRadius: 12, padding: 16, gap: 16 },
  personalDataActionBar: { minHeight: 80, borderTopWidth: 1, borderTopColor: '#c5c4bc', paddingHorizontal: 16, paddingVertical: 11.5 },
  personalDataSaveButton: { height: 56, borderRadius: 12 },
  navigationIcon: { width: 24, height: 24 },
  screen: {
    flex: 1,
    backgroundColor: '#f1f1f1',
  },

  content: {
    paddingTop: 21,
    paddingHorizontal: 16,
    paddingBottom: 32,

    gap: 32,
  },

  state: {
    flex: 1,

    padding: 24,

    justifyContent: 'center',
    alignItems: 'center',

    backgroundColor: '#f1f1f1',
  },

  stateText: {
    color: '#808080',
    fontFamily: 'Roboto_400Regular',
  },

  form: {
    position: 'relative',

    overflow: 'hidden',

    paddingTop: 24,
    paddingHorizontal: 16,
    paddingBottom: 16,

    gap: 16,

    borderRadius: 12,
    backgroundColor: '#ffffff',
  },

  hazard: {
    position: 'absolute',

    top: 0,
    left: 0,
    right: 0,

    height: 8,
  },

  title: {
    color: '#191919',

    fontFamily: 'Roboto_500Medium',
    fontSize: 20,
    lineHeight: 24,

    includeFontPadding: false,
  },

  field: {
    flexDirection: 'row',

    height: 48,

    overflow: 'hidden',

    borderRadius: 12,
    backgroundColor: '#f1f1f1',
  },
  fieldControl: { flex: 1, minWidth: 0 },
  fieldAccessory: { flexShrink: 1, alignSelf: 'center', paddingRight: 16 },
  emailGroup: { gap: 8 },

  label: {
    position: 'absolute',

    zIndex: 1,

    top: 6,
    left: 16,
    right: 4,

    color: '#808080',

    fontFamily: 'Roboto_400Regular',
    fontSize: 12,
    lineHeight: 16,

    includeFontPadding: false,
  },

  input: {
    width: '100%',
    height: 48,

    paddingTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 4,

    color: '#191919',

    fontFamily: 'Roboto_400Regular',
    fontSize: 16,

    includeFontPadding: false,
  },
  inputWithoutLabel: { paddingTop: 0, paddingBottom: 0, textAlignVertical: 'center' },
  inputWithAccessory: { paddingRight: 8 },

  error: {
    color: '#8a2f22',

    fontFamily: 'Roboto_400Regular',
    fontSize: 12,
  },

  saveButton: {
    width: '100%',
    height: 48,

    alignItems: 'center',
    justifyContent: 'center',

    borderRadius: 8,
    backgroundColor: '#000000',
  },

  saveText: {
    color: '#ffffff',

    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,

    includeFontPadding: false,
  },

  buttonPressed: {
    opacity: 0.8,
  },

  buttonDisabled: {
    opacity: 0.65,
  },

  account: {
    overflow: 'hidden',

    borderRadius: 12,
    backgroundColor: '#ffffff',
  },

  telegram: {
    minHeight: 72,

    padding: 16,

    justifyContent: 'center',
  },

  accountTitle: {
    color: '#191919',

    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
    lineHeight: 20,
  },

  accountSubtitle: {
    marginTop: 2,

    color: '#808080',

    fontFamily: 'Roboto_400Regular',
    fontSize: 10,
    lineHeight: 13,
  },

  logout: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },

  logoutText: {
    color: '#d83b2f',

    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
    lineHeight: 20,
  },

  modalTitle: {
    marginBottom: 8,

    color: '#191919',

    fontFamily: 'Roboto_500Medium',
    fontSize: 16,
    lineHeight: 20,
  },

  modalDescription: {
    marginBottom: 20,

    color: '#808080',

    fontFamily: 'Roboto_400Regular',
    fontSize: 12,
    lineHeight: 16,
  },

  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },

  modalCancel: {
    flex: 1,
    height: 48,

    alignItems: 'center',
    justifyContent: 'center',

    borderWidth: 1,
    borderColor: '#d9d9d9',
    borderRadius: 8,
  },

  modalConfirm: {
    flex: 1,
    height: 48,

    alignItems: 'center',
    justifyContent: 'center',

    borderRadius: 8,
    backgroundColor: '#e0533b',
  },

  modalConfirmText: {
    color: '#ffffff',

    fontFamily: 'Roboto_500Medium',
  },
});
