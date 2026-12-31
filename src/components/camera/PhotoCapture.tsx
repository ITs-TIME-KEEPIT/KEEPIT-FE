import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { useIsFocused } from '@react-navigation/native';
import { COLORS } from '../../constants/colors';

import {
  PHOTO_PARTS,
  PHOTO_STEP,
  PHOTO_GUIDES,
  hasRequiredPhotos,
  nextPhotoPart,
  canSelectPhoto,
  type PhotoPart,
  type CapturedPhotos,
} from './photoPolicy';
export { PHOTO_PARTS, type PhotoPart, type CapturedPhotos } from './photoPolicy';
type Props = {
  title?: string;
  showStep?: boolean;
  guide?: string;
  guideCaption?: string;
  onClose: () => void;
  onPhotosChange?: (photos: CapturedPhotos, part: PhotoPart) => void;
  extra?: { count: number; add?: () => void; defect: boolean };
  // 호출 화면에서 추가 조건이 필요할 때만 사용합니다. 필수 3장은 항상 검증합니다.
  canProceed?: boolean;
  onNext?: (photos: CapturedPhotos) => void;
  initialPhotos?: CapturedPhotos;
  initialPart?: PhotoPart;
};

/** 등록·전달·수령·반납 화면에서 재사용하는 앱 내 촬영 UI.
 * 사진 URI는 세션 임시 값입니다. 서버 업로드/서버 촬영 시각은 후속 연동합니다.
 */
