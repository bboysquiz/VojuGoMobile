import { useEffect, useRef, useState } from 'react';
import { ApiError, isAbortError } from '../../../shared/api/http';
import { INVALID_EMAIL_MESSAGE, isValidEmail } from '../../../shared/lib/email';
import type { SelfResponse } from '../../auth/api/auth.api';
import { confirmProfileEmail, sendProfileEmailCode, updateProfile } from '../api/profile.api';

const RESEND_SECONDS = 60;
const ATTEMPT_COOLDOWN_SECONDS = 30 * 60;

type Step = 'add' | 'change' | 'code';
type Operation = 'send' | 'confirm' | 'save';
type Cooldown = { email: string; expiresAt: number; remaining: number; locked: boolean };

export function useEmailVerification(
  user: SelfResponse | null,
  onProfileChange: (user: SelfResponse) => void,
  onVerified: () => void,
) {
  const savedEmail = user?.email?.trim() ?? '';
  const action = !user ? null : !savedEmail ? 'add' : user.email_confirmed === false ? 'verify' : null;
  const [step, setStep] = useState<Step | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [address, setAddress] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [addressError, setAddressError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState<Cooldown | null>(null);
  const request = useRef<AbortController | null>(null);

  const deadline = cooldown?.expiresAt;
  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setCooldown((current) => current?.expiresAt === deadline ? { ...current, remaining } : current);
      if (!remaining) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline]);

  useEffect(() => () => request.current?.abort(), []);

  const seconds = cooldown?.email === savedEmail ? cooldown.remaining : 0;
  const locked = seconds > 0 && cooldown?.locked === true;
  const countdown = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  function startCooldown(email: string, remaining: number, lock = false) {
    setCooldown({ email, expiresAt: Date.now() + remaining * 1000, remaining, locked: lock });
  }

  async function run(
    nextOperation: Operation,
    task: (pending: { signal: AbortSignal; email: string }) => Promise<void>,
  ) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setOperation(nextOperation);
    setError('');
    const pending = { signal: controller.signal, email: savedEmail };
    try {
      await task(pending);
    } catch (reason) {
      if (pending.signal.aborted || isAbortError(reason)) return;
      if (reason instanceof ApiError && reason.status === 429) {
        startCooldown(pending.email, reason.retryAfterSeconds ?? ATTEMPT_COOLDOWN_SECONDS, true);
        setError('Слишком много попыток. Попробуйте позже.');
      } else if (nextOperation === 'confirm' && reason instanceof ApiError && reason.status === 400) {
        setCodeError('Код неверный или истёк. Проверьте код или запросите новый.');
      } else {
        const fallback = nextOperation === 'confirm'
          ? 'Не удалось подтвердить почту. Попробуйте ещё раз.'
          : 'Не удалось отправить код. Попробуйте ещё раз.';
        setError(reason instanceof Error && /[а-яё]/i.test(reason.message) ? reason.message : fallback);
      }
    } finally {
      request.current = null;
      if (!pending.signal.aborted) setOperation(null);
    }
  }

  async function send(email: string, signal: AbortSignal) {
    await sendProfileEmailCode(signal);
    if (signal.aborted) return;
    setSentTo(email);
    setCode('');
    setCodeError('');
    startCooldown(email, RESEND_SECONDS);
    setStep('code');
  }

  function open() {
    if (step || request.current || locked) return;
    if (action === 'add') {
      setAddress('');
      setAddressError('');
      setError('');
      setStep('add');
    } else if (action === 'verify') {
      if (sentTo === savedEmail && seconds > 0) setStep('code');
      else void run('send', ({ signal }) => send(savedEmail, signal));
    }
  }

  function close() {
    if (request.current) return;
    setStep(null);
    setCode('');
    setCodeError('');
    setError('');
  }

  function editAddress() {
    if (step !== 'code' || request.current) return;
    setAddress(savedEmail);
    setAddressError('');
    setError('');
    setStep('change');
  }

  function saveAddress() {
    if ((step !== 'add' && step !== 'change') || request.current) return;
    const nextEmail = address.trim();
    if (!isValidEmail(nextEmail)) {
      setAddressError(nextEmail ? INVALID_EMAIL_MESSAGE : 'Введите адрес электронной почты');
      return;
    }
    if (nextEmail === savedEmail && locked) {
      setError('Слишком много попыток. Попробуйте позже.');
      return;
    }
    if (nextEmail === savedEmail && sentTo === savedEmail && seconds > 0) {
      setStep('code');
      return;
    }
    void run('save', async (pending) => {
      if (nextEmail !== savedEmail) {
        const profile = await updateProfile({ email: nextEmail }, pending.signal);
        if (pending.signal.aborted) return;
        if (!profile.email) throw new Error('Не удалось сохранить новый адрес почты.');
        pending.email = profile.email;
        onProfileChange(profile);
        setAddress(profile.email);
      }
      await send(pending.email, pending.signal);
    });
  }

  function resend() {
    if (step !== 'code' || seconds > 0 || !savedEmail || sentTo !== savedEmail) return;
    void run('send', ({ signal }) => send(savedEmail, signal));
  }

  function confirm() {
    if (step !== 'code' || locked || request.current || !savedEmail || sentTo !== savedEmail) return;
    if (!/^\d{4}$/.test(code)) {
      setCodeError('Введите четыре цифры из письма');
      return;
    }
    setCodeError('');
    void run('confirm', async ({ signal }) => {
      const profile = await confirmProfileEmail(code, signal);
      if (signal.aborted) return;
      if (profile.email_confirmed !== true || profile.email !== savedEmail) {
        throw new Error('Сервер не подтвердил этот адрес. Попробуйте ещё раз.');
      }
      onProfileChange(profile);
      setStep(null);
      setCode('');
      onVerified();
    });
  }

  return {
    action, step, operation, busy: operation !== null, address, sentTo, code,
    addressError, codeError, error, seconds, countdown, locked,
    open, close, editAddress, saveAddress, resend, confirm,
    changeAddress(value: string) {
      setAddress(value);
      setAddressError('');
      setError('');
    },
    validateAddress() {
      const nextEmail = address.trim();
      if (nextEmail && !isValidEmail(nextEmail)) setAddressError(INVALID_EMAIL_MESSAGE);
    },
    changeCode(value: string) {
      setCode(value);
      setCodeError('');
    },
  };
}
