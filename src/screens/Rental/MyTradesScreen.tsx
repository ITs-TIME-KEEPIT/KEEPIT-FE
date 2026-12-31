import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Image, Pressable, FlatList, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';

import type { MainTabScreenProps } from '../../navigation/RootNavigator';

import { COLORS } from '../../constants/colors';
import { useClothingItems } from '../../state/clothingStore';
import { useRentalState } from '../../state/rentalStore';
import { formatMonthDay } from '../../utils/formatDate';
import { STATUS_STAGE, TRADE_METHOD, stageBadge } from '../../utils/tradeStage';
import { loadMyTrades, readMyTrades, type MyTrades } from '../../state/myTradesCache';
import { getMoreRentals } from '../../api/rental';
import type { MyRentalRole } from '../../types/rental';

import Badge from '../../components/common/Badge';
import Keepee from '../../components/common/Keepee';
import SecondaryButton from '../../components/common/SecondaryButton';
import SquareImage from '../../components/common/SquareImage';

const TABS = ['빌린 옷', '빌려준 옷'] as const;

type Card = {
  key: string;
  imageUrl?: string;
  badge: ReturnType<typeof stageBadge>;
  title: string;
  meta: string;
  onPress: () => void;
};

// 'YYYY-MM-DD'를 기기 시간대 자정으로 읽습니다
const day = (date: string) => new Date(`${date}T00:00:00`);

/* MYP-601 내 거래: 빌린 옷 / 빌려준 옷 */
export default function MyTradesScreen(props: MainTabScreenProps<'MyTrades'>) {
  const { currentUserId, rentals } = useRentalState();
  return (
    <AccountTrades key={currentUserId} {...props} currentUserId={currentUserId} rentals={rentals} />
  );
}

