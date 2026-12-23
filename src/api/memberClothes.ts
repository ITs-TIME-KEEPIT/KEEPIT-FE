import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ApiError, apiGet } from './client';
import { toCard, type Card } from './clothing';

export type MemberTab = 'available' | 'unavailable';
type PublicProfile = {
  nickname: string;
  profileImageUrl?: string | null;
  region?: { sigungu: string };
  joinedAt: string;
  completedRentalCount: number;
  inProgressRentalCount: number;
  clothesCount: number;
};
type Page = {
  content: (Card & { inProgressRentals?: unknown[] })[];
  availableCount: number;
  unavailableCount: number;
  nextCursor?: number;
  hasNext: boolean;
};

export async function getPublicProfile(id: string) {
  const data = await apiGet<PublicProfile>('/api/v1/users/' + id);
  return {
    name: data.nickname,
    photoUri: data.profileImageUrl,
    region: { district: data.region?.sigungu ?? '-' },
    joinedMonth: data.joinedAt.slice(0, 7).replace('-', '.'),
    summary: `등록 ${data.clothesCount}벌 · 진행 중 ${data.inProgressRentalCount}건 · 완료 ${data.completedRentalCount}건`,
  };
}

export async function getMemberClothes(id: string, tab: MemberTab, cursor?: number) {
  const page = await apiGet<Page>('/api/v1/users/' + id + '/clothes', {
    tab: tab.toUpperCase(),
    size: 20,
    cursor,
  });
  if (
    page.hasNext &&
    (!page.content.length || !Number.isSafeInteger(page.nextCursor) || page.nextCursor === cursor)
  )
    throw new Error('다음 목록을 불러올 수 없어요.');
  return {
    available: page.availableCount,
    unavailable: page.unavailableCount,
    next: page.hasNext ? page.nextCursor : undefined,
    items: page.content.map((card) => ({
      ...toCard(card),
      ownerId: id,
      trading: !!card.inProgressRentals?.length,
    })),
  };
}

type MemberPage = Awaited<ReturnType<typeof getMemberClothes>>;
export function useMemberClothes(id: string, tab: MemberTab) {
  const remote = /^[1-9][0-9]*$/.test(id);
  const [profile, setProfile] = useState<{
    id: string;
    attempt: number;
    user?: Awaited<ReturnType<typeof getPublicProfile>>;
    error?: string;
  }>();
  const [page, setPage] = useState<MemberPage & { key: string }>();
  const [failure, setFailure] = useState<string>();
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, retry] = useState(0);
  const generation = useRef(0);
  const busy = useRef(false);
  const key = id + ':' + tab + ':' + attempt;
  const current = page?.key === key ? page : undefined;
  useFocusEffect(
    useCallback(() => {
      if (!remote) return;
      let alive = true;
      getPublicProfile(id).then(
        (user) => {
          if (alive) setProfile({ id, attempt, user });
        },
        (error) => {
          if (alive)
            setProfile({
              id,
              attempt,
              error:
                error instanceof ApiError && error.status === 404
                  ? '회원 정보를 찾을 수 없어요.'
                  : '프로필을 불러오지 못했어요.',
            });
        },
      );
      return () => {
        alive = false;
      };
    }, [id, remote, attempt]),
  );
  useFocusEffect(
    useCallback(() => {
      if (!remote) return;
      const version = ++generation.current;
      busy.current = true;
      setLoadingMore(false);
      setFailure(undefined);
      getMemberClothes(id, tab).then(
        (data) => {
          if (version === generation.current) {
            busy.current = false;
            setPage({ ...data, key });
          }
        },
        () => {
          if (version === generation.current) {
            busy.current = false;
            setFailure(key);
          }
        },
      );
      return () => {
        generation.current++;
      };
    }, [id, key, remote, tab]),
  );
  async function more() {
    if (busy.current || current?.next === undefined) return;
    const version = generation.current;
    busy.current = true;
    setLoadingMore(true);
    setFailure(undefined);
    try {
      const data = await getMemberClothes(id, tab, current.next);
      if (version !== generation.current) return;
      const seen = new Set(current.items.map((item) => item.id));
      setPage({
        ...data,
        key,
        items: [...current.items, ...data.items.filter((item) => !seen.has(item.id))],
      });
    } catch {
      if (version === generation.current) setFailure(key);
    } finally {
      if (version === generation.current) {
        busy.current = false;
        setLoadingMore(false);
      }
    }
  }
  return {
    remote,
    profile: profile?.id === id && profile.attempt === attempt ? profile : undefined,
    page: current,
    failed: failure === key,
    more,
    loadingMore,
    retry: () => retry((n) => n + 1),
  };
}