export default function PhotoCapture({
  title = '옷 사진',
  showStep = true,
  guide,
  guideCaption,
  onClose,
  onPhotosChange,
  canProceed = true,
  onNext,
  initialPhotos = {},
  initialPart,
  extra,
}: Props) {
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  const focused = useIsFocused();
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [part, setPart] = useState<PhotoPart>(() =>
    initialPart && canSelectPhoto(initialPart, initialPhotos)
      ? initialPart
      : nextPhotoPart(initialPhotos),
  );
  const [photos, setPhotos] = useState<CapturedPhotos>(initialPhotos);
  const asked = useRef(false);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [cameraKey, setCameraKey] = useState(0);
  const [retaking, setRetaking] = useState<PhotoPart | null>(null);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const preview = retaking === part ? undefined : photos[part];
  useEffect(() => {
    if (permission?.status === 'undetermined' && focused && active && !asked.current) {
      asked.current = true;
      void requestPermission().catch(() =>
        Alert.alert('카메라 권한', '권한 요청에 실패했어요. 다시 시도해주세요.'),
      );
    }
  }, [permission?.status, focused, active, requestPermission]);
  useEffect(() => {
    alive.current = true;
    const subscription = AppState.addEventListener('change', (state) => {
      setActive(state === 'active');
      if (state === 'active') void getPermission();
    });
    return () => {
      alive.current = false;
      subscription.remove();
    };
  }, [getPermission]);
  // 카메라 화면 조건이 바뀌면 준비 상태를 다시 기다림
  const readyKey = `${focused}|${active}|${preview}|${permission?.granted}`;
  const [prevReadyKey, setPrevReadyKey] = useState(readyKey);
  if (readyKey !== prevReadyKey) {
    setPrevReadyKey(readyKey);
    setReady(false);
  }

  const capture = async () => {
    if (busy.current) return;
    if (!permission?.granted) {
      if (permission && !permission.canAskAgain) {
        Alert.alert('카메라 권한', '설정에서 카메라 접근을 허용해주세요.', [
          { text: '취소', style: 'cancel' },
          {
            text: '설정 열기',
            onPress: () => {
              void Linking.openSettings();
            },
          },
        ]);
      } else {
        await requestPermission();
      }
      return;
    }
    if (!ready || !camera.current || preview || !focused || !active) return;
    busy.current = true;
    setCapturing(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.85 });
      if (!photo?.uri || !alive.current) return;
      const next = { ...photos, [part]: photo.uri };
      setPhotos(next);
      setPart(nextPhotoPart(next));
      setRetaking(null);
      onPhotosChange?.(next, part);
    } catch {
      if (alive.current) Alert.alert('촬영 실패', '카메라를 확인한 뒤 다시 촬영해주세요.');
    } finally {
      busy.current = false;
      if (alive.current) setCapturing(false);
    }
  };
  const retake = () => {
    if (busy.current || !preview) return;
    setReady(false);
    // 새 촬영에 성공하기 전까지 기존 URI를 보존합니다.
    setRetaking(part);
  };
  const nextEnabled =
    hasRequiredPhotos(photos) && canProceed && !!onNext && !capturing && retaking === null;
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Pressable
          onPress={onClose}
          disabled={capturing}
          accessibilityRole="button"
          accessibilityLabel="촬영 닫기"
          hitSlop={10}
        >
          <Image source={require('../../../assets/icons/x.png')} style={styles.closeIcon} />
        </Pressable>
        <Text style={styles.title}>
          {title}
          {showStep ? ` ${PHOTO_STEP[part]}/3` : ''}
        </Text>
        <View style={styles.closeIcon} />
      </View>
      <View style={styles.previewArea}>
        {preview ? (
          <Image source={{ uri: preview }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : permission?.granted && focused && active && !cameraError ? (
          <CameraView
            key={cameraKey}
            ref={camera}
            facing="back"
            mode="picture"
            style={StyleSheet.absoluteFill}
            onCameraReady={() => setReady(true)}
            onMountError={() => {
              setReady(false);
              setCameraError(true);
            }}
          />
        ) : null}
        <View pointerEvents="none" style={styles.guideBorder}>
          {!preview && (
            <Text style={styles.guide}>
              {extra?.defect && part === '디테일'
                ? '하자가 잘 보이도록 가까이 찍어주세요'
                : (guide ?? PHOTO_GUIDES[part])}
            </Text>
          )}
          {!preview && !!guideCaption && <Text style={styles.guideCaption}>{guideCaption}</Text>}
        </View>
        {!preview && (!permission?.granted || cameraError) && (
          <View style={styles.permissionPanel}>
            <Text style={styles.guide}>
              {cameraError
                ? '카메라를 사용할 수 없어요'
                : '옷 사진을 찍으려면 카메라 권한이 필요해요'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (cameraError) {
                  setReady(false);
                  setCameraError(false);
                  setCameraKey((value) => value + 1);
                } else {
                  void capture();
                }
              }}
              style={styles.selectedChip}
            >
              <Text style={styles.permissionAction}>
                {cameraError
                  ? '다시 시도'
                  : permission && !permission.canAskAgain
                    ? '설정 열기'
                    : '카메라 허용'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
      <View style={styles.parts}>
        {PHOTO_PARTS.map((value) => (
          <Pressable
            key={value}
            disabled={capturing || !canSelectPhoto(value, photos)}
            onPress={() => {
              setRetaking(null);
              setPart(value);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${value}${photos[value] ? ', 촬영 완료' : ''}`}
            accessibilityState={{
              selected: part === value,
              disabled: capturing || !canSelectPhoto(value, photos),
            }}
            style={[
              styles.chip,
              part === value && styles.selectedChip,
              !canSelectPhoto(value, photos) && styles.locked,
            ]}
          >
            <Text style={styles.chipText}>
              {photos[value] ? '✓ ' : ''}
              {value}
            </Text>
          </Pressable>
        ))}
      </View>
      {part === '디테일' && extra && preview && (
        <Pressable
          accessibilityRole="button"
          disabled={capturing || !extra.add}
          onPress={() => {
            if (!extra.add) return;
            extra.add();
            setPhotos({ ...photos, 디테일: undefined });
          }}
          style={styles.addDetail}
        >
          <Text style={styles.chipText}>
            {extra.add ? '+ 디테일 추가 촬영' : '사진 10장 촬영 완료'} ({extra.count}/10)
          </Text>
        </Pressable>
      )}
      <Text style={styles.notice}>대충 찍으면 분쟁이 생겼을 때 불리할 수 있어요</Text>
      <View
        style={[
          styles.controls,
          guideCaption && { paddingBottom: Math.max(0, 32 - insets.bottom) },
        ]}
      >
        <Pressable
          onPress={retake}
          disabled={!preview || capturing}
          accessibilityRole="button"
          accessibilityState={{ disabled: !preview || capturing }}
          style={styles.slot}
        >
          <Text style={[styles.action, (!preview || capturing) && styles.disabled]}>재촬영</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            void capture();
          }}
          disabled={capturing || !!preview || (permission?.granted && (!ready || cameraError))}
          accessibilityRole="button"
          accessibilityLabel={`${part} 사진 촬영`}
          accessibilityState={{
            disabled: capturing || !!preview || (permission?.granted && (!ready || cameraError)),
            busy: capturing,
          }}
          style={[styles.shutter, capturing && { opacity: 0.5 }]}
        />
        <Pressable
          onPress={() => {
            if (nextEnabled) onNext?.(photos);
          }}
          disabled={!nextEnabled}
          accessibilityRole="button"
          accessibilityState={{ disabled: !nextEnabled }}
          style={styles.slot}
        >
          <Text style={[styles.action, !nextEnabled && styles.disabled]}>다음</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.black },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  closeIcon: { width: 24, height: 24, tintColor: COLORS.white },
  title: { fontFamily: 'Pretendard-SemiBold', fontSize: 16, lineHeight: 23.2, color: COLORS.white },
  previewArea: {
    flex: 1,
    marginHorizontal: 40,
    marginTop: 16,
    marginBottom: 16,
    overflow: 'hidden',
    borderRadius: 16,
  },
  guideBorder: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: COLORS.camLine,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  guideCaption: {
    marginTop: 8,
    fontFamily: 'Pretendard-Regular',
    fontSize: 12,
    lineHeight: 17.4,
    color: COLORS.white,
    opacity: 0.8,
    textAlign: 'center',
  },
  guide: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 15,
    lineHeight: 21.75,
    color: COLORS.white,
    textAlign: 'center',
    textShadowColor: COLORS.black,
    textShadowRadius: 3,
  },
  permissionPanel: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    gap: 16,
    backgroundColor: COLORS.black,
  },
  permissionAction: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    color: COLORS.white,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  addDetail: {
    alignSelf: 'center',
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: COLORS.glassWhite,
  },
  parts: {
    flexWrap: 'wrap',
    paddingTop: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  chip: {
    backgroundColor: COLORS.glassWhite,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  selectedChip: { backgroundColor: COLORS.primary },
  locked: { opacity: 0.45 },
  chipText: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 13,
    lineHeight: 18.85,
    color: COLORS.white,
  },
  notice: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 12,
    lineHeight: 17.4,
    color: COLORS.white,
    opacity: 0.7,
    textAlign: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 16,
  },
  slot: { width: 80, flexShrink: 1, height: 44, justifyContent: 'center', alignItems: 'center' },
  action: { fontFamily: 'Pretendard-Bold', fontSize: 15, lineHeight: 21.75, color: COLORS.primary },
  disabled: { color: COLORS.textSub },
  shutter: {
    width: 72,
    height: 72,
    borderRadius: 999,
    borderWidth: 4,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.white,
  },
});
