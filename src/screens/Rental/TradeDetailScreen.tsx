import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Alert, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';

import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/RootNavigator';

import {
  acceptRentalRequest,
  advanceRental,
  cancellationMode,
  cancelRentalRequest,
  getRentalDetail,
  rejectRentalRequest,
} from '../../api/rental';
import { RequestSummary } from './ReceivedRequestDetailScreen';
import { CompletionView } from './TradeCompleteScreen';
import { useServerClothing } from '../../api/clothing';
import { COLORS } from '../../constants/colors';
import { useClothingItems } from '../../state/clothingStore';
import {
  cancelRental,
  completeRental,
  findDemoUser,
  hoursLeft,
  markLaundryNoticeSeen,
  useRentalState,
} from '../../state/rentalStore';
import type {
  CheckpointStage,
  RejectReason,
  Rental,
  RentalDetailResponse,
} from '../../types/rental';
import { formatDate, formatDday } from '../../utils/formatDate';
import { hoursUntil, isServerRentalId, STAGE_STEP, toRental } from '../../utils/tradeStage';
import { canReportRental } from '../../api/reports';

import Header from '../../components/common/Header';
import TradeStepper from '../../components/common/TradeStepper';
import CtaButton from '../../components/common/CtaButton';
import DefaultButton from '../../components/common/DefaultButton';
import { nextPhotoCheckpoint } from '../../state/tradePhotoStore';
import CancelReasonSheet from '../../components/rental/CancelReasonSheet';
import InfoNote from '../../components/rental/InfoNote';
import InfoRow from '../../components/rental/InfoRow';
import ItemSummary from '../../components/rental/ItemSummary';
import LaundryNoticePopup from '../../components/rental/LaundryNoticePopup';
import PersonRow from '../../components/rental/PersonRow';
import RejectReasonSheet, { REJECT_REASONS } from '../../components/rental/RejectReasonSheet';

type Props = NativeStackScreenProps<RootStackParamList, 'TradeDetail'>;

const PHOTO_BUTTONS = {
  handoff: '전달 전 사진 찍기',
  receipt: '수령 확인 사진 찍기',
  return: '반납 사진 찍기',
} as const;

const TODO = '다음에 할 일';
const WAITING = '진행 중';

// 공통 촬영 진입과 같은 단계·역할을 사용합니다.
function nextAction(
  rental: Rental,
  isOwner: boolean,
  borrowerWashes: boolean,
): { label?: string; dday?: string; title: string; desc: string } {
  switch (rental.stage) {
    case 'requested':
      return isOwner
        ? {
            label: TODO,
            title: '신청을 확인하고 응답해주세요',
            desc: `${hoursLeft(rental)}시간 안에 수락하거나 거절해주세요.`,
          }
        : {
            label: WAITING,
            title: '등록자의 수락을 기다리고 있어요',
            desc: '수락되면 서로의 연락처가 공개돼요.',
          };
    case 'accepted':
      return isOwner
        ? {
            label: TODO,
            title: '상대방에게 연락해서 거래를 진행해주세요',
            desc: `${rental.method === '직거래' ? '직거래 장소와 시간은' : '택배 주소와 보내는 날은'} 연락해서 정해주세요. 번호는 거래 완료 7일 뒤에 숨겨져요.`,
          }
        : {
            label: WAITING,
            title: '등록자가 옷 상태를 찍고 건네줄 거예요',
            desc: '등록자가 전달 전 사진을 올리면 알림으로 알려드려요. 옷을 받으면 바로 수령 사진을 찍어주세요.',
          };
    case 'handed-over':
      return isOwner
        ? {
            label: WAITING,
            title: '빌린 사람이 받은 옷 상태를 확인하고 있어요',
            desc: '빌린 사람이 수령 사진을 올리면 알림으로 알려드려요.',
          }
        : {
            label: TODO,
            title: '받은 옷 상태를 바로 찍어주세요',
            desc: '수령 사진이 있어야 원래 있던 손상으로 청구되지 않아요.',
          };
    case 'received': {
      const due = formatDate(new Date(rental.end));
      const dday = formatDday(new Date(rental.end));
      return isOwner
        ? {
            label: WAITING,
            dday,
            title: `${due}에 돌려받아요`,
            desc: `빌린 사람이 ${borrowerWashes ? '세탁 후 ' : ''}반납 사진을 올리면 알림으로 알려드려요. 옷을 받으면 사진을 비교하고 거래를 완료해주세요.`,
          }
        : {
            label: TODO,
            dday,
            title: `${due}까지 돌려주세요`,
            desc: borrowerWashes
              ? '빌린 사람이 세탁해서 돌려주는 옷이에요. 세탁 후 사진이 꼭 필요해요.'
              : '돌려주기 전 옷 상태를 사진으로 남겨주세요.',
          };
    }
    case 'returned':
      if (!isOwner)
        return {
          label: WAITING,
          title: '등록자가 돌려받은 옷을 확인하고 있어요',
          desc: '등록자가 완료를 누르면 거래가 끝나요. 문제가 접수되면 운영자가 4단계 사진을 보고 확인해요.',
        };
      return rental.photosReviewed
        ? {
            label: TODO,
            title: '옷에 이상이 없으면 거래 완료를 진행해 주세요.',
            desc: '비교 사진을 다시 보고 싶다면 다시 보기 버튼을 눌러주세요.',
          }
        : {
            label: TODO,
            title: '돌려받은 옷을 꼼꼼히 비교 후 확인해주세요',
            desc: '반납된 옷에 이상이 있다면 문제 신고를 눌러주세요. 운영자가 사진을 보고 확인해요.',
          };
    case 'completed':
      return { title: '거래가 끝났어요', desc: '' };
    case 'rejected':
      return { title: '거절된 신청이에요', desc: rental.rejectReason ?? '' };
    case 'cancelled':
      return { title: '취소된 거래예요', desc: rental.cancelReason ?? '' };
  }
}

