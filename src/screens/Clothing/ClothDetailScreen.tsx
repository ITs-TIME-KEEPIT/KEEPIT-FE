import { useState } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  Alert,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/RootNavigator';
import { serverClothesId, useServerClothing } from '../../api/clothing';
import { useClothingItems } from '../../state/clothingStore';
import { useRentalState } from '../../state/rentalStore';
import { COLORS } from '../../constants/colors';
import Badge from '../../components/common/Badge';
import CtaButton from '../../components/common/CtaButton';
import PhotoViewer from '../../components/rental/PhotoViewer';
import SquareImage from '../../components/common/SquareImage';
import SizeDiagram from '../../components/clothing/SizeDiagram';
import { COLORS as CLOTH_COLORS } from '../../constants/clothing';
import { formatDate } from '../../utils/formatDate';

type Props = NativeStackScreenProps<RootStackParamList, 'ClothDetail'>;
const measurementLabels = {
  원피스: ['총장', '어깨너비', '가슴단면', '허리단면'],
  상의: ['총장', '어깨너비', '가슴단면', '소매길이'],
  아우터: ['총장', '어깨너비', '가슴단면', '소매길이'],
  하의: ['총장', '허리단면', '엉덩이단면', '허벅지단면', '밑단단면'],
  잡화: [],
};

function Row({
  label,
  value,
  primary = false,
}: {
  label: string;
  value: string;
  primary?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text style={[styles.label, primary && styles.primary]}>{label}</Text>
      <Text style={[styles.value, primary && styles.primary]}>{value}</Text>
    </View>
  );
}

