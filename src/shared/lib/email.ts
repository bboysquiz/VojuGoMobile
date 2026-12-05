export const INVALID_EMAIL_MESSAGE = 'Некорректный адрес электронной почты';

// Match the single-address email input used by the web registration form.
const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;

export function isValidEmail(email: string): boolean {
  return emailPattern.test(email);
}