type Action = ReturnType<typeof nextAction>;

function DefectNote({ defect, isOwner }: { defect: string; isOwner: boolean }) {
  const prefix = isOwner ? '등록 때 고지한 하자' : '등록 때 고지된 하자';
  const hint = isOwner
    ? '빌린 사람에게도 같은 내용이 보여요'
    : '그 밖의 하자가 보이면 수령 사진과 함께 신고해주세요';
  return (
    <View style={styles.defectNote}>
      <InfoNote text={prefix + ': ' + defect + '. ' + hint} />
    </View>
  );
}

function NextActionView({ action }: { action: Action }) {
  return (
    <View style={styles.nextAction}>
      {!!action.label && <Text style={styles.nextLabel}>{action.label}</Text>}
      <Text style={styles.nextTitle}>
        {!!action.dday && <Text style={styles.dday}>{action.dday} </Text>}
        {action.title}
      </Text>
      {!!action.desc && <Text style={styles.nextDesc}>{action.desc}</Text>}
    </View>
  );
}

// shortcut: 숫자 id는 서버 거래로 보고 mock 화면과 따로 그립니다, 전체 API 연동 후 mock 제거하며 합칩니다
export default function TradeDetailScreen(props: Props) {
  return isServerRentalId(props.route.params.rentalId) ? (
    <ServerTradeDetail key={props.route.params.rentalId} {...props} />
  ) : (
    <LocalTradeDetail {...props} />
  );
}

// 전달·수령·반납은 서버가 단계 사진을 먼저 요구해서 촬영 화면으로 보냅니다 (사진 등록 후 촬영 화면이 단계를 처리)
const PHOTO_STAGES = { HANDOVER: 'handoff', RECEIVE: 'receipt', RETURN: 'return' } as const;

const REJECT_CODES: RejectReason[] = ['OWNER_USE', 'BAD_CONDITION', 'TOO_FAR'];

const confirm = (title: string, message: string, ok: string, onOk: () => void) =>
  Alert.alert(title, message, [
    { text: '닫기', style: 'cancel' },
    { text: ok, onPress: onOk },
  ]);

const openSms = (number: string) =>
  Linking.openURL(`sms:${number}`).catch(() =>
    Alert.alert('연결할 수 없어요', '이 기기에서는 문자를 열 수 없어요.'),
  );

