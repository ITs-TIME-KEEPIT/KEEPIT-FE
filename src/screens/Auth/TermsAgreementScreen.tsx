import React, { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { View, Text, Image, Pressable, ScrollView, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image as ExpoImage } from 'expo-image';

import type { RootStackParamList } from '../../navigation/RootNavigator';
import { COLORS } from '../../constants/colors';

import Header from '../../components/common/Header';
import CheckInputField from '../../components/common/CheckInputField';
import CheckOnInputField from '../../components/common/CheckOnInputField';
import CtaButton from '../../components/common/CtaButton';
import CtaDisabledButton from '../../components/common/CtaDisabledButton';

const TERMS = [
  '[필수] 만 14세 이상이에요',
  '[필수] 서비스 이용약관 동의',
  '[필수] 개인정보 수집·이용 동의',
  '[필수] 휴대폰 번호 제공 동의',
];

/* 신규 회원 약관 동의, 다음은 프로필 설정 (Figma 약관 동의) */
export default function TermsAgreementScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'TermsAgreement'>) {
  const [agreed, setAgreed] = useState(TERMS.map(() => false));
  const allAgreed = agreed.every(Boolean);
  // 연령과 휴대폰 번호 제공 동의도 화면에서 필수로 확인합니다.
  const [, termsAgreed, privacyAgreed] = agreed;

  const toggleAll = () => setAgreed(TERMS.map(() => !allAgreed));
  const toggle = (index: number) =>
    setAgreed((prev) => prev.map((value, i) => (i === index ? !value : value)));

  const AllCheck = allAgreed ? CheckOnInputField : CheckInputField;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header type="close" title="약관 동의" onPressLeft={() => navigation.goBack()} />

      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <View style={styles.intro}>
          <ExpoImage
            source={require('../../../assets/icons/logo.svg')}
            style={styles.logo}
            contentFit="contain"
          />
          <View style={styles.introTexts}>
            <Text style={styles.title}>KEEPIT 서비스 이용을 위해 동의해 주세요</Text>
            <Text style={styles.description}>필수 항목에 동의해야 이용 가능해요</Text>
          </View>
        </View>

        <View style={styles.allBox}>
          <AllCheck label="필수 항목 모두 체크하기" onPress={toggleAll} />
        </View>

        <View style={styles.terms}>
          {TERMS.map((term, index) => {
            const Check = agreed[index] ? CheckOnInputField : CheckInputField;
            return (
              <View key={term} style={styles.termRow}>
                <Check label={term} onPress={() => toggle(index)} />
                {/* TODO: 약관 전문이 정해지면 상세 화면 연결 */}
                <Pressable
                  onPress={() => Alert.alert('약관 보기', '약관 내용을 준비 중이에요.')}
                  accessibilityRole="button"
                  accessibilityLabel={`${term} 내용 보기`}
                  hitSlop={10}
                >
                  <Image
                    source={require('../../../assets/icons/chevron-right.png')}
                    style={styles.chevron}
                    resizeMode="contain"
                  />
                </Pressable>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.bottomCta}>
        {allAgreed ? (
          <CtaButton
            title="다음"
            onPress={() =>
              navigation.navigate('ProfileSetup', { consent: { termsAgreed, privacyAgreed } })
            }
          />
        ) : (
          <CtaDisabledButton title="다음" />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },

  scroll: {
    flex: 1,
  },

  body: {
    paddingTop: 39,
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 24,
  },

  intro: {
    paddingHorizontal: 12,
    gap: 12,
  },

  logo: {
    width: 131,
    height: 43,
  },

  introTexts: {
    gap: 4,
  },

  title: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 16,
    lineHeight: 23.2,
    color: COLORS.text,
    includeFontPadding: false,
  },

  description: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  allBox: {
    height: 54,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: COLORS.bgLight,
  },

  terms: {
    paddingLeft: 12,
    gap: 21,
  },

  termRow: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  chevron: {
    width: 20,
    height: 20,
    tintColor: COLORS.text,
  },

  bottomCta: {
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 32,
    backgroundColor: COLORS.white,
  },
});
