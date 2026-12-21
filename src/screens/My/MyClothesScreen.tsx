import { useEffect, useState } from 'react';
import { Alert, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/RootNavigator';
import Header from '../../components/common/Header';
import Badge from '../../components/common/Badge';
import SquareImage from '../../components/common/SquareImage';
import CtaButton from '../../components/common/CtaButton';
import BottomSheet from '../../components/bottomsheet/BottomSheet';
import { COLORS } from '../../constants/colors';
import {
  deleteClothing,
  getMyClothes,
  setClothingRentalStatus,
  type MyClothingResponse,
} from '../../api/clothing';
import { myClothingBadge } from '../../utils/myClothes';

export default function MyClothesScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'MyClothes'>) {
  const [clothes, setClothes] = useState<MyClothingResponse[]>();
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<MyClothingResponse | null>(null);
  // 수정하거나 받은 신청을 처리하고 돌아오면 다시 불러옵니다
  const focused = useIsFocused();

  useEffect(() => {
    if (!focused) return;
    let alive = true;
    getMyClothes()
      .then((items) => {
        if (!alive) return;
        setClothes(items);
        setError('');
      })
      .catch((reason: Error) => alive && setError(reason.message));
    return () => {
      alive = false;
    };
  }, [focused, reload]);

  const run = async (action: () => Promise<unknown>) => {
    setSelected(null);
    setBusy(true);
    try {
      await action();
    } catch (reason) {
      Alert.alert('옷 관리', reason instanceof Error ? reason.message : '다시 시도해주세요.');
    } finally {
      setBusy(false);
      setReload((value) => value + 1);
    }
  };
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <Header type="back" title="내 옷" onPressLeft={() => navigation.goBack()} />
      {!!error && (
        <Text
          accessibilityRole="button"
          onPress={() => setReload((value) => value + 1)}
          style={styles.error}
        >
          내 옷을 불러오지 못했어요. 눌러서 다시 시도{'\n'}
          {error}
        </Text>
      )}
      <FlatList
        data={clothes}
        pointerEvents={busy ? 'none' : 'auto'}
        keyExtractor={(c) => String(c.clothesId)}
        contentContainerStyle={clothes?.length ? undefined : styles.emptyBody}
        ListEmptyComponent={
          !clothes ? (
            error ? undefined : (
              <Text style={[styles.meta, styles.loading]}>내 옷을 불러오고 있어요</Text>
            )
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>아직 등록된 옷이 없어요</Text>
              <Text style={styles.meta}>첫 번째 옷을 등록하고 대여를 시작해 보세요.</Text>
              <CtaButton title="옷 올리기" onPress={() => navigation.navigate('ClothRegister')} />
            </View>
          )
        }
        renderItem={({ item }) => {
          const badge = myClothingBadge(item);
          return (
            <View style={styles.card}>
              <Pressable
                style={styles.content}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}, 받은 신청 ${item.receivedRequestCount}건 보기`}
                onPress={() =>
                  navigation.navigate('ReceivedRequests', {
                    clothId: `server-clothes:${item.clothesId}`,
                  })
                }
              >
                <SquareImage
                  size={80}
                  source={item.thumbnailUrl ? { uri: item.thumbnailUrl } : undefined}
                />
                <View style={styles.texts}>
                  <Badge label={badge.label} tone={badge.tone} />
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.meta}>
                    {item.status === 'PAUSED' ? '목록에서 숨김 · ' : ''}받은 신청{' '}
                    {item.receivedRequestCount}건
                  </Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => setSelected(item)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`${item.title} 더보기`}
              >
                <Image source={require('../../../assets/icons/more.png')} style={styles.icon} />
              </Pressable>
            </View>
          );
        }}
      />
      <BottomSheet
        visible={!!selected}
        title={selected?.title ?? ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <View>
            <Pressable
              style={styles.action}
              accessibilityRole="button"
              onPress={() => {
                if (selected.inProgressRentals.length) {
                  Alert.alert('수정할 수 없어요', '진행 중인 거래를 먼저 완료해주세요.');
                  return;
                }
                setSelected(null);
                navigation.navigate('ClothRegister', {
                  clothId: `server-clothes:${selected.clothesId}`,
                });
              }}
            >
              <Text style={styles.actionText}>수정하기</Text>
            </Pressable>
            <Pressable
              style={styles.action}
              accessibilityRole="button"
              onPress={() =>
                run(() =>
                  setClothingRentalStatus(
                    selected.clothesId,
                    selected.status === 'PAUSED' ? 'AVAILABLE' : 'PAUSED',
                  ),
                )
              }
            >
              <Text style={styles.actionText}>
                {selected.status === 'PAUSED'
                  ? '대여 재개 (목록에 표시하기)'
                  : '대여 중지 (목록에서 숨기기)'}
              </Text>
            </Pressable>
            <Pressable
              style={styles.action}
              accessibilityRole="button"
              onPress={() => {
                if (selected.inProgressRentals.length) {
                  Alert.alert('삭제할 수 없어요', '진행 중인 거래를 먼저 완료해주세요.');
                  return;
                }
                Alert.alert('옷을 삭제할까요?', '삭제한 옷은 되돌릴 수 없어요.', [
                  { text: '취소', style: 'cancel' },
                  {
                    text: '삭제',
                    style: 'destructive',
                    onPress: () => run(() => deleteClothing(selected.clothesId)),
                  },
                ]);
              }}
            >
              <Text style={[styles.actionText, styles.danger]}>삭제하기</Text>
            </Pressable>
            <View style={styles.note}>
              <Image source={require('../../../assets/icons/info.png')} style={styles.info} />
              <Text style={styles.noteText}>
                진행 중인 거래가 있으면 수정·삭제할 수 없어요. 대여 중지해도 이미 수락된 거래는
                그대로 진행돼요.
              </Text>
            </View>
          </View>
        )}
      </BottomSheet>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.white },
  card: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
    alignItems: 'flex-start',
  },
  content: { flex: 1, flexDirection: 'row', gap: 12 },
  texts: { flex: 1, gap: 4 },
  title: { fontFamily: 'Pretendard-Medium', fontSize: 15, lineHeight: 21.75, color: COLORS.text },
  meta: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 13,
    lineHeight: 18.85,
    color: COLORS.textSub,
  },
  icon: { width: 24, height: 24, tintColor: COLORS.text },
  emptyBody: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  loading: { textAlign: 'center' },
  error: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    fontFamily: 'Pretendard-Regular',
    fontSize: 13,
    lineHeight: 18.85,
    color: COLORS.primary,
  },
  empty: { gap: 16, alignItems: 'center' },
  emptyTitle: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 20,
    lineHeight: 29,
    color: COLORS.text,
  },
  action: { minHeight: 51, paddingVertical: 14 },
  actionText: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 16,
    lineHeight: 23.2,
    color: COLORS.text,
  },
  danger: { color: COLORS.alert },
  note: {
    padding: 12,
    backgroundColor: COLORS.bgGray,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 6,
  },
  info: { width: 16, height: 16, tintColor: COLORS.textSub },
  noteText: {
    flex: 1,
    fontFamily: 'Pretendard-Regular',
    fontSize: 13,
    lineHeight: 18.85,
    color: COLORS.textSub,
  },
});
