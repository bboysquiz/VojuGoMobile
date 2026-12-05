import { Image } from 'expo-image';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  confirmRegistrationCode,
  getSelf,
  resendRegistrationCode,
} from '../features/auth/api/auth.api';
import { AuthCodeInput } from '../features/auth/components/AuthCodeInput';
import { AuthSubmitButton } from '../features/auth/components/AuthSubmitButton';
import { useResponsiveLayout } from '../hooks/use-responsive-layout';
import { ApiError, isAbortError } from '../shared/api/http';
import { formatPhone, isValidPhone } from '../shared/lib/phone';

const RESEND_COOLDOWN_SECONDS = 60;

export default function VerifyPhoneScreen() {
  const router = useRouter();
  const { isLandscape } = useResponsiveLayout();
  const params = useLocalSearchParams<{ phone?: string; role?: string }>();
  const phone = typeof params.phone === 'string' ? params.phone : '';
  const role = params.role === 'contractor' ? 'contractor' : 'customer';
  const signupRoute = { pathname: '/signup', params: { role } } as const;

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [operation, setOperation] = useState<'confirm' | 'send' | null>(null);
  const [resendCooldown, setResendCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const [resendAt, setResendAt] = useState(() => Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
  const request = useRef<AbortController | null>(null);
  const busy = operation !== null;

  useEffect(() => {
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setResendCooldown(remaining);
      if (remaining === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendAt]);

  useEffect(() => () => request.current?.abort(), []);

  function startTimer(seconds = RESEND_COOLDOWN_SECONDS) {
    setResendCooldown(seconds);
    setResendAt(Date.now() + seconds * 1000);
  }

  function handleCodeChange(nextCode: string) {
    setCode(nextCode);
    setError('');
  }

  async function run(
    nextOperation: 'confirm' | 'send',
    task: (signal: AbortSignal) => Promise<void>,
  ) {
    if (request.current) return;
    const controller = new AbortController();
    const { signal } = controller;

    request.current = controller;
    setOperation(nextOperation);
    setError('');

    try {
      await task(signal);
    } catch (reason) {
      if (signal.aborted || isAbortError(reason)) return;
      if (nextOperation === 'send' && reason instanceof ApiError && reason.status === 429) {
        startTimer(reason.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS);
      }

      const fallback = nextOperation === 'send'
        ? 'Не удалось отправить код'
        : 'Не удалось завершить регистрацию';
      setError(reason instanceof Error ? reason.message : fallback);
    } finally {
      request.current = null;
      if (!signal.aborted) setOperation(null);
    }
  }

  function continueRegistration(completedCode?: string) {
    if (!confirmed && !/^\d{4}$/.test(completedCode ?? '')) return;

    void run('confirm', async (signal) => {
      if (!confirmed && completedCode) {
        await confirmRegistrationCode(completedCode, signal);
        if (signal.aborted) return;
        setConfirmed(true);
      }

      const user = await getSelf(signal);
      if (signal.aborted) return;
      if (user.status !== 'active') {
        throw new Error('Не удалось завершить регистрацию. Попробуйте снова.');
      }

      if (role === 'customer' && user.roles.includes('customer')) {
        router.replace('/cabinet/customer/new');
      } else if (user.roles.includes('contractor')) {
        router.replace('/cabinet/contractor');
      } else if (user.roles.includes('customer')) {
        router.replace('/cabinet/customer/new');
      } else {
        throw new Error('Для пользователя не назначена поддерживаемая роль');
      }
    });
  }

  function handleResend() {
    if (resendCooldown > 0 || confirmed) return;

    void run('send', async (signal) => {
      await resendRegistrationCode(signal);
      if (signal.aborted) return;
      setCode('');
      startTimer();
    });
  }

  const resendMinutes = Math.floor(resendCooldown / 60);
  const resendSeconds = String(resendCooldown % 60).padStart(2, '0');

  if (!isValidPhone(phone)) return <Redirect href={signupRoute} />;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={
          Platform.OS === 'ios'
            ? 'padding'
            : undefined
        }
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={
            false
          }
          contentContainerStyle={
            styles.scrollContent
          }
        >
          <View style={styles.card}>
            <View style={styles.hazard}>
              <Image
                source={require(
                  '../../assets/landing/hazard-stripe.svg'
                )}
                style={styles.hazardImage}
                contentFit="cover"
              />
            </View>

            <View style={[styles.body, isLandscape && styles.bodyLandscape]}>
              <Image
                source={require(
                  '../../assets/landing/logo_mobile.svg'
                )}
                style={styles.logo}
                contentFit="contain"
              />

              <View style={styles.header}>
                <Text style={styles.title}>
                  Введите код из смс
                </Text>

                <Text
                  style={styles.description}
                >
                  Отправили код на{' '}
                  {formatPhone(phone)}
                </Text>

                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => router.replace(signupRoute)}
                  hitSlop={8}
                >
                  <Text
                    style={
                      styles.changePhone
                    }
                  >
                    Изменить номер
                  </Text>
                </Pressable>
              </View>

              {confirmed ? (
                error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null
              ) : (
                <AuthCodeInput
                  value={code}
                  error={error}
                  disabled={busy}
                  onChange={handleCodeChange}
                  onComplete={continueRegistration}
                />
              )}

              {operation === 'confirm' ? (
                <ActivityIndicator accessibilityLabel="Проверяем код" color="#191919" />
              ) : confirmed ? (
                <AuthSubmitButton
                  label="Продолжить"
                  onPress={() => continueRegistration()}
                />
              ) : resendCooldown > 0 ? (
                <Text style={styles.timer}>
                  Получить новый код через {resendMinutes}:{resendSeconds}
                </Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ busy }}
                  disabled={busy}
                  onPress={handleResend}
                  style={({ pressed }) => [
                    styles.resendButton,
                    pressed &&
                      styles.resendButtonPressed,
                  ]}
                >
                  <Text
                    style={
                      styles.resendButtonText
                    }
                  >
                    {busy ? 'Отправляем…' : 'Получить новый код'}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f1f1f1',
  },

  keyboardContainer: {
    flex: 1,
  },

  scrollContent: {
    flexGrow: 1,

    justifyContent: 'center',

    paddingHorizontal: 16,
    paddingVertical: 16,

    backgroundColor: '#f1f1f1',
  },

  card: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',

    overflow: 'hidden',

    borderRadius: 14,
    backgroundColor: '#ffffff',
  },

  hazard: {
    width: '100%',
    height: 8,

    overflow: 'hidden',

    backgroundColor: '#000000',
  },

  hazardImage: {
    width: '100%',
    height: 8,
  },

  body: {
    width: '100%',
    minHeight: 348,

    alignItems: 'center',

    paddingTop: 40,
    paddingHorizontal: 16,
    paddingBottom: 40,

    gap: 32,
  },

  bodyLandscape: {
    minHeight: 0,
    paddingVertical: 20,
    gap: 16,
  },

  logo: {
    width: 86,
    height: 28,
  },

  header: {
    width: '100%',

    alignItems: 'center',
  },

  title: {
    color: '#191919',

    fontFamily: 'Roboto_500Medium',
    fontSize: 18,
    lineHeight: 22,

    textAlign: 'center',

    includeFontPadding: false,
  },

  description: {
    marginTop: 6,

    color: '#808080',

    fontFamily: 'Roboto_400Regular',
    fontSize: 13,
    lineHeight: 18,

    textAlign: 'center',

    includeFontPadding: false,
  },

  changePhone: {
    marginTop: 10,

    color: '#808080',

    fontFamily: 'Roboto_400Regular',
    fontSize: 12,
    lineHeight: 16,

    textAlign: 'center',

    includeFontPadding: false,
  },

  timer: {
    marginTop: 0,

    color: '#808080',

    fontFamily: 'Roboto_400Regular',
    fontSize: 12,
    lineHeight: 16,

    textAlign: 'center',

    includeFontPadding: false,
  },

  error: {
    color: '#cf3728',
    fontFamily: 'Roboto_400Regular',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },

  resendButton: {
    minWidth: 196,
    height: 48,

    alignItems: 'center',
    justifyContent: 'center',

    paddingHorizontal: 24,

    borderRadius: 12,
    backgroundColor: '#000000',
  },

  resendButtonPressed: {
    opacity: 0.8,
  },

  resendButtonText: {
    color: '#ffffff',

    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,

    includeFontPadding: false,
  },
});
