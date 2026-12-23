import { apiGet } from './client';

export const normalizeNickname = (value: string) => value.replace(/^ +| +$/g, '');

export async function checkNickname(nickname: string) {
  const result = await apiGet<{ available: boolean }>(
    '/api/v1/users/nickname/availability',
    { nickname: normalizeNickname(nickname) },
    { anonymous: true },
  );
  if (typeof result?.available !== 'boolean')
    throw new Error('닉네임 확인 결과가 올바르지 않아요.');
  return result.available;
}