export default function ClothDetailScreen({ navigation, route }: Props) {
  const items = useClothingItems();
  const { currentUserId } = useRentalState();
  const remoteId = serverClothesId(route.params.clothId);
  const remote = useServerClothing(remoteId);
  const item = remoteId ? remote.item : items.find((cloth) => cloth.id === route.params.clothId);
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  const [viewer, setViewer] = useState<{ uris: (string | undefined)[]; index: number } | null>(
    null,
  );
  if (!item)
    return (
      <SafeAreaView style={styles.container}>
        {remoteId && (
          <Text style={styles.label}>
            {remote.detailError ? '옷 상세를 불러오지 못했어요.' : '옷 상세를 불러오는 중이에요.'}
          </Text>
        )}
        {remote.detailError && <CtaButton title="다시 시도" onPress={remote.retry} />}
        <CtaButton title="홈으로 돌아가기" onPress={() => navigation.goBack()} />
      </SafeAreaView>
    );
  const detail = item.detail;
  const isMine = item.ownerId === currentUserId;
  const photos = detail?.photos?.length
    ? detail.photos.map((photo) => photo.uri)
    : detail?.photoUris?.length
      ? detail.photoUris
      : item.imageUrl
        ? [item.imageUrl]
        : [undefined];
  const defectPhotos = detail?.defect?.photoUris;
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: 20 }}>
        <View style={{ height: width }}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(event) =>
              setPage(Math.round(event.nativeEvent.contentOffset.x / width))
            }
          >
            {photos.map((uri, index) => (
              <Pressable
                key={index}
                style={[styles.photo, { width, height: width }]}
                disabled={!uri}
                accessibilityRole="button"
                accessibilityLabel={`옷 사진 ${index + 1} 크게 보기`}
                onPress={() => setViewer({ uris: photos, index })}
              >
                {uri ? (
                  <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : (
                  <Text style={styles.caption}>옷 사진 (체크포인트 1단계, 앱 내 촬영)</Text>
                )}
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            style={styles.back}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="뒤로 가기"
          >
            <Image source={require('../../../assets/icons/chevron-left.png')} style={styles.icon} />
          </Pressable>
          <View style={styles.pagination}>
            <Text style={styles.paginationText}>
              {page + 1} / {photos.length}
            </Text>
          </View>
        </View>
        <Pressable
          style={styles.profile}
          accessibilityRole="button"
          disabled={!item.ownerId}
          accessibilityLabel="등록자 프로필"
          onPress={() => navigation.navigate('UserProfile', { userId: item.ownerId ?? '' })}
        >
          <View style={styles.avatar}>
            {detail?.ownerPhoto ? (
              <Image source={{ uri: detail.ownerPhoto }} style={styles.avatar} />
            ) : (
              <Text style={styles.avatarText}>{detail?.ownerName?.slice(0, 1) || 'Aa'}</Text>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName}>{detail?.ownerName ?? '등록자'}</Text>
            <Text style={styles.label}>{item.region}</Text>
          </View>
          <Image
            source={require('../../../assets/icons/chevron-right.png')}
            style={styles.smallIcon}
          />
        </Pressable>
        <View style={styles.body}>
          <View style={styles.heading}>
            <Text style={styles.title}>{item.title}</Text>
            <View style={styles.badges}>
              {item.laundryIncluded && <Badge label="세탁 포함" />}
              {item.shippingAvailable && <Badge label="택배 가능" tone="gray" />}
            </View>
          </View>
          <Text style={styles.label}>
            {item.category}
            {item.category !== '잡화' ? ` · ${item.sizeLabel ?? item.size}` : ''} ·{' '}
            {item.colorLabel ??
              item.colors
                .map((color) => CLOTH_COLORS.find((c) => c.key === color)?.label ?? color)
                .join(', ')}
            {detail?.postedLabel ? ` · ${detail.postedLabel}` : ''}
          </Text>
          {detail?.description && <Text style={styles.description}>{detail.description}</Text>}
          <View style={styles.rental}>
            <Text style={styles.sectionTitle}>대여 정보</Text>
            <Row label="대여료" value={`${item.price.toLocaleString('ko-KR')}원`} primary />
            {item.shippingAvailable && (
              <Row
                label="택배비"
                value={
                  detail?.shippingFee !== undefined
                    ? `${detail.shippingFee.toLocaleString('ko-KR')}원 (편도 · 택배 선택 시)`
                    : '-'
                }
              />
            )}
            <Row label="세탁" value={detail?.laundry ?? '-'} />
            <Row
              label="거래 방식"
              value={`직거래 (${item.region})${item.shippingAvailable ? ' · 택배 가능' : ''}`}
            />
            {detail?.unavailablePeriods ? (
              <Row
                label="등록자 지정 대여 불가 기간"
                value={
                  detail.unavailablePeriods
                    .map(({ startDate, endDate }) => startDate + ' ~ ' + endDate)
                    .join(', ') || '없음'
                }
              />
            ) : detail?.unavailablePeriod ? (
              <Row
                label="대여 불가능 기간"
                value={`${formatDate(new Date(detail.unavailablePeriod.start))} ~ ${formatDate(new Date(detail.unavailablePeriod.end))}`}
              />
            ) : (
              <Row
                label={detail?.region ? '대여 불가능 기간' : '대여 가능 기간'}
                value={detail?.region ? '없음' : (detail?.availablePeriod ?? '-')}
              />
            )}
            {remoteId && remote.schedule && (
              <>
                <Row
                  label="대여 상태"
                  value={remote.schedule.rentable ? '신청 가능' : '대여 중지'}
                />
                {remote.schedule.rentable && (
                  <>
                    <Row
                      label="일정 조회 범위"
                      value={remote.schedule.from + ' ~ ' + remote.schedule.to}
                    />
                    <Row label="최대 대여 기간" value={remote.schedule.maxRentalDays + '일'} />
                    <Row
                      label="직거래 불가 날짜"
                      value={
                        remote.schedule.directUnavailableDates.map(({ date }) => date).join(', ') ||
                        '없음'
                      }
                    />
                    {remote.schedule.deliveryAvailable && (
                      <Row
                        label="택배 불가 날짜"
                        value={
                          remote.schedule.deliveryUnavailableDates
                            .map(({ date }) => date)
                            .join(', ') || '없음'
                        }
                      />
                    )}
                  </>
                )}
              </>
            )}
            {remoteId && remote.scheduleError && (
              <Text accessibilityRole="button" onPress={remote.retry} style={styles.label}>
                대여 일정을 불러오지 못했어요. 눌러서 다시 시도
              </Text>
            )}
          </View>
          {item.category !== '잡화' && (
            <View style={styles.sizeCard}>
              <Text style={styles.sectionTitle}>사이즈</Text>
              <SizeDiagram category={item.category} measurements={detail?.measurements} />
              <Text style={styles.hint}>단면은 옷을 평평하게 놓고 잰 길이예요</Text>
              <Row label="표기 사이즈" value={item.sizeLabel ?? item.size} />
              {measurementLabels[item.category].map((label) => (
                <Row
                  key={label}
                  label={label}
                  value={
                    detail?.measurements?.[label] !== undefined
                      ? `${detail.measurements[label]} cm`
                      : '- cm'
                  }
                />
              ))}
            </View>
          )}
          <View style={styles.defect}>
            <View style={styles.row}>
              <Text style={styles.label}>하자 고지</Text>
              <Text style={[styles.value, detail?.defect ? styles.alert : undefined]}>
                {detail?.defect
                  ? detail.defect.count
                    ? '있음 · ' + detail.defect.count + '곳'
                    : '있음'
                  : detail
                    ? '없음'
                    : '-'}
              </Text>
            </View>
            {detail?.defect && (
              <>
                <Text style={styles.defectText}>{detail.defect.description}</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8 }}
                >
                  {(defectPhotos?.length
                    ? defectPhotos
                    : [undefined, undefined, undefined, undefined]
                  ).map((uri, index) => (
                    <Pressable
                      key={index}
                      disabled={!uri}
                      accessibilityRole="button"
                      accessibilityLabel={`하자 사진 ${index + 1} 크게 보기`}
                      onPress={() => {
                        if (defectPhotos) setViewer({ uris: defectPhotos, index });
                      }}
                    >
                      <SquareImage source={uri ? { uri } : undefined} />
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            )}
          </View>
          {detail?.views !== undefined && <Text style={styles.label}>조회 {detail.views}</Text>}
        </View>
      </ScrollView>
      {viewer && (
        <PhotoViewer uris={viewer.uris} startIndex={viewer.index} onClose={() => setViewer(null)} />
      )}
      <View style={[styles.footer, { paddingBottom: Math.max(bottom, 16) }]}>
        <CtaButton
          title={isMine ? '받은 신청 보기' : '대여 신청'}
          onPress={() =>
            isMine
              ? navigation.navigate('ReceivedRequests', { clothId: item.id })
              : item.hidden || item.deleted || remote.schedule?.rentable === false
                ? Alert.alert('대여 신청', '현재 대여할 수 없는 옷이에요.')
                : navigation.navigate('RentalRequest', { clothId: item.id })
          }
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.white },
  photo: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bgGray },
  caption: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 13,
    lineHeight: 18.85,
    color: COLORS.textSub,
  },
  back: { position: 'absolute', left: 8, top: 8, padding: 8 },
  icon: { width: 24, height: 24, tintColor: COLORS.text },
  smallIcon: { width: 20, height: 20, tintColor: COLORS.text },
  pagination: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.dim,
  },
  paginationText: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 12,
    lineHeight: 17.4,
    color: COLORS.white,
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.bgGray,
    minHeight: 74,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: 'Pretendard-Regular', fontSize: 13.2, color: COLORS.white },
  profileName: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 16,
    lineHeight: 23.2,
    color: COLORS.text,
  },
  body: { paddingHorizontal: 20, paddingVertical: 18, gap: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  title: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 20,
    lineHeight: 29,
    color: COLORS.text,
    flexShrink: 1,
  },
  badges: { flexDirection: 'row', gap: 4, flexWrap: 'wrap' },
  description: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 15,
    lineHeight: 21.75,
    color: COLORS.text,
  },
  rental: { paddingHorizontal: 4, paddingVertical: 16, gap: 16 },
  sectionTitle: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 15,
    lineHeight: 21.75,
    color: COLORS.text,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start' },
  label: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.textSub,
  },
  value: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.text,
    textAlign: 'right',
    flexShrink: 1,
  },
  primary: { color: COLORS.primary },
  sizeCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 16,
    gap: 10,
  },
  hint: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 13,
    lineHeight: 18.85,
    color: COLORS.textPlaceholder,
  },
  defect: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 16, gap: 10 },
  defectText: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.textPlaceholder,
  },
  alert: { color: COLORS.alert },
  footer: { borderTopWidth: 1, borderTopColor: COLORS.line, paddingHorizontal: 20, paddingTop: 12 },
});
