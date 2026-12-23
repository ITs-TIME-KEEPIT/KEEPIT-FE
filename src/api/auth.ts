import { setMemberId } from '../state/rentalStore';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { apiPost, onUnauthorized, ApiError, setApiAccessToken } from './client';

type LoginResult = {
  status: 'PROFILE_REQUIRED' | 'AUTHENTICATED';
  userId: number;
  accessToken?: string;
  refreshToken?: string;
  signupToken?: string;
};

type Session = { userId: number; accessToken: string; refreshToken: string };
const SESSION_KEY = 'keepit.session';

let active: Session | undefined;
let generation = 0;
let refreshing: Promise<void> | undefined;
let expired = () => {};
export function onSessionExpired(fn: () => void) {
  expired = fn;
}
function activate(session?: Session, rotated = false) {
  active = session;
  setMemberId(session?.userId);
  setApiAccessToken(session?.accessToken, rotated);
}
let signupToken: string | undefined;

function isSession(value: unknown): value is Session {
  if (!value || typeof value !== 'object') return false;
  const session = value as Partial<Session>;
  return (
    Number.isSafeInteger(session.userId) &&
    typeof session.accessToken === 'string' &&
    !!session.accessToken &&
    typeof session.refreshToken === 'string' &&
    !!session.refreshToken
  );
}

// 토큰 교체와 로그아웃이 겹칠 때 저장 순서를 보장합니다.
let storage = Promise.resolve();
function persist(change: () => Promise<void>) {
  const task = storage.then(change);
  storage = task.catch(() => undefined);
  return task;
}
async function saveSession(result: LoginResult, rotated = false) {
  const { userId, accessToken, refreshToken } = result;
  const session = { userId, accessToken, refreshToken };
  if (result.status !== 'AUTHENTICATED' || !isSession(session)) {
    throw new Error('로그인 응답에서 세션을 확인할 수 없어요.');
  }
  const version = generation;
  await persist(() => SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session)));
  if (version !== generation) throw new Error('로그인 정보가 변경됐어요.');
  activate(session, rotated);
  signupToken = undefined;
}

export async function restoreSession() {
  if (Platform.OS === 'web') return false;
  const stored = await SecureStore.getItemAsync(SESSION_KEY);
  if (!stored) return false;
  const session: unknown = JSON.parse(stored);
  if (!isSession(session)) return false;
  activate(session);
  return true;
}

export async function clearSession() {
  generation++;
  refreshing = undefined;
  activate();
  signupToken = undefined;
  if (Platform.OS !== 'web') await persist(() => SecureStore.deleteItemAsync(SESSION_KEY));
}

export async function signInWithKakao() {
  const appKey = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
  if (Platform.OS === 'web' || !appKey) {
    throw new Error('카카오 로그인에 필요한 네이티브 앱 키와 모바일 개발 빌드를 확인해주세요.');
  }
  signupToken = undefined;
  const { initializeKakaoSDK } = await import('@react-native-kakao/core');
  await initializeKakaoSDK(appKey);
  const { login } = await import('@react-native-kakao/user');
  const token = await login();
  if (!token?.accessToken) throw new Error('카카오 인증 토큰을 받지 못했어요.');

  const result = await apiPost<LoginResult>(
    '/api/v1/auth/kakao/login',
    undefined,
    token.accessToken,
  );
  if (result?.status === 'PROFILE_REQUIRED' && result.signupToken) {
    signupToken = result.signupToken;
    return 'PROFILE_REQUIRED';
  }
  if (!result) throw new Error('로그인 응답을 확인할 수 없어요.');
  await saveSession(result);
  return 'AUTHENTICATED';
}

export type SignupConsent = { termsAgreed: boolean; privacyAgreed: boolean };

export async function registerProfile(
  nickname: string,
  phone: string,
  consent: SignupConsent | undefined,
  photoUri?: string,
) {
  if (!signupToken) throw new ApiError('카카오 로그인을 다시 진행해주세요.', 401);
  if (!consent?.termsAgreed || !consent.privacyAgreed) {
    throw new ApiError('필수 약관에 동의해주세요.', 400, 'AUTH_400_5');
  }
  const body = new FormData();
  body.append('termsAgreed', String(consent.termsAgreed));
  body.append('privacyAgreed', String(consent.privacyAgreed));
  body.append('nickname', nickname.trim());
  body.append('phone', phone.replace(/\D/g, ''));
  if (photoUri) {
    body.append('profileImage', {
      uri: photoUri,
      name: 'profile.jpg',
      type: 'image/jpeg',
    } as unknown as Blob);
  }
  const result = await apiPost<LoginResult>('/api/v1/users/profile', body, signupToken);
  await saveSession(result);
}

async function refresh(session: Session, version: number) {
  try {
    const result = await apiPost<LoginResult>(
      '/api/v1/auth/kakao/refresh',
      undefined,
      session.refreshToken,
    );
    if (version !== generation || active !== session) throw new Error('로그인 정보가 변경됐어요.');
    if (result.userId !== session.userId) throw new Error('회원 정보를 확인할 수 없어요.');
    await saveSession(result, true);
  } catch (error) {
    if (
      version === generation &&
      active === session &&
      error instanceof ApiError &&
      [400, 401, 403].includes(error.status)
    ) {
      try {
        await clearSession();
      } finally {
        expired();
      }
    }
    throw error;
  }
}
onUnauthorized(async () => {
  if (!active) throw new ApiError('다시 로그인해주세요.', 401);
  const version = generation;
  refreshing ??= refresh(active, version).finally(() => {
    if (version === generation) refreshing = undefined;
  });
  await refreshing;
});
export async function logout() {
  const token = active?.accessToken;
  try {
    if (token) await apiPost('/api/v1/auth/logout').catch(() => undefined);
  } finally {
    await clearSession();
    if (Platform.OS !== 'web')
      await import('@react-native-kakao/user').then((sdk) => sdk.logout()).catch(() => undefined);
  }
}
export const withdrawalCodes = [
  'NO_DESIRED_CLOTHES',
  'RENTAL_PROCESS_DIFFICULT',
  'USING_ANOTHER_SERVICE',
  'ETC',
] as const;
export async function withdrawMember(
  reasonCode?: (typeof withdrawalCodes)[number],
  detail?: string,
) {
  await apiPost(
    '/api/v1/auth/delete',
    reasonCode
      ? { reasonCode, reasonDetail: reasonCode === 'ETC' ? detail?.trim() : undefined }
      : {},
  );
  await clearSession();
}
