import React, { useEffect, useRef, useState } from 'react';
import { Alert, View, Text, ScrollView, StyleSheet } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/RootNavigator';

import { COLORS } from '../../constants/colors';
import { DEMO_IDS } from '../../mocks/demoScenario';
import { useClothingItems } from '../../state/clothingStore';
import { createRental } from '../../state/rentalStore';
import { serverClothesId, useServerClothing } from '../../api/clothing';
import { getRentalQuote, requestServerRental, type RentalQuote } from '../../api/rentalRequest';
import { formatDate } from '../../utils/formatDate';
import { parseDay } from '../../utils/tradeStage';

import Header from '../../components/common/Header';
import CheckInputField from '../../components/common/CheckInputField';
import CheckOnInputField from '../../components/common/CheckOnInputField';
import CtaButton from '../../components/common/CtaButton';
import CtaDisabledButton from '../../components/common/CtaDisabledButton';
import ItemSummary from '../../components/rental/ItemSummary';
import InfoRow from '../../components/rental/InfoRow';
import HolidayShippingPopup from '../../components/rental/HolidayShippingPopup';

type Props = NativeStackScreenProps<RootStackParamList, 'RentalConfirm'>;

export default function RentalConfirmScreen({ navigation, route }: Props) {
  const { clothId, start, end, method } = route.params;
  const local = useClothingItems().find((item) => item.id === clothId);
  const serverId = serverClothesId(clothId);
  const remote = useServerClothing(serverId, false);
  const cloth = serverId ? remote.item : local;
  const [quote, setQuote] = useState<RentalQuote>();
  const [quoteError, setQuoteError] = useState('');
  const [holidayConfirmed, setHolidayConfirmed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (!serverId) return;
    let active = true;
    getRentalQuote(serverId, { start, end, method }).then(
      (result) => {
        if (active) setQuote(result);
      },
      (error: unknown) => {
        if (active)
          setQuoteError(error instanceof Error ? error.message : '비용을 확인할 수 없어요.');
      },
    );
    return () => {
      active = false;
    };
  }, [serverId, start, end, method, attempt]);

  // laundryIncluded = 등록자가 세탁(대여료 포함). 아니면 빌린 사람이 세탁 후 반납
  const laundryByRenter = quote ? quote.laundryBy === 'BORROWER' : !cloth?.laundryIncluded;
  const laundryWho = laundryByRenter ? '빌린 사람' : '등록자';
  const rules = [
    '옷을 수선하거나 변형하지 않을게요',
    '돌려주는 날까지 반납할게요',
    `세탁 방법(${laundryWho} 세탁)을 확인했어요`,
  ];
  const [agreed, setAgreed] = useState(rules.map(() => false));
  const allAgreed = agreed.every(Boolean);

  // 전체 동의는 하위 항목에서 계산 -> 하위 3개가 모두 체크되면 자동 체크, 하나라도 풀리면 자동 해제
  const toggleAll = () => {
    setAgreed(rules.map(() => !allAgreed));
    // Figma: 전체 동의를 누르면 신청하기 버튼 쪽으로 내려감
    if (!allAgreed) scrollRef.current?.scrollToEnd();
  };
  const toggle = (index: number) => setAgreed((prev) => prev.map((v, i) => (i === index ? !v : v)));

  if (!cloth || cloth.hidden || cloth.deleted) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Header type="back" title="신청 확인" onPressLeft={() => navigation.goBack()} />
        <Text style={styles.empty}>
          {serverId && !remote.detailError && !cloth
            ? '옷 정보를 불러오는 중이에요.'
            : '대여 가능한 옷 정보를 찾을 수 없어요.'}
        </Text>
        {remote.detailError && <CtaButton title="다시 시도" onPress={remote.retry} />}
      </SafeAreaView>
    );
  }

  const isDirect = method === '직거래';
  const holiday = quote?.holidayDeliveryNotice;
  const shippingFee = quote
    ? (quote.deliveryFee ?? undefined)
    : isDirect
      ? 0
      : cloth.detail?.shippingFee;
  const rentalFee = quote?.rentalFee ?? cloth.price;
  const total = quote?.totalFee ?? rentalFee + (shippingFee ?? 0);
  const ready = !serverId || !!quote;
  const laundryMethod = quote
    ? quote.laundryMethod === 'DRY_CLEAN'
      ? '드라이클리닝'
      : '등록자와 협의'
    : undefined;

  const submit = async () => {
    if (!allAgreed || !ready || submitting.current) return;
    if (serverId) {
      submitting.current = true;
      setPending(true);
      try {
        const rentalId = await requestServerRental(serverId, { start, end, method }, allAgreed);
        navigation.replace('RentalComplete', { rentalId });
      } catch (error) {
        submitting.current = false;
        setPending(false);
        Alert.alert('대여 신청', error instanceof Error ? error.message : '신청에 실패했어요.');
      }
      return;
    }
    // shortcut: 등록자 정보가 없는 기존 더미 옷은 시연 등록자(수빈) 옷으로 처리, API 연동 시 옷 응답의 등록자 사용
    createRental({
      clothId: cloth.id,
      ownerId: cloth.ownerId ?? DEMO_IDS.owner,
      start,
      end,
      method,
    });
    navigation.navigate('RentalComplete');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header type="back" title="신청 확인" onPressLeft={() => navigation.goBack()} />

      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        <ItemSummary
          title={cloth.title}
          price={cloth.price}
          ownerNickname={cloth.detail?.ownerName ?? '등록자'}
          region={cloth.region}
        />

        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>신청 내용</Text>
          <View style={styles.rows}>
            <InfoRow
              label="기간"
              value={`${formatDate(new Date(start))} ~ ${formatDate(new Date(end))}`}
            />
            <InfoRow label="거래 방식" value={isDirect ? `직거래 · ${cloth.region}` : '택배'} />
            <InfoRow
              label="세탁"
              value={laundryByRenter ? '빌린 사람이 세탁해서 돌려줘요' : '등록자가 세탁해요'}
            />
            {quote ? (
              <InfoRow label="대여 일수" value={quote.rentalDays + '일'} />
            ) : (
              !serverId && (
                <InfoRow label="대여 가능 기간" value={cloth.detail?.availablePeriod ?? '-'} />
              )
            )}
          </View>
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>예상 비용</Text>
          <View style={styles.divider} />
          {!ready ? (
            quoteError ? (
              <>
                <Text style={styles.empty}>{quoteError}</Text>
                <CtaButton
                  title="비용 다시 확인"
                  onPress={() => {
                    setQuoteError('');
                    setAttempt((value) => value + 1);
                  }}
                />
              </>
            ) : (
              <Text style={styles.empty}>서버에서 비용을 확인하는 중이에요.</Text>
            )
          ) : (
            <View style={styles.rows}>
              <InfoRow label="대여료" value={`${rentalFee.toLocaleString('ko-KR')}원`} />
              <InfoRow
                label="택배비"
                value={
                  isDirect
                    ? '0원 (직거래)'
                    : shippingFee !== undefined
                      ? `${shippingFee.toLocaleString('ko-KR')}원 (편도)`
                      : '-'
                }
              />
              <InfoRow label="세탁" value={laundryByRenter ? '직접 세탁' : '등록자 세탁'} />
              {laundryMethod && <InfoRow label="세탁 방법" value={laundryMethod} />}
              {quote?.returnDeliveryPaidByBorrower && (
                <InfoRow label="반납 택배비" value="빌린 사람 부담 · 총액 미포함" />
              )}
              <InfoRow
                label="총 예상 비용"
                value={`${total.toLocaleString('ko-KR')}원`}
                highlight
              />
            </View>
          )}
        </View>

        <View style={styles.agreeSection}>
          <Text style={styles.agreeTitle}>이용 규칙 동의</Text>

          <View style={styles.agreeBox}>
            {allAgreed ? (
              <CheckOnInputField label="전체 동의" onPress={toggleAll} />
            ) : (
              <CheckInputField label="전체 동의" onPress={toggleAll} />
            )}

            <View style={styles.agreeDivider} />

            {rules.map((rule, index) =>
              agreed[index] ? (
                <CheckOnInputField key={rule} label={rule} onPress={() => toggle(index)} />
              ) : (
                <CheckInputField key={rule} label={rule} onPress={() => toggle(index)} />
              ),
            )}
          </View>
        </View>
      </ScrollView>

      <View style={styles.bottomCta}>
        {allAgreed && ready && !pending ? (
          <CtaButton title="신청하기" onPress={submit} />
        ) : (
          <CtaDisabledButton title={pending ? '신청 중…' : '신청하기'} />
        )}
      </View>

      {holiday && (
        <HolidayShippingPopup
          visible={!holidayConfirmed}
          holiday={{
            name: holiday.name,
            start: new Date(parseDay(holiday.startDate)),
            end: new Date(parseDay(holiday.endDate)),
            shippingDeadline: holiday.deliveryCutoffDate
              ? new Date(parseDay(holiday.deliveryCutoffDate))
              : null,
          }}
          arrivalDate={new Date(parseDay(holiday.expectedArrivalDate))}
          onConfirm={() => setHolidayConfirmed(true)}
          onSwitchToDirect={() => {
            // 직거래 비용을 새로 받을 때까지 신청을 막습니다
            setQuote(undefined);
            navigation.setParams({ method: '직거래' });
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },

  empty: {
    padding: 20,
    fontFamily: 'Pretendard-Regular',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  scrollView: {
    flex: 1,
  },

  body: {
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 20,
    gap: 24,
  },

  infoBox: {
    paddingVertical: 16,
    paddingHorizontal: 4,
    gap: 20,
  },

  infoTitle: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: 0,
    color: COLORS.text,
    includeFontPadding: false,
  },

  divider: {
    height: 1,
    backgroundColor: COLORS.bgLight,
  },

  rows: {
    gap: 16,
  },

  agreeSection: {
    gap: 20,
  },

  agreeTitle: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: 0,
    color: COLORS.text,
    includeFontPadding: false,
  },

  agreeBox: {
    padding: 15,
    gap: 14,
    borderWidth: 1,
    borderColor: COLORS.bgGray,
    borderRadius: 8,
  },

  agreeDivider: {
    height: 1,
    backgroundColor: COLORS.bgGray,
  },

  bottomCta: {
    width: '100%',
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 32,
    backgroundColor: COLORS.white,
  },
});
