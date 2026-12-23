import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { apiGet, apiPatch } from './client';
import { API_DEMO_MODE } from '../constants/demoMode';

type Profile = {
  userId: number;
  nickname: string;
  profileImageUrl: string | null;
  region?: { sigungu: string };
  clothesCount: number;
  inProgressRentalCount: number;
  completedRentalCount: number;
};
export type MyProfile = Profile & { phone: string };
export function profileFields(p: MyProfile) {
  return {
    name: p.nickname,
    phone: p.phone.replace(/^(010)([0-9]{4})([0-9]{4})$/, '$1-$2-$3'),
    photoUri: p.profileImageUrl ?? undefined,
    region: { district: p.region?.sigungu ?? '-' },
  };
}
export async function patchProfile(
  before: MyProfile,
  nickname: string,
  phone: string,
  image?: string,
) {
  const form = new FormData();
  const digits = phone.replace(/[^0-9]/g, '');
  if (!image && digits === before.phone && nickname.trim() === before.nickname) return before;
  if (nickname.trim() !== before.nickname) form.append('nickname', nickname.trim());
  if (digits !== before.phone) form.append('phone', digits);
  if (image)
    form.append('profileImage', {
      uri: image,
      type: 'image/jpeg',
      name: 'profile.jpg',
    } as unknown as Blob);
  return apiPatch<MyProfile>('/api/v1/users/me', form);
}
export function useMyProfile(enabled = true) {
  const [profile, setProfile] = useState<MyProfile>();
  const [failedAttempt, setFailedAttempt] = useState<number>();
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (API_DEMO_MODE || !enabled) return;
      let live = true;
      apiGet<MyProfile>('/api/v1/users/me').then(
        (data) => {
          if (live) {
            setProfile(data);
            setFailedAttempt(undefined);
          }
        },
        () => {
          if (live) setFailedAttempt(attempt);
        },
      );
      return () => {
        live = false;
      };
    }, [enabled, attempt]),
  );
  return { profile, error: failedAttempt === attempt, retry: () => setAttempt((n) => n + 1) };
}
