import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppModal } from '../../../components/app-modal';
import { isValidEmail } from '../../../shared/lib/email';
import { AuthCodeInput } from '../../auth/components/AuthCodeInput';
import { AuthInput } from '../../auth/components/AuthInput';
import { AuthSubmitButton } from '../../auth/components/AuthSubmitButton';
import { useCabinetEmail } from '../model/cabinet-email';

function EmailAction({ label, variant, disabled }: {
  label: string;
  variant: 'full' | 'compact' | 'outline';
  disabled?: boolean;
}) {
  const { verification } = useCabinetEmail();
  const unavailable = disabled || verification.busy || verification.locked;
  const sending = verification.operation === 'send' && !verification.step;

  return (
    <View style={styles.actionGroup}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy: sending, disabled: unavailable }}
        disabled={unavailable}
        onPress={verification.open}
        style={({ pressed }) => [
          styles.actionButton,
          variant !== 'full' && styles.compactButton,
          variant === 'outline' && styles.outlineButton,
          (unavailable || pressed) && styles.buttonMuted,
        ]}
      >
        <Text style={[styles.buttonText, variant === 'outline' && styles.outlineText]}>
          {sending ? 'Отправляем…' : label}
        </Text>
      </Pressable>
      {!verification.step && verification.error ? (
        <Text accessibilityRole="alert" style={styles.error}>{verification.error}</Text>
      ) : null}
      {!verification.step && verification.locked ? (
        <Text style={styles.description}>Повторите попытку через {verification.countdown}</Text>
      ) : null}
    </View>
  );
}

export function ProfileEmailVerifyButton({ disabled }: { disabled?: boolean }) {
  return <EmailAction label="Подтвердить почту" variant="outline" disabled={disabled} />;
}

export function CabinetEmailBanner({ profile = false, disabled, style }: {
  profile?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { verification } = useCabinetEmail();
  const { action } = verification;
  if (!action || (profile && action !== 'add')) return null;

  return (
    <View style={[styles.banner, !profile && styles.cabinetBanner, style]}>
      <Image
        source={profile
          ? require('../../../../assets/cabinet/profile-email-banner-background.svg')
          : require('../../../../assets/cabinet/email-banner-background.svg')}
        style={StyleSheet.absoluteFill}
        contentFit="fill"
        pointerEvents="none"
        accessible={false}
      />
      {profile ? (
        <View style={styles.bannerTitleGroup}>
          <Text style={styles.title}>Добавьте почту</Text>
          <Text style={styles.description}>
            Будем присылать статусы заказов, отчёты и важные уведомления. И поможем вернуть доступ, если забудете пароль
          </Text>
        </View>
      ) : (
        <Text style={styles.bannerMessage}>
          {action === 'add' ? 'Добавьте' : 'Подтвердите'} почту, чтобы получать статусы заказов, отчёты и важные уведомления
        </Text>
      )}
      <EmailAction
        label={action === 'add' ? 'Добавить почту' : 'Подтвердить почту'}
        variant={profile ? 'compact' : 'full'}
        disabled={disabled}
      />
    </View>
  );
}

export function CabinetEmailSheet() {
  const { verification: email } = useCabinetEmail();
  if (!email.step) return null;

  const codeStep = email.step === 'code';
  const title = codeStep ? 'Подтвердите почту' : email.step === 'add' ? 'Добавьте почту' : 'Изменить почту';
  return (
    <AppModal
      visible
      placement="bottom"
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      dismissOnBackdrop
      onRequestClose={email.close}
      panelStyle={styles.sheet}
      contentContainerStyle={styles.sheetContent}
    >
      <View style={styles.handle} />
      <View style={styles.sheetBody}>
        <View style={styles.bannerTitleGroup}>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          {codeStep ? (
            <View style={styles.sentTo}>
              <Text style={styles.description}>Отправили код на {email.sentTo}</Text>
              <Pressable accessibilityRole="button" disabled={email.busy} onPress={email.editAddress} hitSlop={6}>
                <Text style={styles.link}>Изменить почту</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.description}>
              {email.step === 'add' ? 'Отправим на неё код для подтверждения' : 'Отправим код на новый адрес'}
            </Text>
          )}
        </View>
        <View style={styles.controlPanel}>
          {codeStep ? (
            <>
              <AuthCodeInput appearance="recovery" value={email.code} onChange={email.changeCode}
                error={email.codeError} disabled={email.busy || email.locked} autoFocus />
              {email.seconds > 0 ? (
                <Text style={[styles.description, styles.centered]}>
                  {email.locked ? 'Повторите попытку через' : 'Получить новый код через'} {email.countdown}
                </Text>
              ) : (
                <Pressable accessibilityRole="button" disabled={email.busy} onPress={email.resend} hitSlop={6}>
                  <Text style={[styles.link, styles.centered]}>
                    {email.operation === 'send' ? 'Отправляем…' : 'Получить новый код'}
                  </Text>
                </Pressable>
              )}
            </>
          ) : (
            <AuthInput
              label="Электронная почта"
              appearance="recovery"
              value={email.address}
              onChangeText={email.changeAddress}
              error={email.addressError}
              editable={!email.busy}
              onBlur={email.validateAddress}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              autoFocus={email.step === 'change'}
              returnKeyType="done"
              onSubmitEditing={email.saveAddress}
              clearable
            />
          )}
        </View>
        {email.error ? <Text accessibilityRole="alert" style={styles.error}>{email.error}</Text> : null}
        <AuthSubmitButton
          label={codeStep ? 'Подтвердить' : 'Отправить код'}
          busy={email.operation === (codeStep ? 'confirm' : 'save')}
          disabled={email.busy || (codeStep ? email.locked : !isValidEmail(email.address.trim()))}
          onPress={codeStep ? email.confirm : email.saveAddress}
        />
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  banner: {
    padding: 16, gap: 16, borderRadius: 12, overflow: 'hidden', backgroundColor: '#f3f3f3',
  },
  cabinetBanner: { marginHorizontal: 16, marginTop: 20 },
  bannerTitleGroup: { gap: 8 },
  bannerMessage: { color: '#191919', fontFamily: 'Roboto_500Medium', fontSize: 14, lineHeight: 18 },
  title: { color: '#191919', fontFamily: 'Roboto_500Medium', fontSize: 16, lineHeight: 20 },
  description: { color: '#808080', fontFamily: 'Roboto_400Regular', fontSize: 14, lineHeight: 18, flexShrink: 1 },
  actionGroup: { gap: 6 },
  actionButton: { backgroundColor: '#000000', borderRadius: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, justifyContent: 'center', alignItems: 'center' },
  compactButton: { alignSelf: 'flex-start', minHeight: 40 },
  outlineButton: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#c5c4bc' },
  buttonText: { color: '#ffffff', fontFamily: 'Roboto_500Medium', fontSize: 14, lineHeight: 18, textAlign: 'center' },
  outlineText: { color: '#191919' },
  buttonMuted: { opacity: 0.6 },
  sheet: { backgroundColor: '#f1f1f1' },
  sheetContent: { padding: 16, paddingTop: 8, gap: 16 },
  sheetBody: { gap: 16 },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', backgroundColor: '#c5c4bc' },
  controlPanel: { padding: 16, borderRadius: 12, gap: 16, backgroundColor: '#ffffff' },
  sentTo: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 4 },
  centered: { textAlign: 'center' },
  link: { color: '#808080', fontFamily: 'Roboto_500Medium', fontSize: 14, lineHeight: 18 },
  error: { color: '#e0533b', fontFamily: 'Roboto_400Regular', fontSize: 14, lineHeight: 18 },
});
