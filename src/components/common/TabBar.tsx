import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, View, Text, Image, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../constants/colors';

export type TabKey = 'home' | 'trade' | 'my';

interface TabBarProps {
  active: TabKey;
  onPressTab: (key: TabKey) => void;
}

const TABS = [
  { key: 'home', label: '홈', icon: require('../../../assets/icons/home.png') },
  { key: 'trade', label: '내 거래', icon: require('../../../assets/icons/list.png') },
  { key: 'my', label: '마이', icon: require('../../../assets/icons/user.png') },
] as const;

const MARGIN = 25; // 화면 좌우, 아래 간격을 같게 맞춤

// 안드로이드는 시스템 내비게이션 버튼에 가리지 않게 그 위로 올림
export const tabBarBottom = (inset: number) =>
  Platform.OS === 'ios' ? MARGIN : Math.max(inset, MARGIN);

const INSET = 4; // 컨테이너 안쪽 여백 (선택 배경 위치 계산에 사용)

export default function TabBar({ active, onPressTab }: TabBarProps) {
  const { bottom } = useSafeAreaInsets();
  const [tabWidth, setTabWidth] = useState(0);
  const translateX = useState(() => new Animated.Value(0))[0];
  const placed = useRef(false);
  const index = TABS.findIndex((tab) => tab.key === active);

  // 선택 배경을 탭 사이로 미끄러지게 이동. 처음 그릴 때는 애니메이션 없이 제자리에
  useEffect(() => {
    if (!tabWidth) return;
    if (!placed.current) {
      placed.current = true;
      translateX.setValue(index * tabWidth);
      return;
    }
    Animated.spring(translateX, {
      toValue: index * tabWidth,
      useNativeDriver: true,
      speed: 20,
      bounciness: 4,
    }).start();
  }, [index, tabWidth, translateX]);

  return (
    <View
      onLayout={(event) => setTabWidth((event.nativeEvent.layout.width - INSET * 2) / TABS.length)}
      style={[
        styles.container,
        {
          bottom: tabBarBottom(bottom),
        },
      ]}
    >
      {tabWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[styles.indicator, { width: tabWidth, transform: [{ translateX }] }]}
        />
      )}

      {TABS.map(({ key, label, icon }) => {
        const isActive = key === active;
        const color = isActive ? COLORS.text : COLORS.textPlaceholder;

        return (
          <Pressable
            key={key}
            onPress={() => onPressTab(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            style={styles.tab}
          >
            <Image source={icon} style={[styles.icon, { tintColor: color }]} resizeMode="contain" />
            <Text style={[styles.label, isActive && styles.labelActive, { color }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: MARGIN,
    right: MARGIN,
    height: 68,
    padding: INSET,
    borderRadius: 40,
    flexDirection: 'row',

    backgroundColor: COLORS.glassTab,
    borderTopWidth: 1,
    borderTopColor: COLORS.glassLine,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 8,
  },

  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },

  indicator: {
    position: 'absolute',
    top: INSET,
    bottom: INSET,
    left: INSET,
    borderRadius: 32,
    backgroundColor: COLORS.glassActive,
  },

  icon: {
    width: 24,
    height: 24,
  },

  label: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: 0,
    includeFontPadding: false,
  },

  labelActive: {
    fontFamily: 'Pretendard-SemiBold',
  },
});

/* 
TabBar 사용법 - 최종 배포 시 주석은 삭제 예정

하단 탭바. 홈 / 내 거래 / 마이 3개 탭. 하단 SafeArea(홈 인디케이터) 여백은 자동 포함됩니다.

import TabBar, { TabKey } from '../../components/common/TabBar';

const [tab, setTab] = useState<TabKey>('home');

<TabBar active={tab} onPressTab={setTab} />
*/
