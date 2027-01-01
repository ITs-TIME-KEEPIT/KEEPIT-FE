import React, { useState, useRef, useCallback } from 'react';
import {
  androidNotifications,
  serverNotifications,
  useNotificationRefresh,
} from '../../notifications/events';
import { fetchNotifications, markNotificationRead, noticeRow } from '../../api/notifications';
import type { Notification } from '../../mocks/notifications';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { View, Text, Image, Pressable, FlatList, StyleSheet, ToastAndroid } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { RootStackParamList } from '../../navigation/RootNavigator';
import { COLORS } from '../../constants/colors';
import Header from '../../components/common/Header';
import { MOCK_NOTIFICATIONS } from '../../mocks/notifications';

// 시연 모드에서만 예시 알림을 사용합니다.
let savedNotifications = MOCK_NOTIFICATIONS;
const saveNotifications = (next: typeof MOCK_NOTIFICATIONS) => {
  savedNotifications = next;
};

export const hasUnreadNotifications = () => savedNotifications.some((item) => !item.read);

/* 알림함 (Figma D. 알림함). 안 읽은 알림은 파란 배경 */
export default function NotificationsScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'Notifications'>) {
  type Row = Notification & { rentalId?: number | null };
  const [notifications, setNotifications] = useState<Row[]>(
    serverNotifications ? [] : savedNotifications,
  );
  const [loading, setLoading] = useState(serverNotifications);
  const [failed, setFailed] = useState(false);
  const cursor = useRef<number | null>(null);
  const request = useRef(0);
  const paging = useRef(false);
  const readIds = useRef(new Set<string>());
  const load = useCallback(async (more = false) => {
    if (!serverNotifications || (more && (paging.current || !cursor.current))) return;
    const version = ++request.current;
    paging.current = true;
    if (!more) setLoading(true);
    try {
      const page = await fetchNotifications(more ? (cursor.current ?? undefined) : undefined);
      if (version !== request.current) return;
      const rows = page.content.map(noticeRow);
      cursor.current = page.hasNext ? page.nextCursor : null;
      setNotifications((previous) => {
        const combined = new Map((more ? previous : []).map((row) => [row.id, row]));
        for (const row of rows)
          combined.set(row.id, readIds.current.has(row.id) ? { ...row, read: true } : row);
        return [...combined.values()];
      });
      setFailed(false);
    } catch {
      if (version === request.current) {
        setFailed(true);
        if (androidNotifications)
          ToastAndroid.show('알림을 불러오지 못했어요. 다시 시도해주세요.', ToastAndroid.SHORT);
      }
    } finally {
      if (version === request.current) {
        paging.current = false;
        setLoading(false);
      }
    }
  }, []);
  useNotificationRefresh(load);

  const markRead = async ({ id, read, rentalId }: Row) => {
    if (serverNotifications) {
      if (!read) {
        try {
          await markNotificationRead(Number(id));
          readIds.current.add(id);
          setNotifications((items) =>
            items.map((row) => (row.id === id ? { ...row, read: true } : row)),
          );
        } catch {
          if (androidNotifications)
            ToastAndroid.show('읽음 상태를 저장하지 못했어요.', ToastAndroid.SHORT);
        }
      }
      if (rentalId && navigation.isFocused())
        navigation.navigate('TradeDetail', { rentalId: String(rentalId) });
      return;
    }
    const next = notifications.map((item) => (item.id === id ? { ...item, read: true } : item));
    saveNotifications(next);
    setNotifications(next);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header type="back" title="알림" onPressLeft={() => navigation.goBack()} />

      <FlatList
        data={notifications}
        refreshing={loading}
        onRefresh={serverNotifications ? () => void load() : undefined}
        onEndReached={serverNotifications ? () => void load(true) : undefined}
        onEndReachedThreshold={0.3}
        keyExtractor={(item) => item.id}
        contentContainerStyle={notifications.length ? undefined : styles.emptyContent}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => void markRead(item)}
            accessibilityRole="button"
            accessibilityState={{ selected: !item.read }}
            style={[styles.noti, !item.read && styles.notiUnread]}
          >
            <View style={styles.iconCircle}>
              <Image
                source={require('../../../assets/icons/bell.png')}
                style={styles.icon}
                resizeMode="contain"
              />
            </View>
            <View style={styles.texts}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.body}>{item.body}</Text>
              <Text style={styles.time}>{item.timeLabel}</Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          loading ? undefined : (
            <View style={styles.empty}>
              <Text style={styles.body}>
                {failed ? '아래로 당겨 다시 시도해주세요' : '아직 받은 알림이 없어요'}
              </Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },

  noti: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
    backgroundColor: COLORS.white,
  },

  notiUnread: {
    backgroundColor: COLORS.primaryLight,
  },

  iconCircle: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 18,
    backgroundColor: COLORS.white,
  },

  icon: {
    width: 20,
    height: 20,
    tintColor: COLORS.primary,
  },

  texts: {
    flex: 1,
    gap: 2,
  },

  title: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: 0,
    color: COLORS.text,
    includeFontPadding: false,
  },

  body: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: 0,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  time: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: 0,
    color: COLORS.textPlaceholder,
    includeFontPadding: false,
  },

  emptyContent: {
    flexGrow: 1,
  },

  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
