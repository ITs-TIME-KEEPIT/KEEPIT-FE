import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/RootNavigator';
import PhotoCapture from '../../components/camera/PhotoCapture';
import {
  hasRequiredPhotos,
  REQUIRED_PHOTO_PARTS,
  MAX_DETAILS,
  MAX_CLOTHING_PHOTOS,
  type PhotoPart,
} from '../../components/camera/photoPolicy';
import TextInputField from '../../components/common/TextInputField';
import AreaInputField from '../../components/common/AreaInputField';
import ChipButton from '../../components/common/ChipButton';
import ChipActiveButton from '../../components/common/ChipActiveButton';
import CtaButton from '../../components/common/CtaButton';
import CtaDisabledButton from '../../components/common/CtaDisabledButton';
import RadioInputField from '../../components/common/RadioInputField';
import ToggleInputField from '../../components/common/ToggleInputField';
import ColorChipGroup from '../../components/clothing/ColorChipGroup';
import SizeDiagram from '../../components/clothing/SizeDiagram';
import RegionSheet from '../../components/bottomsheet/RegionSheet';
import BottomSheet from '../../components/bottomsheet/BottomSheet';
import DateRangeCalendar from '../../components/common/DateRangeCalendar';
import { COLORS } from '../../constants/colors';
import { CATEGORIES, SIZES } from '../../constants/clothing';
import {
  clothingInfoErrors,
  createRegistrationDraft,
  MEASUREMENT_LABELS,
  registrationErrors,
} from '../../utils/registration';
import type { DetailPhoto, RegistrationDraft } from '../../types/registration';
import RentalInfoCard from '../../components/clothing/RentalInfoCard';
import {
  getClothingAvailability,
  laundryText,
  serverClothesId,
  type Availability,
} from '../../api/clothing';
import {
  getClothingEdit,
  registerServerClothing,
  updateServerClothing,
  type ClothingEdit,
} from '../../api/clothingRegistration';
import { getRentalState, useRentalState } from '../../state/rentalStore';
import { formatDate } from '../../utils/formatDate';

// 백엔드 없이 임시저장·재진입을 시연합니다. 앱 재시작 시 초기화됩니다.
const savedDrafts = new Map<string, RegistrationDraft>();
type Props = NativeStackScreenProps<RootStackParamList, 'ClothRegister'>;
function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.label}>
        {label.split(' *')[0]}
        {label.includes(' *') && <Text style={{ color: COLORS.alert }}> *</Text>}
        {label.split(' *')[1] && <Text style={styles.muted}>{label.split(' *')[1]}</Text>}
      </Text>
      {children}
    </View>
  );
}
function Note({ children }: { children: string }) {
  return (
    <View style={styles.note}>
      <Image source={require('../../../assets/icons/info.png')} style={styles.info} />
      <Text style={styles.noteText}>{children}</Text>
    </View>
  );
}
function SelectRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  return (
    <Section label={label}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={styles.select}
      >
        <Text style={styles.selectText}>{value}</Text>
        <Image source={require('../../../assets/icons/chevron-right.png')} style={styles.icon} />
      </Pressable>
    </Section>
  );
}
export default function ClothRegisterScreen(props: Props) {
  const editing = props.route.params?.clothId;
  return editing ? (
    <EditLoader {...props} id={serverClothesId(editing)} />
  ) : (
    <RegisterForm {...props} />
  );
}

/* 수정은 서버에 저장된 값을 먼저 불러온 뒤 폼을 엽니다 */
function EditLoader({ id, ...props }: Props & { id?: string }) {
  const [edit, setEdit] = useState<ClothingEdit>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    getClothingEdit(id)
      .then((data) => alive && setEdit(data))
      .catch((reason: Error) => alive && setError(reason.message));
    return () => {
      alive = false;
    };
  }, [id, attempt]);

  if (edit) return <RegisterForm {...props} edit={edit} />;
  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.label}>
        {!id ? '수정할 수 없는 옷이에요.' : error || '옷 정보를 불러오고 있어요.'}
      </Text>
      {!!error && (
        <CtaButton
          title="다시 시도"
          onPress={() => {
            setError('');
            setAttempt((value) => value + 1);
          }}
        />
      )}
      <CtaButton title="돌아가기" onPress={() => props.navigation.goBack()} />
    </SafeAreaView>
  );
}

