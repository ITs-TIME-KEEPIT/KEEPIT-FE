import React, { useState } from 'react';
import { View, Text, Image, Pressable, ScrollView, StyleSheet, Alert } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MainTabScreenProps } from '../../navigation/RootNavigator';

import { profileFields, useMyProfile } from '../../api/members';
import { logout } from '../../api/auth';
import { API_DEMO_MODE } from '../../constants/demoMode';
import { DEMO_USERS } from '../../mocks/demoScenario';
import { COLORS } from '../../constants/colors';
import { useClothingItems } from '../../state/clothingStore';
import { findDemoUser, switchDemoUser, useRentalState } from '../../state/rentalStore';

import RoundImage from '../../components/common/RoundImage';
import Popup from '../../components/common/Popup';
import { ACTIVE_STAGES } from '../../utils/myClothes';

// 010-0000-0001 → 010-****-0001
const maskPhone = (phone?: string) =>
  phone ? (phone.startsWith('010-') ? phone.replace(/-(\d{4})-/, '-****-') : '****') : '-';

/* 하단 탭 '마이' (Figma F. 마이페이지) */
export default function MyPageScreen({ navigation }: MainTabScreenProps<'MyPage'>) {
  const { bottom } = useSafeAreaInsets();
  const { currentUserId, rentals } = useRentalState();
  const clothes = useClothingItems();
  const { profile, error, retry } = useMyProfile();
  const me = API_DEMO_MODE
    ? findDemoUser(currentUserId)
    : profile
      ? profileFields(profile)
      : undefined;
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [businessOpen, setBusinessOpen] = useState(false);

  const mine = rentals.filter(
    (rental) => rental.ownerId === currentUserId || rental.borrowerId === currentUserId,
  );
  const stats = !API_DEMO_MODE
    ? [
        { label: '등록한 옷', value: profile?.clothesCount ?? '-' },
        { label: '진행 중 거래', value: profile?.inProgressRentalCount ?? '-' },
        { label: '완료 거래', value: profile?.completedRentalCount ?? '-' },
      ]
    : [
        {
          label: '등록한 옷',
          value: clothes.filter((cloth) => cloth.ownerId === currentUserId && !cloth.deleted)
            .length,
        },
        {
          label: '진행 중 거래',
          value: mine.filter((rental) => ACTIVE_STAGES.includes(rental.stage)).length,
        },
        { label: '완료 거래', value: mine.filter((rental) => rental.stage === 'completed').length },
      ];

  // TODO: 약관 전문이 정해지면 상세 화면 연결
  const showTerms = () => Alert.alert('약관 보기', '약관 내용을 준비 중이에요.');

  const menuGroups = [
    {
      title: '거래 관리',
      menus: [
        { label: '내 등록 옷 관리', onPress: () => navigation.navigate('MyClothes') },
        { label: '받은 신청', onPress: () => navigation.navigate('ReceivedRequests') },
        { label: '거래 알림', onPress: () => navigation.navigate('Notifications') },
      ],
    },
    {
      title: '계정 관리',
      menus: [
        ...(!API_DEMO_MODE ? [{ label: '로그아웃', onPress: () => setLogoutOpen(true) }] : []),
        { label: '회원 탈퇴', onPress: () => navigation.navigate('Withdraw') },
      ],
    },
    {
      title: '서비스 안내',
      menus: [
        { label: '서비스 이용약관', onPress: showTerms },
        { label: '개인정보 처리방침', onPress: showTerms },
      ],
    },
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.titleBar}>
        <Text style={styles.title}>마이</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: 110 + bottom }]}>
        {error && (
          <Pressable onPress={retry}>
            <Text style={styles.sub}>프로필 불러오기 실패 · 다시 시도</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => navigation.navigate('ProfileSetup', { edit: true })}
          accessibilityRole="button"
          accessibilityLabel="프로필 수정"
          style={styles.profile}
        >
          <RoundImage size={56} source={me?.photoUri ? { uri: me.photoUri } : undefined} />
          <View style={styles.profileTexts}>
            <Text style={styles.name}>{me?.name ?? '-'}</Text>
            <Text style={styles.sub}>
              {me?.region.district ?? '-'} · {maskPhone(me?.phone)}
            </Text>
          </View>
          <Image
            source={require('../../../assets/icons/chevron-right.png')}
            style={styles.profileChevron}
            resizeMode="contain"
          />
        </Pressable>

        <View style={styles.stats}>
          {stats.map((stat) => (
            <Pressable
              key={stat.label}
              style={styles.stat}
              accessibilityRole="button"
              onPress={() =>
                stat.label === '등록한 옷'
                  ? navigation.navigate('MyClothes')
                  : navigation.navigate('MyTrades')
              }
            >
              <Text style={styles.statValue}>{stat.value}</Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </Pressable>
          ))}
        </View>

        {API_DEMO_MODE && (
          <View style={styles.demo}>
            <Text style={styles.demoTitle}>시연 계정</Text>
            {(['owner', 'borrower'] as const).map((role) => {
              const user = DEMO_USERS[role];
              const label = role === 'owner' ? '옷 등록자' : '옷 대여자';
              return (
                <MenuRow
                  key={user.id}
                  label={`${label} ${user.name} (${user.id})${user.id === currentUserId ? ' · 사용 중' : ''}`}
                  onPress={() => switchDemoUser(role)}
                />
              );
            })}
          </View>
        )}

        <View style={styles.menus}>
          {menuGroups.map((group) => (
            <View key={group.title} style={styles.menuGroup}>
              <Text style={styles.groupTitle}>{group.title}</Text>
              <View style={styles.groupMenus}>
                {group.menus.map((menu) => (
                  <MenuRow key={menu.label} label={menu.label} onPress={menu.onPress} />
                ))}
              </View>
            </View>
          ))}

          <View style={styles.business}>
            <Pressable
              onPress={() => setBusinessOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityState={{ expanded: businessOpen }}
              style={styles.menu}
            >
              <Text style={[styles.menuText, styles.businessTitle]}>KEEPIT 사업자 정보</Text>
              <Image
                source={require('../../../assets/icons/chevron-right.png')}
                style={[
                  styles.chevron,
                  styles.businessChevron,
                  businessOpen && styles.businessChevronOpen,
                ]}
                resizeMode="contain"
              />
            </Pressable>

            {businessOpen && (
              <View style={styles.businessBox}>
                <Text style={styles.businessText}>
                  <Text style={styles.businessLabel}>상호</Text> 소리나우 ·{' '}
                  <Text style={styles.businessLabel}>대표</Text> 최은서
                </Text>
                <Text style={styles.businessText}>
                  <Text style={styles.businessLabel}>사업자등록번호</Text> 278-15-03225 · 사업자정보
                  확인
                </Text>
                {/* TODO: 신고번호, 주소, 전화번호가 정해지면 교체 (Figma 임시 문구) */}
                <Text style={styles.businessText}>
                  <Text style={styles.businessLabel}>통신판매업 신고번호</Text> (신고 후 입력)
                </Text>
                <Text style={[styles.businessText, styles.businessLabel]}>
                  주소 · 전화번호 · es2k1004@naver.com
                </Text>
                <Text style={styles.businessText}>
                  <Text style={styles.businessLabel}>호스팅 서비스 제공</Text> Amazon Web Services
                </Text>
                <Text style={styles.businessText}>
                  소리나우는 통신판매중개자로서 거래 당사자가 아니며, 거래에 대한 책임은 각 회원에게
                  있습니다.
                </Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      <Popup
        visible={logoutOpen}
        title="로그아웃 하시겠어요?"
        description={'로그아웃 시 새로운 대여 신청이나 거래 관련\n알림을 받지 못할 수 있어요.'}
        primaryLabel="로그아웃"
        onPressPrimary={async () => {
          setLogoutOpen(false);
          try {
            await logout();
            navigation.getParent()?.reset({ index: 0, routes: [{ name: 'Onboarding' }] });
          } catch {
            Alert.alert('로그아웃', '로그인 정보를 지우지 못했어요. 다시 시도해주세요.');
          }
        }}
        secondaryLabel="취소"
        onPressSecondary={() => setLogoutOpen(false)}
        onClose={() => setLogoutOpen(false)}
      />
    </SafeAreaView>
  );
}

function MenuRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.menu}>
      <Text style={styles.menuText}>{label}</Text>
      <Image
        source={require('../../../assets/icons/chevron-right.png')}
        style={styles.chevron}
        resizeMode="contain"
      />
    </Pressable>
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

  body: {
    paddingTop: 8,
    paddingHorizontal: 20,
  },

  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 20,
  },

  profileChevron: {
    width: 24,
    height: 24,
    tintColor: COLORS.text,
  },

  profileTexts: {
    flex: 1,
  },

  name: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 16,
    lineHeight: 23.2,
    color: COLORS.text,
    includeFontPadding: false,
  },

  sub: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 13,
    lineHeight: 18.85,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  stats: {
    flexDirection: 'row',
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: COLORS.bgLight,
  },

  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },

  statValue: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 18,
    lineHeight: 26.1,
    color: COLORS.text,
    includeFontPadding: false,
  },

  statLabel: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  menus: {
    paddingTop: 36,
    paddingLeft: 4,
    marginRight: -4,
    gap: 24,
  },

  menuGroup: {
    gap: 8,
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.bgGray,
  },

  groupTitle: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 12,
    lineHeight: 17.4,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  groupMenus: {
    gap: 4,
  },

  menu: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
  },

  menuText: {
    flex: 1,
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.text,
    includeFontPadding: false,
  },

  business: {
    marginTop: -4,
    gap: 8,
  },

  businessTitle: {
    color: COLORS.textSub,
  },

  businessChevron: {
    tintColor: COLORS.textSub,
  },

  businessChevronOpen: {
    transform: [{ rotate: '-90deg' }],
  },

  businessBox: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    gap: 4,
    borderRadius: 12,
    backgroundColor: COLORS.bgLight,
  },

  businessText: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 12,
    lineHeight: 17.4,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  businessLabel: {
    fontFamily: 'Pretendard-Medium',
  },

  chevron: {
    width: 20,
    height: 20,
    tintColor: COLORS.text,
  },

  demo: {
    marginTop: 24,
    padding: 12,
    borderRadius: 12,
    backgroundColor: COLORS.bgGray,
  },

  demoTitle: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 12,
    lineHeight: 17.4,
    color: COLORS.textSub,
    includeFontPadding: false,
  },
});