function AccountTrades({
  navigation,
  route,
  currentUserId,
  rentals,
}: MainTabScreenProps<'MyTrades'> &
  Pick<ReturnType<typeof useRentalState>, 'currentUserId' | 'rentals'>) {
  const { bottom } = useSafeAreaInsets();
  const clothes = useClothingItems();
  const [tab, setTab] = useState<(typeof TABS)[number]>(route.params?.tab ?? '빌린 옷');

  const lending = tab === '빌려준 옷';
  const list = rentals.filter(
    (rental) => (lending ? rental.ownerId : rental.borrowerId) === currentUserId,
  );

  // shortcut: 서버 거래를 mock 거래 위에 함께 보여 줍니다, 로그인 연동 후 mock 제거
  // 화면에 들어올 때 두 탭을 함께 불러와 보관하고, 탭을 바꿀 때는 보관한 값을 씁니다
  const role = lending ? 'OWNER' : 'BORROWER';
  const [trades, setTrades] = useState<MyTrades>();
  const [error, setError] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const [paging, setPaging] = useState<Partial<Record<MyRentalRole, 'loading' | 'failed'>>>({});
  const generation = useRef(0);
  const reloading = useRef(false);
  const inFlight = useRef(new Set<MyRentalRole>());
  const dragged = useRef<MyRentalRole | null>(null);
  const page = trades?.[role];
  const loading = !trades && !error;

  useEffect(() => {
    void readMyTrades(currentUserId).then((cached) => {
      if (cached) setTrades((latest) => latest ?? cached);
    });
  }, [currentUserId]);

  const load = useCallback(async () => {
    if (reloading.current) return;
    reloading.current = true;
    generation.current++;
    dragged.current = null;
    inFlight.current.clear();
    setPaging({});
    try {
      const result = await loadMyTrades(currentUserId);
      setTrades(result);
      setError(undefined);
    } catch (failure) {
      // 실패해도 이미 불러온 목록은 유지합니다
      setError((failure as Error).message);
    } finally {
      reloading.current = false;
      setRefreshing(false);
    }
  }, [currentUserId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function refresh() {
    setRefreshing(true);
    return load();
  }

  async function loadMore() {
    if (!page?.hasNext || reloading.current || inFlight.current.has(role)) return;
    const version = generation.current;
    inFlight.current.add(role);
    setPaging((old) => ({ ...old, [role]: 'loading' }));
    try {
      const next = await getMoreRentals(role, page);
      if (version !== generation.current) return;
      setTrades((old) => (old?.[role] === page ? { ...old, [role]: next } : old));
      setPaging((old) => ({ ...old, [role]: undefined }));
    } catch {
      if (version === generation.current) setPaging((old) => ({ ...old, [role]: 'failed' }));
    } finally {
      if (version === generation.current) inFlight.current.delete(role);
    }
  }

  const cards: Card[] = [
    ...(page?.content ?? []).map((item) => ({
      key: `server-${item.rentalId}`,
      imageUrl: item.thumbnailUrl ?? undefined,
      badge: stageBadge(
        { stage: STATUS_STAGE[item.status], createdAt: new Date(item.requestedAt).getTime() },
        lending,
      ),
      title: item.clothingTitle,
      meta: `${formatMonthDay(day(item.startDate))} ~ ${formatMonthDay(day(item.endDate))} · ${item.regionName} · ${TRADE_METHOD[item.tradeMethod]}`,
      // 서버 거래는 상태와 상관없이 거래 상세에서 수락, 거절, 진행을 처리합니다
      onPress: () => navigation.navigate('TradeDetail', { rentalId: String(item.rentalId) }),
    })),
    ...list.map((rental) => {
      const cloth = clothes.find((item) => item.id === rental.clothId);
      return {
        key: rental.id,
        imageUrl: cloth?.imageUrl,
        badge: stageBadge(rental, lending),
        title: cloth?.title ?? '-',
        meta: `${formatMonthDay(new Date(rental.start))} ~ ${formatMonthDay(new Date(rental.end))} · ${cloth?.region ?? '-'} · ${rental.method}`,
        // 등록자가 아직 응답하지 않은 신청은 신청 상세(수락·거절)로, 끝난 거래는 완료 화면으로, 나머지는 거래 상세로
        onPress: () =>
          lending && rental.stage === 'requested'
            ? navigation.navigate('ReceivedRequestDetail', { rentalId: rental.id })
            : navigation.navigate(rental.stage === 'completed' ? 'TradeComplete' : 'TradeDetail', {
                rentalId: rental.id,
              }),
      };
    }),
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.titleBar}>
        <Text style={styles.title}>내 거래</Text>
      </View>

      <View style={styles.tabs}>
        {TABS.map((item) => (
          <Pressable
            key={item}
            onPress={() => {
              dragged.current = null;
              setTab(item);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === item }}
            style={[styles.tab, tab === item && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === item && styles.tabTextActive]}>{item}</Text>
          </Pressable>
        ))}
      </View>

      {loading && <Text style={styles.empty}>거래를 불러오고 있어요</Text>}
      {!!error && <Text style={styles.empty}>서버 거래를 불러오지 못했어요. {error}</Text>}

      {/* key: 탭마다 맨 위에서 시작합니다 */}
      <FlatList
        key={role}
        data={cards}
        refreshing={refreshing}
        onRefresh={refresh}
        onScrollBeginDrag={() => {
          dragged.current = role;
        }}
        onEndReachedThreshold={0.3}
        onEndReached={() => {
          // 탭 전환으로 FlatList가 다시 생성될 때는 요청하지 않습니다.
          if (dragged.current === role && !paging[role]) {
            dragged.current = null;
            void loadMore();
          }
        }}
        ListFooterComponent={
          page?.hasNext ? (
            <Pressable
              accessibilityRole="button"
              disabled={paging[role] === 'loading'}
              onPress={loadMore}
            >
              <Text style={styles.more}>
                {paging[role] === 'loading'
                  ? '불러오는 중…'
                  : paging[role] === 'failed'
                    ? '불러오기 실패 · 다시 시도'
                    : '거래 더 보기'}
              </Text>
            </Pressable>
          ) : undefined
        }
        keyExtractor={(card) => card.key}
        contentContainerStyle={{ paddingBottom: 110 + bottom }}
        ListEmptyComponent={
          loading || error ? undefined : (
            <View style={styles.emptyBox}>
              <Keepee motion="idle" style={styles.character} />
              <Text style={styles.emptyTitle}>아직 {tab}이 없어요</Text>
              <Text style={styles.emptySub}>
                {lending
                  ? '입지 않는 옷을 올리고 첫 거래를 시작해 보세요'
                  : '마음에 드는 옷을 찾아 첫 대여를 시작해 보세요'}
              </Text>
              <SecondaryButton
                title={lending ? '옷 올리기' : '옷 둘러보기'}
                onPress={() =>
                  lending ? navigation.navigate('ClothRegister') : navigation.navigate('Home')
                }
                style={styles.emptyButton}
              />
            </View>
          )
        }
        renderItem={({ item: card }) => (
          <Pressable onPress={card.onPress} accessibilityRole="button" style={styles.card}>
            <SquareImage size={80} source={card.imageUrl ? { uri: card.imageUrl } : undefined} />
            <View style={styles.cardTexts}>
              <Badge label={card.badge.label} tone={card.badge.tone} />
              <Text style={styles.cardTitle} numberOfLines={1}>
                {card.title}
              </Text>
              <Text style={styles.cardMeta} numberOfLines={1}>
                {card.meta}
              </Text>
            </View>
            <Image
              source={require('../../../assets/icons/chevron-right.png')}
              style={styles.chevron}
              resizeMode="contain"
            />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },

  titleBar: {
    height: 56,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },

  title: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 20,
    lineHeight: 29,
    letterSpacing: 0,
    color: COLORS.text,
    includeFontPadding: false,
  },

  tabs: {
    flexDirection: 'row',
    paddingTop: 8,
  },

  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  tabActive: {
    borderBottomWidth: 2,
    borderBottomColor: COLORS.text,
  },

  tabText: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 15,
    lineHeight: 21.75,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  tabTextActive: {
    fontFamily: 'Pretendard-SemiBold',
    color: COLORS.text,
  },

  more: { textAlign: 'center', color: COLORS.textSub, paddingVertical: 16 },
  empty: {
    paddingVertical: 60,
    textAlign: 'center',
    fontFamily: 'Pretendard-Regular',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  // 홈 결과 없음과 같은 배치
  emptyBox: {
    alignItems: 'center',
    gap: 8,
    paddingTop: 144,
    paddingHorizontal: 20,
  },

  character: {
    width: 90,
    height: 98,
    marginBottom: 12,
  },

  emptyTitle: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 16,
    lineHeight: 23.2,
    color: COLORS.text,
    includeFontPadding: false,
  },

  emptySub: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  emptyButton: {
    alignSelf: 'center',
    marginTop: 9,
  },

  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },

  cardTexts: {
    flex: 1,
    gap: 4,
  },

  cardTitle: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 15,
    lineHeight: 21.75,
    color: COLORS.text,
    includeFontPadding: false,
  },

  cardMeta: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 13,
    lineHeight: 18.85,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  chevron: {
    width: 24,
    height: 24,
    tintColor: COLORS.text,
  },
});