function SmsButton({ phone }: { phone: string }) {
  return (
    <Pressable
      onPress={() => openSms(phone)}
      accessibilityRole="button"
      style={styles.contactButton}
    >
      <Text style={styles.contactButtonText}>문자하기</Text>
    </Pressable>
  );
}

function useTradeRequest(setReload: React.Dispatch<React.SetStateAction<number>>) {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  // 실패해도 화면은 그대로 두고 서버 메시지를 알려 줍니다
  const run = async (request: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await request();
      setReload((value) => value + 1);
    } catch (error) {
      Alert.alert(
        '처리하지 못했어요',
        error instanceof Error ? error.message : '다시 시도해주세요.',
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { busy, run };
}

/* 서버 거래 상세. 내 차례인 단계의 버튼만 보여 주고, 처리 후 다시 불러옵니다 */
function ServerTradeDetail({ navigation, route }: Props) {
  const rentalId = Number(route.params.rentalId);
  const [state, setState] = useState<{ data?: RentalDetailResponse; error?: string }>({});
  const { item: cloth } = useServerClothing(state.data?.clothingId.toString(), false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [seenNotice, setSeenNotice] = useState<number>();
  const [reload, setReload] = useState(0);
  const { busy, run } = useTradeRequest(setReload);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  // 촬영 화면에서 단계를 처리하고 돌아오면 다시 불러옵니다
  const focused = useIsFocused();

  useEffect(() => {
    if (!focused) return;
    let alive = true;
    getRentalDetail(rentalId)
      .then((data) => alive && setState({ data }))
      .catch((error: Error) => alive && setState({ error: error.message }));
    return () => {
      alive = false;
    };
  }, [rentalId, reload, focused]);

  const header = <Header type="back" title="거래 상세" onPressLeft={() => navigation.goBack()} />;
  const { data, error } = state;

  if (!data) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        {header}
        <Text style={styles.empty}>{error ?? '거래를 불러오고 있어요.'}</Text>
      </SafeAreaView>
    );
  }

  const rental: Rental = {
    ...toRental(data, String(data.ownerId)),
    rejectReason:
      data.rejectReason === 'ETC'
        ? data.rejectReasonDetail
        : data.rejectReason && REJECT_REASONS[REJECT_CODES.indexOf(data.rejectReason)],
    cancelReason: data.cancelReason,
    photosReviewed: route.params.photosReviewed,
  };
  const isOwner = data.viewerRole === 'OWNER';
  const borrowerWashes = data.laundryBy === 'BORROWER';
  // 문구는 기존 것을 쓰고, 누구 차례인지는 서버의 nextActionBy를 따릅니다
  const action: Action = {
    ...nextAction(rental, isOwner, borrowerWashes),
    label:
      data.nextAction === 'NONE'
        ? undefined
        : data.nextActionBy === data.viewerRole
          ? TODO
          : WAITING,
  };

  const myTurn = data.nextAction !== 'NONE' && data.nextActionBy === data.viewerRole;
  const photoStage = data.nextAction in PHOTO_STAGES ? (data.nextAction as CheckpointStage) : null;

  const accept = () =>
    confirm('신청을 수락할까요?', '기간이 겹치는 다른 신청은 자동으로 무효돼요.', '수락', () =>
      run(async () => {
        const { invalidatedRentalIds } = await acceptRentalRequest(rentalId);
        if (invalidatedRentalIds.length > 0)
          Alert.alert(
            '신청을 수락했어요',
            `기간이 겹친 신청 ${invalidatedRentalIds.length}건은 무효 처리됐어요.`,
          );
      }),
    );

  const reject = (text: string) => {
    setRejectOpen(false);
    const index = REJECT_REASONS.indexOf(text as (typeof REJECT_REASONS)[number]);
    run(async () => {
      await rejectRentalRequest(
        rentalId,
        index >= 0 && index < REJECT_CODES.length
          ? { reason: REJECT_CODES[index] }
          : { reason: 'ETC', reasonDetail: text },
      );
      // Figma: 거절하면 받은 신청 목록으로 이동 (목록에 있던 옷 필터는 유지)
      navigation.popTo('ReceivedRequests', undefined, { merge: true });
    });
  };

  const item = {
    title: data.clothingTitle,
    price: data.rentalFee,
    imageUrl: cloth?.imageUrl,
    region: cloth?.region ?? '',
  };
  const defect = cloth?.detail?.defect?.description;
  if (data.status === 'COMPLETED') {
    return (
      <CompletionView
        rental={rental}
        cloth={item}
        isOwner={isOwner}
        partnerName={isOwner ? data.borrowerNickname : data.ownerNickname}
        hiddenAt={data.phoneHiddenAt}
        close={() =>
          navigation.reset({
            index: 0,
            routes: [
              {
                name: 'Main',
                params: { screen: 'MyTrades', params: { tab: isOwner ? '빌려준 옷' : '빌린 옷' } },
              },
            ],
          })
        }
      />
    );
  }
  if (isOwner && data.status === 'REQUESTED' && myTurn && data.nextAction === 'WAIT_RESPONSE') {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Header type="back" title="신청 상세" onPressLeft={() => navigation.goBack()} />
        <RequestSummary
          rental={rental}
          cloth={item}
          name={data.borrowerNickname}
          imageUrl={data.counterpartProfileImageUrl ?? undefined}
          hours={hoursUntil(data.expiresAt)}
          borrowerWashes={borrowerWashes}
          onProfile={() => navigation.navigate('UserProfile', { userId: rental.borrowerId })}
        />
        <View
          style={[styles.bottomCta, styles.compactFooter]}
          pointerEvents={busy ? 'none' : 'auto'}
        >
          <CtaButton title="수락하기" onPress={accept} />
          <View style={styles.secondary}>
            <DefaultButton title="거절하기" onPress={() => setRejectOpen(true)} />
          </View>
        </View>
        <RejectReasonSheet
          visible={rejectOpen}
          onReject={reject}
          onClose={() => setRejectOpen(false)}
        />
      </SafeAreaView>
    );
  }
  const goPhoto = () => {
    if (photoStage)
      navigation.navigate('TradePhoto', {
        rentalId: route.params.rentalId,
        stage: photoStage,
        ownerWashes: !borrowerWashes,
      });
  };
  const phone = data.counterpartPhone;
  const laundryDue = borrowerWashes && seenNotice !== rentalId;
  const receiptDue = focused && !isOwner && data.status === 'RECEIVED' && laundryDue;
  const confirmLaundry = () => {
    setSeenNotice(rentalId);
    setHandoffOpen(false);
    if (handoffOpen) goPhoto();
  };
  const cancelMode = cancellationMode(data);
  const reportable = canReportRental(data.status, data.viewerRole);
  const ownerReview = isOwner && myTurn && data.nextAction === 'COMPLETE';
  const compare = {
    title: rental.photosReviewed ? '사진 다시 보기' : '사진 비교하기',
    onPress: () =>
      navigation.navigate('TradePhotoCompare', { rentalId: route.params.rentalId, ownerReview }),
  };
  const showCompare =
    data.status === 'RETURNED' &&
    reportable &&
    (!isOwner || (ownerReview && !rental.photosReviewed));
  const primary = showCompare
    ? compare
    : !myTurn
      ? null
      : photoStage
        ? {
            title: PHOTO_BUTTONS[PHOTO_STAGES[photoStage]],
            onPress: () =>
              photoStage === 'HANDOVER' && laundryDue ? setHandoffOpen(true) : goPhoto(),
          }
        : data.nextAction === 'COMPLETE'
          ? {
              title: '거래 완료',
              onPress: () =>
                confirm(
                  '돌려받은 옷을 확인했나요?',
                  '거래 완료 후에는 되돌릴 수 없어요.',
                  '거래 완료',
                  () => run(() => advanceRental(rentalId, 'complete')),
                ),
            }
          : null;
  const secondary =
    ownerReview && rental.photosReviewed
      ? compare
      : cancelMode === 'request'
        ? {
            title: '신청 취소',
            onPress: () =>
              confirm('신청을 취소할까요?', '등록자에게 보낸 신청이 사라져요.', '신청 취소', () =>
                run(() => cancelRentalRequest(data)),
              ),
          }
        : cancelMode === 'trade'
          ? { title: '거래 취소', onPress: () => setCancelOpen(true) }
          : data.status === 'HANDED_OVER' && data.viewerRole === 'BORROWER' && reportable
            ? {
                title: '문제 신고',
                onPress: () =>
                  navigation.navigate('TradeReport', { rentalId: route.params.rentalId }),
              }
            : null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {header}

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.top}>
          <ItemSummary
            {...item}
            ownerNickname={data.ownerNickname}
            meta={`${formatDate(new Date(rental.start))} ~ ${formatDate(new Date(rental.end))} · ${rental.method}`}
            divider={false}
          />
          <TradeStepper current={STAGE_STEP[rental.stage]} />
        </View>

        <View style={[styles.line, rental.stage === 'accepted' && styles.deliveryLine]} />

        <NextActionView action={action} />

        {rental.stage === 'handed-over' && !!defect && (
          <DefectNote defect={defect} isOwner={isOwner} />
        )}
        {rental.stage === 'received' && (
          <View style={styles.returnInfo}>
            <InfoRow label="돌려받는 날" value={formatDate(new Date(rental.end))} highlight />
            <InfoRow
              label="세탁"
              value={borrowerWashes ? '빌린 사람이 세탁해서 돌려줘요' : '등록자가 세탁해요'}
            />
            <InfoRow
              label="반납 방법"
              value={[rental.method, item.region].filter(Boolean).join(' · ')}
            />
          </View>
        )}

        {(data.status === 'ACCEPTED' || (data.status === 'HANDED_OVER' && !isOwner)) && (
          <View style={[styles.contact, rental.stage === 'accepted' && styles.deliveryContact]}>
            <PersonRow
              name={isOwner ? data.borrowerNickname : data.ownerNickname}
              // 번호는 공개 기간에만, 하이픈 없이 내려옵니다
              sub={
                data.counterpartPhone?.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1-$2-$3') ??
                (isOwner ? '대여자' : '등록자')
              }
              imageUrl={data.counterpartProfileImageUrl ?? undefined}
              right={data.counterpartPhone && <SmsButton phone={data.counterpartPhone} />}
            />
          </View>
        )}
      </ScrollView>

      {(primary || secondary) && (
        <View
          style={[
            styles.bottomCta,
            secondary && rental.stage !== 'handed-over' && styles.compactFooter,
            rental.stage === 'received' && styles.returnFooter,
          ]}
          pointerEvents={busy ? 'none' : 'auto'}
        >
          {primary && <CtaButton title={primary.title} onPress={primary.onPress} />}
          {secondary && (
            <View style={styles.secondary}>
              <DefaultButton title={secondary.title} onPress={secondary.onPress} />
            </View>
          )}
        </View>
      )}

      {(handoffOpen || receiptDue) && (
        <LaundryNoticePopup
          notice={handoffOpen ? 'handoff' : 'receipt'}
          dueDate={formatDate(new Date(rental.end))}
          method={data.laundryMethod}
          onConfirm={confirmLaundry}
          onClose={handoffOpen ? () => setHandoffOpen(false) : confirmLaundry}
          onPressSms={phone ? () => openSms(phone) : undefined}
        />
      )}

      <CancelReasonSheet
        visible={cancelOpen && cancelMode === 'trade' && !busy}
        onCancel={(reason) => {
          setCancelOpen(false);
          run(() => cancelRentalRequest(data, reason));
        }}
        onClose={() => setCancelOpen(false)}
      />
    </SafeAreaView>
  );
}