function RegisterForm({ navigation, edit }: Props & { edit?: ClothingEdit }) {
  const { currentUserId } = useRentalState();
  const [draftOwnerId] = useState(currentUserId);
  const draftKey = `${draftOwnerId}:${edit?.id ?? 'new'}`;
  const initialDraft = () => {
    const saved = savedDrafts.get(draftKey);
    // 서버 사진 주소는 만료되므로 임시저장한 수정본도 새로 받은 주소를 씁니다
    if (edit)
      return saved
        ? {
            ...saved,
            photos: edit.draft.photos,
            detailPhotos: edit.draft.detailPhotos.map((photo) => ({
              ...photo,
              description:
                saved.detailPhotos.find((item) => item.photoId === photo.photoId)?.description ??
                photo.description,
            })),
          }
        : edit.draft;
    return saved ?? createRegistrationDraft();
  };
  const [draft, setDraft] = useState<RegistrationDraft>(initialDraft);
  const [schedule, setSchedule] = useState<Availability | null>();
  useEffect(() => {
    if (!edit) return;
    let active = true;
    getClothingAvailability(edit.id).then(
      (data) => {
        if (active) setSchedule(data);
      },
      () => {
        if (active) setSchedule(null);
      },
    );
    return () => {
      active = false;
    };
  }, [edit]);
  const datesChanged =
    edit &&
    (draft.unavailable?.start !== edit.draft.unavailable?.start ||
      draft.unavailable?.end !== edit.draft.unavailable?.end ||
      draft.shippingAvailable !== edit.draft.shippingAvailable);
  const [cameraPart, setCameraPart] = useState<PhotoPart>();
  const [phase, setPhase] = useState<'camera' | 'form' | 'trade'>(() =>
    edit || hasRequiredPhotos(initialDraft().photos) ? 'form' : 'camera',
  );
  const [photoOpen, setPhotoOpen] = useState(false);
  const showPhoto = (index: number) => {
    setDetailIndex(index);
    setPhotoOpen(true);
  };
  const photoScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [detailIndex, setDetailIndex] = useState(0);
  const [newKind, setNewKind] = useState<DetailPhoto['kind']>('DETAIL');
  const details = draft.detailPhotos;
  const selected = details[detailIndex];
  const full = details.length >= MAX_DETAILS;
  const openCamera = (
    part?: PhotoPart,
    index = details.length,
    kind: DetailPhoto['kind'] = 'DETAIL',
  ) => {
    if (index >= MAX_DETAILS && (!part || part === '디테일')) {
      Alert.alert(
        '사진은 10장까지 등록할 수 있어요',
        '추가하려면 기존 디테일 사진을 삭제해주세요.',
      );
      return;
    }
    setDetailIndex(Math.min(index, MAX_DETAILS - 1));
    setNewKind(kind);
    setCameraPart(part);
    setPhase('camera');
  };
  const updateDetail = (changes: Partial<DetailPhoto>) =>
    update(
      'detailPhotos',
      details.map((photo, i) => (i === detailIndex ? { ...photo, ...changes } : photo)),
    );
  const removeDetail = () => {
    setPhotoOpen(false);
    update(
      'detailPhotos',
      details.filter((_, i) => i !== detailIndex),
    );
    setDetailIndex(Math.max(0, detailIndex - 1));
  };
  const [pending, setPending] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (phase === 'form') return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (phase === 'camera' && !hasRequiredPhotos(draft.photos)) return false;
        if (!pending) setPhase('form');
        return true;
      });
      return () => subscription.remove();
    }, [phase, pending, draft.photos]),
  );
  const [regionOpen, setRegionOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [start, setStart] = useState<Date | null>(null);
  const [end, setEnd] = useState<Date | null>(null);
  const submitting = useRef(false);
  const uploaded = useRef(new Map<string, number>());
  const update = <K extends keyof RegistrationDraft>(key: K, value: RegistrationDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const close = () =>
    Alert.alert(
      edit ? '수정을 나갈까요?' : '등록을 나갈까요?',
      '작성 중인 내용을 임시저장할 수 있어요.',
      [
        { text: '계속 작성', style: 'cancel' },
        {
          text: '저장하지 않고 나가기',
          style: 'destructive',
          onPress: () => {
            savedDrafts.delete(draftKey);
            navigation.goBack();
          },
        },
        {
          text: '임시저장 후 나가기',
          onPress: () => {
            savedDrafts.set(draftKey, draft);
            navigation.goBack();
          },
        },
      ],
    );
  const openCalendar = () => {
    setStart(draft.unavailable ? new Date(draft.unavailable.start) : null);
    setEnd(draft.unavailable ? new Date(draft.unavailable.end) : null);
    setCalendarOpen(true);
  };
  const errors = phase === 'trade' ? registrationErrors(draft) : clothingInfoErrors(draft);
  const buttonTitle = phase === 'trade' ? (edit ? '수정 완료' : '등록하기') : '다음';
  const submit = async () => {
    if (submitting.current) return;
    if (errors.length) {
      Alert.alert('등록 정보 확인', errors[0]);
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      if (getRentalState().currentUserId !== draftOwnerId)
        throw new Error('계정이 변경됐어요. 다시 등록해주세요.');
      if (edit) {
        await updateServerClothing(edit, draft);
        savedDrafts.delete(draftKey);
        navigation.goBack();
      } else {
        const clothId = await registerServerClothing(draft, uploaded.current);
        savedDrafts.delete(draftKey);
        navigation.replace('ClothRegisterComplete', { clothId });
      }
    } catch (error) {
      submitting.current = false;
      setPending(false);
      Alert.alert(
        '등록 정보 확인',
        error instanceof Error ? error.message : '입력 내용을 확인해주세요.',
      );
    }
  };
  if (phase === 'camera')
    return (
      <PhotoCapture
        initialPhotos={{ ...draft.photos, 디테일: selected?.uri }}
        initialPart={cameraPart}
        extra={{
          count: REQUIRED_PHOTO_PARTS.length + details.length,
          defect: (selected?.kind ?? newKind) === 'DEFECT',
          add: full
            ? undefined
            : () => {
                setDetailIndex(details.length);
                setNewKind('DETAIL');
              },
        }}
        onPhotosChange={(photos, part) => {
          if (part !== '디테일') {
            update('photos', { ...draft.photos, [part]: photos[part] });
            return;
          }
          const uri = photos.디테일;
          if (!uri) return;
          if (selected) updateDetail({ uri });
          else if (!full)
            update('detailPhotos', [...details, { uri, kind: newKind, description: '' }]);
        }}
        onClose={() => {
          if (hasRequiredPhotos(draft.photos)) {
            setDetailIndex(Math.min(detailIndex, Math.max(0, details.length - 1)));
            setPhase('form');
          } else close();
        }}
        onNext={(photos) => {
          const uri = photos.디테일;
          if (uri && !selected && !full) {
            setDraft((current) =>
              current.detailPhotos.some((p) => p.uri === uri)
                ? current
                : {
                    ...current,
                    detailPhotos: [
                      ...current.detailPhotos,
                      { uri, kind: newKind, description: '' },
                    ],
                  },
            );
          }
          setDetailIndex(Math.min(detailIndex, Math.max(0, details.length - 1)));
          setPhase('form');
        }}
      />
    );
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Pressable
          style={styles.headerLeft}
          disabled={pending}
          onPress={phase === 'trade' ? () => setPhase('form') : close}
          accessibilityRole="button"
          accessibilityLabel={
            phase === 'trade' ? '옷 정보로 돌아가기' : edit ? '수정 닫기' : '등록 닫기'
          }
          hitSlop={10}
        >
          <Image
            source={
              phase === 'trade'
                ? require('../../../assets/icons/chevron-left.png')
                : require('../../../assets/icons/x.png')
            }
            style={styles.icon}
          />
        </Pressable>
        <Text style={styles.heading}>
          {edit
            ? phase === 'trade'
              ? '대여 정보 수정'
              : '옷 정보 수정'
            : phase === 'trade'
              ? '거래 정보 입력'
              : '옷 올리기'}
        </Text>
        <Pressable
          style={styles.headerRight}
          disabled={pending}
          onPress={() => {
            savedDrafts.set(draftKey, draft);
            Alert.alert('임시저장', '앱을 종료하기 전까지 작성한 내용을 보관해요.');
          }}
          accessibilityRole="button"
        >
          <Text style={styles.muted}>임시저장</Text>
        </Pressable>
      </View>
      {/* 버튼은 키보드에 가려지게 두고 입력칸만 스크롤로 키보드를 피함 (Figma 키보드 프레임 기준) */}
      <ScrollView
        key={phase}
        style={styles.flex}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.body}
      >
        {phase === 'form' ? (
          <>
            <ScrollView
              horizontal
              ref={photoScroll}
              onContentSizeChange={() => {
                if (details.length && detailIndex === details.length - 1)
                  photoScroll.current?.scrollToEnd({ animated: false });
              }}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.photoRow}
            >
              {!edit && (
                <Pressable
                  onPress={() => openCamera('디테일')}
                  accessibilityRole="button"
                  accessibilityLabel="디테일 사진 추가"
                  style={styles.photoButton}
                >
                  <Image source={require('../../../assets/icons/camera.png')} style={styles.icon} />
                  <Text style={styles.small}>
                    {REQUIRED_PHOTO_PARTS.length + details.length}/{MAX_CLOTHING_PHOTOS}
                  </Text>
                </Pressable>
              )}
              {REQUIRED_PHOTO_PARTS.map((part) =>
                draft.photos[part] ? (
                  <Pressable
                    key={part}
                    onPress={() => openCamera(part)}
                    disabled={!!edit}
                    accessibilityRole="button"
                    accessibilityLabel={`${part} 사진 확인`}
                  >
                    <Image source={{ uri: draft.photos[part] }} style={styles.thumbnail} />
                    <Text style={styles.small}>{part}</Text>
                  </Pressable>
                ) : null,
              )}
              {details.map((photo, i) => (
                <Pressable
                  key={photo.photoId ?? photo.uri}
                  accessibilityRole="button"
                  accessibilityState={{ selected: photoOpen && i === detailIndex }}
                  onPress={() => showPhoto(i)}
                >
                  <Image
                    source={{ uri: photo.uri }}
                    style={[
                      styles.thumbnail,
                      photoOpen && i === detailIndex && styles.selectedPhoto,
                    ]}
                  />
                  <Text style={styles.small}>디테일 {i + 1}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextInputField
              label="제목 *"
              placeholder="예) 와이드 울 슬랙스 (2~30자)"
              value={draft.title}
              onChangeText={(value) => update('title', value.slice(0, 30))}
            />
            {edit && <Note>등록할 때 찍은 사진과 하자 여부는 바꿀 수 없어요</Note>}
            <Section label="카테고리 *">
              <View style={styles.chips}>
                {CATEGORIES.map((category) =>
                  category === draft.category ? (
                    <ChipActiveButton key={category} title={category} onPress={() => {}} />
                  ) : (
                    <ChipButton
                      key={category}
                      title={category}
                      onPress={() =>
                        setDraft((current) => ({
                          ...current,
                          category,
                          size: category === '잡화' ? 'FREE' : current.size,
                          measurements: {},
                        }))
                      }
                    />
                  ),
                )}
              </View>
            </Section>
            {draft.category === '잡화' && (
              <Note>잡화는 사이즈를 따로 적지 않아요. 대략적인 크기는 설명란에 적어주세요</Note>
            )}
            {draft.category !== '잡화' && (
              <Section label="표기 사이즈 *">
                <View style={styles.chips}>
                  {SIZES.map((size) =>
                    size === draft.size ? (
                      <ChipActiveButton key={size} title={size} onPress={() => {}} />
                    ) : (
                      <ChipButton key={size} title={size} onPress={() => update('size', size)} />
                    ),
                  )}
                </View>
              </Section>
            )}
            <Section label="컬러 *  (최대 2개 선택할 수 있어요)">
              <ColorChipGroup
                selected={draft.colors}
                onChange={(colors) => {
                  if (colors.length <= 2) update('colors', colors);
                  else Alert.alert('컬러 선택', '컬러는 최대 2개까지 선택할 수 있어요.');
                }}
              />
            </Section>
            {draft.category && draft.category !== '잡화' && (
              <Section label="실측 사이즈 (cm)">
                <SizeDiagram
                  category={draft.category}
                  showEmptyMeasurements
                  measurements={Object.fromEntries(
                    Object.entries(draft.measurements)
                      .filter(([, v]) => Number(v) > 0)
                      .map(([key, value]) => [key, Number(value)]),
                  )}
                />
                <View style={styles.measurements}>
                  {MEASUREMENT_LABELS[draft.category].map((label) => (
                    <View key={label} style={styles.measurement}>
                      <TextInputField
                        label={`${label}${label === '총장' ? ' *' : ''}`}
                        keyboardType="decimal-pad"
                        placeholder="0"
                        value={draft.measurements[label] ?? ''}
                        onChangeText={(value) =>
                          update('measurements', {
                            ...draft.measurements,
                            [label]: value.replace(',', '.'),
                          })
                        }
                      />
                    </View>
                  ))}
                </View>
                <Note>그림처럼 옷을 평평하게 놓고 재주세요. 필수가 아닌 항목은 비워둬도 돼요</Note>
              </Section>
            )}
            <Section label="하자 여부 *">
              <View style={styles.chips}>
                <RadioInputField
                  label="없음"
                  selected={draft.hasDefect === false}
                  disabled={!!edit}
                  onPress={() =>
                    setDraft((current) => ({
                      ...current,
                      hasDefect: false,
                      detailPhotos: current.detailPhotos.map((photo) => ({
                        ...photo,
                        kind: 'DETAIL',
                      })),
                    }))
                  }
                />
                <RadioInputField
                  label="있음"
                  selected={draft.hasDefect === true}
                  disabled={!!edit}
                  onPress={() =>
                    setDraft((current) => {
                      if (current.hasDefect) return current;
                      // 기존 사진의 분류만 바꿔 같은 이미지를 두 번 전송하지 않는다.
                      return {
                        ...current,
                        hasDefect: true,
                        detailPhotos: current.detailPhotos.map((photo, index) =>
                          index === 0 ? { ...photo, kind: 'DEFECT' } : photo,
                        ),
                      };
                    })
                  }
                />
              </View>
              {draft.hasDefect && (
                <View style={styles.defect}>
                  <ScrollView
                    horizontal
                    contentContainerStyle={styles.photoRow}
                    showsHorizontalScrollIndicator={false}
                  >
                    {!edit && !full && (
                      <Pressable
                        onPress={() => openCamera('디테일', details.length, 'DEFECT')}
                        accessibilityRole="button"
                        accessibilityLabel="하자 사진 추가 (선택)"
                        style={[styles.photoButton, styles.defectPhoto]}
                      >
                        <Image
                          source={require('../../../assets/icons/camera.png')}
                          style={styles.icon}
                        />
                      </Pressable>
                    )}
                    {details.map(
                      (photo, i) =>
                        photo.kind === 'DEFECT' && (
                          <Pressable
                            key={photo.uri}
                            accessibilityRole="button"
                            accessibilityLabel={`디테일 ${i + 1} 하자 사진 확인`}
                            onPress={() => {
                              showPhoto(i);
                            }}
                          >
                            <Image source={{ uri: photo.uri }} style={styles.defectPhoto} />
                          </Pressable>
                        ),
                    )}
                  </ScrollView>
                  <TextInputField
                    label="하자 설명 *"
                    placeholder={
                      draft.category === '잡화' ? '예) 밑단 살짝 풀림' : '예) 밑단 안쪽 실밥 풀림'
                    }
                    value={draft.defectDescription}
                    onChangeText={(value) => update('defectDescription', value.slice(0, 500))}
                  />
                </View>
              )}
            </Section>
            <AreaInputField
              label="설명 [선택]"
              placeholder={
                draft.category === '잡화'
                  ? '사용감, 소재, 대략적인 크기 등 (최대 500자)'
                  : '입은 횟수, 소재, 핏 등 자세하게 써주세요. (최대 500자)'
              }
              value={draft.description}
              onChangeText={(value) => update('description', value)}
              maxLength={500}
            />
          </>
        ) : (
          <>
            {edit && (
              <RentalInfoCard
                price={draft.price ? Number(draft.price) : undefined}
                fee={draft.shippingFee ? Number(draft.shippingFee) : undefined}
                shipping={draft.shippingAvailable}
                district={draft.region?.district}
                laundry={laundryText(
                  draft.laundryBy === 'owner' ? 'OWNER' : 'BORROWER',
                  edit.original.laundryMethod,
                )}
                schedule={datesChanged ? undefined : (schedule ?? undefined)}
                period={
                  datesChanged ? '저장 후 확인' : schedule === null ? '조회 실패' : '확인 중…'
                }
              />
            )}
            <SelectRow
              label="거래 가능 지역 *"
              value={
                draft.region
                  ? `${draft.region.sido} ${draft.region.district}`
                  : '시/구를 선택해주세요'
              }
              onPress={() => setRegionOpen(true)}
            />
            <Section label="대여 불가능 기간 *">
              <View style={styles.chips}>
                <RadioInputField
                  label="없음"
                  selected={draft.unavailableConfirmed && !draft.unavailable}
                  onPress={() =>
                    setDraft((current) => ({
                      ...current,
                      unavailable: null,
                      unavailableConfirmed: true,
                    }))
                  }
                />
                <RadioInputField
                  label="기간 선택"
                  selected={!!draft.unavailable}
                  onPress={openCalendar}
                />
              </View>
              {draft.unavailable && (
                <Pressable onPress={openCalendar} style={styles.select} accessibilityRole="button">
                  <Text style={styles.selectText}>
                    {formatDate(new Date(draft.unavailable.start))} ~{' '}
                    {formatDate(new Date(draft.unavailable.end))}
                  </Text>
                  <Image
                    source={require('../../../assets/icons/calendar.png')}
                    style={styles.icon}
                  />
                </Pressable>
              )}
              <Note>직접 입어야 하거나 세탁·보관 등 대여할 수 없는 날짜를 미리 설정해 주세요.</Note>
            </Section>
            <TextInputField
              label="대여료 (한 벌 1회) *"
              placeholder="₩ 대여료"
              keyboardType="number-pad"
              value={draft.price}
              onChangeText={(value) => update('price', value)}
            />
            <View style={styles.toggleRow}>
              <View>
                <Text style={styles.label}>택배 거래 허용</Text>
                <Text style={styles.small}>직거래는 기본으로 가능해요</Text>
              </View>
              <ToggleInputField
                value={draft.shippingAvailable}
                onValueChange={(value) => update('shippingAvailable', value)}
                accessibilityLabel="택배 거래 허용"
              />
            </View>
            {draft.shippingAvailable && (
              <Section label="택배비 [택배 가능일 때 필수]">
                <TextInputField
                  label="택배비 (편도 · 택배 선택 시)"
                  placeholder="₩ 택배비"
                  keyboardType="number-pad"
                  value={draft.shippingFee}
                  onChangeText={(value) => update('shippingFee', value)}
                />
                <Text style={styles.small}>
                  보내는 택배비만 적어주세요. 반납 택배비는 빌린 사람이 내요
                </Text>
              </Section>
            )}
            <Section label="세탁은 누가 하나요? *">
              <RadioInputField
                label="빌린 사람이 세탁해서 돌려줘요 (기본)"
                selected={draft.laundryBy === 'borrower'}
                onPress={() => update('laundryBy', 'borrower')}
              />
              <RadioInputField
                label="제가 직접 세탁할게요"
                selected={draft.laundryBy === 'owner'}
                onPress={() => update('laundryBy', 'owner')}
              />
              <Note>
                빌린 사람이 세탁하면 세탁 과정에서 옷이 변형될 수 있어요. 드라이클리닝이 필요한 옷은
                직접 세탁을 추천해요
              </Note>
            </Section>
          </>
        )}
        {errors.length > 0 && <Text style={styles.error}>{errors[0]}</Text>}
      </ScrollView>
      <View style={styles.footer}>
        {errors.length || pending ? (
          <CtaDisabledButton title={pending ? (edit ? '저장 중…' : '등록 중…') : buttonTitle} />
        ) : (
          <CtaButton
            title={buttonTitle}
            onPress={phase === 'trade' ? submit : () => setPhase('trade')}
          />
        )}
      </View>
      {selected && (
        <BottomSheet title="사진 관리" visible={photoOpen} onClose={() => setPhotoOpen(false)}>
          <View style={styles.section}>
            <TextInputField
              label={`디테일 사진 ${detailIndex + 1} 설명 [선택]`}
              placeholder="사진 설명을 100자 이내로 입력해주세요"
              value={selected.description}
              onChangeText={(text) => updateDetail({ description: text.slice(0, 100) })}
            />
            <View style={styles.photoActions}>
              <Text style={styles.small}>{selected.description.length}/100</Text>
              {!edit && (
                <>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.actionButton}
                    onPress={() => {
                      const kind = selected.kind === 'DETAIL' ? 'DEFECT' : 'DETAIL';
                      updateDetail({ kind });
                      if (kind === 'DEFECT') update('hasDefect', true);
                    }}
                  >
                    <Text style={styles.link}>
                      {selected.kind === 'DETAIL' ? '하자로 표시' : '디테일로 변경'}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.actionButton}
                    onPress={() => {
                      setPhotoOpen(false);
                      openCamera('디테일', detailIndex);
                    }}
                  >
                    <Text style={styles.link}>재촬영</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.actionButton}
                    onPress={() =>
                      Alert.alert('사진을 삭제할까요?', '사진과 설명이 함께 삭제돼요.', [
                        { text: '취소', style: 'cancel' },
                        { text: '삭제', style: 'destructive', onPress: removeDetail },
                      ])
                    }
                  >
                    <Text style={styles.error}>삭제</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        </BottomSheet>
      )}
      <RegionSheet
        visible={regionOpen}
        value={draft.region}
        onSelect={(region) => {
          update('region', region);
          setRegionOpen(false);
        }}
        onClose={() => setRegionOpen(false)}
      />
      <BottomSheet
        visible={calendarOpen}
        title="대여 불가능 기간을 정해주세요"
        onClose={() => setCalendarOpen(false)}
        footer={
          start && end ? (
            <CtaButton
              title="선택 완료"
              onPress={() => {
                setDraft((current) => ({
                  ...current,
                  unavailable: { start: start.getTime(), end: end.getTime() },
                  unavailableConfirmed: true,
                }));
                setCalendarOpen(false);
              }}
            />
          ) : (
            <CtaDisabledButton title="선택 완료" />
          )
        }
      >
        {calendarOpen && (
          <DateRangeCalendar
            start={start}
            end={end}
            onChange={(s, e) => {
              setStart(s);
              setEnd(e);
            }}
          />
        )}
        <Text style={styles.label}>
          대여 불가능 기간{' '}
          {start ? `${formatDate(start)} ~ ${end ? formatDate(end) : '종료일 선택'}` : '-'}
        </Text>
      </BottomSheet>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.white },
  flex: { flex: 1 },
  headerLeft: { width: 58, alignItems: 'flex-start', justifyContent: 'center', height: 44 },
  headerRight: { width: 58, alignItems: 'flex-end', justifyContent: 'center', height: 44 },
  selectedPhoto: { borderColor: COLORS.primary, borderWidth: 2 },
  photoActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  actionButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  header: {
    height: 56,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: { fontFamily: 'Pretendard-SemiBold', fontSize: 16, color: COLORS.text },
  icon: { width: 24, height: 24, tintColor: COLORS.text },
  muted: { fontFamily: 'Pretendard-Medium', fontSize: 14, color: COLORS.textSub },
  body: { padding: 20, gap: 24, paddingBottom: 32 },
  section: { gap: 12 },
  label: { fontFamily: 'Pretendard-Medium', fontSize: 14, lineHeight: 20.3, color: COLORS.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, rowGap: 10 },
  photoRow: { gap: 8, alignItems: 'flex-start' },
  photoButton: {
    width: 72,
    height: 72,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    gap: 2,
  },
  thumbnail: { width: 72, height: 72, borderRadius: 12 },
  small: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 12,
    lineHeight: 17.4,
    color: COLORS.textSub,
  },
  link: { fontFamily: 'Pretendard-Medium', fontSize: 13, color: COLORS.primary },
  measurements: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  measurement: { width: '31%' },
  note: {
    flexDirection: 'row',
    gap: 6,
    padding: 12,
    borderRadius: 12,
    backgroundColor: COLORS.bgGray,
  },
  info: { width: 16, height: 16, tintColor: COLORS.textSub },
  noteText: {
    flex: 1,
    fontFamily: 'Pretendard-Regular',
    fontSize: 13,
    lineHeight: 18.85,
    color: COLORS.textSub,
  },
  defectPhoto: { width: 56, height: 56, borderRadius: 12, backgroundColor: COLORS.white },
  defect: { backgroundColor: COLORS.bgLight, borderRadius: 12, padding: 12, gap: 8 },
  select: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectText: { flex: 1, fontFamily: 'Pretendard-Regular', fontSize: 14, color: COLORS.text },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  error: { fontFamily: 'Pretendard-Regular', fontSize: 13, lineHeight: 19, color: COLORS.alert },
});
