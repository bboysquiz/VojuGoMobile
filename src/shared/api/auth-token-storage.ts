import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const REFRESH_TOKEN_KEY =
  'vojugo_refresh_token';
const OFFLINE_ACCOUNT_KEY = 'vojugo_offline_contractor';

let accessToken: string | null = null;
let authGeneration = 0;

export function getAuthGeneration() {
  return authGeneration;
}

export async function readOfflineAccount() {
  if (Platform.OS === 'web' || !await getRefreshToken()) return null;
  return SecureStore.getItemAsync(OFFLINE_ACCOUNT_KEY);
}

export async function cacheOfflineAccount(value: string) {
  if (Platform.OS !== 'web') await SecureStore.setItemAsync(OFFLINE_ACCOUNT_KEY, value);
}

export async function forgetOfflineAccount() {
  if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(OFFLINE_ACCOUNT_KEY);
}

export function getAccessToken() {
  return accessToken;
}

export function setAccessToken(
  token: string | null
) {
  accessToken = token;
}

export async function getRefreshToken() {
  if (Platform.OS === 'web') return null;
  return SecureStore.getItemAsync(
    REFRESH_TOKEN_KEY
  );
}

export async function saveAuthTokens(
  access: string,
  refresh: string,
  renewing = false,
) {
  if (!renewing) {
    authGeneration += 1;
    await forgetOfflineAccount();
  }
  accessToken = access;

  if (Platform.OS === 'web') return;

  await SecureStore.setItemAsync(
    REFRESH_TOKEN_KEY,
    refresh
  );
}

export async function clearAuthTokens() {
  authGeneration += 1;
  accessToken = null;

  if (Platform.OS === 'web') return;

  await Promise.all([
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    forgetOfflineAccount(),
  ]);
}