/* 거래 상세 뼈대 (mock) */
function LocalTradeDetail({ navigation, route }: Props) {
  const { currentUserId, rentals } = useRentalState();
  const clothes = useClothingItems();
  // 촬영 화면 아래에 깔려 있을 때 팝업(Modal)이 위로 뜨지 않게 합니다.
  const focused = useIsFocused();
  const [handoffNoticeOpen, setHandoffNoticeOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const rental = rentals.find((item) => item.id === route.params.rentalId);
  const cloth = clothes.find((item) => item.id === rental?.clothId);

  if (!rental || !cloth) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Header type="back" title="거래 상세" onPressLeft={() => navigation.goBack()} />
        <Text style={styles.empty}>거래를 찾을 수 없어요.</Text>
      </SafeAreaView>
    );
  }

  const isOwner = rental.ownerId === currentUserId;
  const partnerId = isOwner ? rental.borrowerId : rental.ownerId;
  const partner = findDemoUser(partnerId);
  const phone = partner?.phone;
  // 수락 후에만 서로 번호 공개
  const contactOpen = rental.stage === 'accepted' || (rental.stage === 'handed-over' && !isOwner);
  const borrowerWashes = !cloth.laundryIncluded;
  const action = nextAction(rental, isOwner, borrowerWashes);
  const checkpoint = nextPhotoCheckpoint(rental, currentUserId);
  const seen = rental.laundryNoticeSeen ?? [];
  const defect = cloth.detail?.defect?.description;
  const showReturnInfo = rental.stage === 'received';
  const reviewing = isOwner && rental.stage === 'returned';

  const receiptNoticeDue =
    rental.stage === 'received' && !isOwner && borrowerWashes && !seen.includes('receipt');
  const notice = !focused
    ? null
    : handoffNoticeOpen
      ? 'handoff'
      : receiptNoticeDue
        ? 'receipt'
        : null;

  const goPhoto = () => navigation.navigate('TradePhoto', { rentalId: rental.id });
  const goCompare = () => navigation.navigate('TradePhotoCompare', { rentalId: rental.id });

  const pressPhoto = () => {
    if (checkpoint === 'handoff' && borrowerWashes && !seen.includes('handoff'))
      setHandoffNoticeOpen(true);
    else goPhoto();
  };

  const confirmNotice = () => {
    if (!notice) return;
    markLaundryNoticeSeen(rental.id, notice);
    if (notice === 'handoff') {
      setHandoffNoticeOpen(false);
      goPhoto();
    }
  };

  const cancel = (reason?: string) => {
    try {
      cancelRental(rental.id, reason);
      setCancelOpen(false);
    } catch (error) {
      Alert.alert('거래 취소', error instanceof Error ? error.message : '다시 시도해주세요.');
    }
  };

  const confirmCancelRequest = () =>
    Alert.alert('신청을 취소할까요?', '등록자에게 보낸 신청이 사라져요.', [
      { text: '닫기', style: 'cancel' },
      { text: '신청 취소', style: 'destructive', onPress: () => cancel() },
    ]);

  const goReport = () => navigation.navigate('TradeReport', { rentalId: rental.id });

  const complete = () => {
    try {
      completeRental(rental.id);
      navigation.replace('TradeComplete', { rentalId: rental.id });
    } catch (error) {
      Alert.alert('거래 완료', error instanceof Error ? error.message : '다시 시도해주세요.');
    }
  };

  // 현재 계정과 단계에서 가능한 동작만 연결합니다. 상대 차례면 주요 버튼이 없습니다.
  const primary = checkpoint
    ? { title: PHOTO_BUTTONS[checkpoint], onPress: pressPhoto }
    : reviewing && rental.photosReviewed
      ? { title: '거래 완료', onPress: complete }
      : rental.stage === 'returned'
        ? { title: '사진 비교하기', onPress: goCompare }
        : null;
  const secondary =
    rental.stage === 'accepted'
      ? { title: '거래 취소', onPress: () => setCancelOpen(true) }
      : rental.stage === 'requested' && !isOwner
        ? { title: '신청 취소', onPress: confirmCancelRequest }
        : rental.stage === 'handed-over' && !isOwner
          ? { title: '문제 신고', onPress: goReport }
          : reviewing && rental.photosReviewed
            ? { title: '사진 다시 보기', onPress: goCompare }
            : null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header type="back" title="거래 상세" onPressLeft={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.top}>
          <ItemSummary
            title={cloth.title}
            price={cloth.price}
            ownerNickname=""
            region={cloth.region}
            imageUrl={cloth.imageUrl}
            meta={`${formatDate(new Date(rental.start))} ~ ${formatDate(new Date(rental.end))} · ${rental.method}`}
            divider={false}
          />
          <TradeStepper current={STAGE_STEP[rental.stage]} />
        </View>

        <View style={[styles.line, rental.stage === 'accepted' && styles.deliveryLine]} />

        <NextActionView action={action} />

        {rental.stage === 'handed-over' && !!defect && (
          <DefectNote defect={defect} isOwner={isOwner} />
        )}

        {!!rental.report && (
          <InfoNote text="문제 신고가 접수됐어요. 운영자가 1~4단계 사진을 비교해서 확인하고 양쪽에 결과를 알려드려요" />
        )}

        {showReturnInfo && (
          <View style={styles.returnInfo}>
            <InfoRow label="돌려받는 날" value={formatDate(new Date(rental.end))} highlight />
            <InfoRow
              label="세탁"
              value={borrowerWashes ? '빌린 사람이 세탁해서 돌려줘요' : '등록자가 세탁해요'}
            />
            <InfoRow label="반납 방법" value={`${rental.method} · ${cloth.region}`} />
          </View>
        )}

        {contactOpen && (
          <View style={[styles.contact, rental.stage === 'accepted' && styles.deliveryContact]}>
            <PersonRow
              name={partner?.name ?? (isOwner ? '대여자' : '등록자')}
              sub={phone ?? '-'}
              right={phone && <SmsButton phone={phone} />}
            />
          </View>
        )}
      </ScrollView>

      {(primary || secondary) && (
        <View
          style={[
            styles.bottomCta,
            secondary && rental.stage !== 'handed-over' && styles.compactFooter,
            rental.stage === 'received' && styles.returnFooter,
          ]}
        >
          {primary && <CtaButton title={primary.title} onPress={primary.onPress} />}
          {secondary && (
            <View style={styles.secondary}>
              <DefaultButton title={secondary.title} onPress={secondary.onPress} />
            </View>
          )}
        </View>
      )}

      <CancelReasonSheet
        visible={cancelOpen}
        onCancel={cancel}
        onClose={() => setCancelOpen(false)}
      />

      {notice && (
        <LaundryNoticePopup
          notice={notice}
          dueDate={formatDate(new Date(rental.end))}
          onConfirm={confirmNotice}
          onPressSms={phone ? () => openSms(phone) : undefined}
          onClose={notice === 'handoff' ? () => setHandoffNoticeOpen(false) : confirmNotice}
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

  body: {
    padding: 20,
    gap: 20,
  },

  empty: {
    padding: 20,
    fontFamily: 'Pretendard-Regular',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  top: {
    gap: 20,
  },

  line: {
    height: 1,
    backgroundColor: COLORS.line,
  },

  nextAction: {
    paddingVertical: 10,
    paddingHorizontal: 4,
    gap: 8,
  },

  nextLabel: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 15,
    lineHeight: 21.75,
    color: COLORS.primary,
    includeFontPadding: false,
  },

  nextTitle: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 18,
    lineHeight: 26.1,
    color: COLORS.text,
    includeFontPadding: false,
  },

  dday: {
    color: COLORS.primary,
  },

  nextDesc: {
    marginTop: -2,
    fontFamily: 'Pretendard-Regular',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  returnInfo: {
    marginTop: -4,
    gap: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
  },

  contact: {
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
  },

  contactButton: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: COLORS.bgGray,
  },

  contactButtonText: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.text,
    includeFontPadding: false,
  },

  compactFooter: { paddingBottom: 24 },
  returnFooter: { paddingBottom: 24, paddingHorizontal: 16 },
  deliveryLine: { marginBottom: -8 },
  defectNote: { marginTop: -8 },
  deliveryContact: { marginTop: -8 },
  bottomCta: {
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 8,
    backgroundColor: COLORS.white,
  },

  // DefaultButton이 alignSelf: 'flex-start'라 가로 정렬로 가운데 배치
  secondary: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingTop: 4,
  },
});
