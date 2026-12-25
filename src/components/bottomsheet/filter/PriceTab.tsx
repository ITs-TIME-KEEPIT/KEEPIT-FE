import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

import { COLORS } from '../../../constants/colors';
import type { DetailFilter } from '../../../types/filter';

import TextInputField from '../../common/TextInputField';
import ChipButton from '../../common/ChipButton';
import ChipActiveButton from '../../common/ChipActiveButton';

type Price = DetailFilter['price'];

const QUICK_PRICES = [
  { label: '~1만원', min: 0, max: 10000 },
  { label: '1~3만원', min: 10000, max: 30000 },
  { label: '3~5만원', min: 30000, max: 50000 },
  { label: '5만원 이상', min: 50000, max: null },
] as const;

const formatNumber = (value: number) => value.toLocaleString('ko-KR');
const onlyDigits = (text: string) => text.replace(/\D/g, '');

interface PriceTabProps {
  price: Price;
  bounds?: { min: number; max: number }; // 등록된 옷의 최저가·최고가 (입력칸 기본 표시)
  onChange: (price: Price) => void;
}

export default function PriceTab({ price, bounds, onChange }: PriceTabProps) {
  const { min, max } = price;

  // 입력이 끝났을 때 최소가 최대보다 크면 두 값을 바꿈
  const swapIfReversed = () => {
    if (max !== null && min > max) onChange({ min: max, max: min });
  };

  return (
    <View style={styles.container}>
      <View style={styles.inputs}>
        <View style={styles.input}>
          <TextInputField
            label="최소"
            placeholder={bounds ? `${formatNumber(bounds.min)}원` : '0'}
            value={min === 0 ? '' : formatNumber(min)}
            onChangeText={(text) => onChange({ min: Number(onlyDigits(text)), max })}
            onBlur={swapIfReversed}
            keyboardType="number-pad"
          />
        </View>
        <Text style={styles.tilde}>~</Text>
        <View style={styles.input}>
          <TextInputField
            label="최대"
            placeholder={bounds ? `${formatNumber(bounds.max)}원` : '상한 없음'}
            value={max === null ? '' : formatNumber(max)}
            onChangeText={(text) => {
              const digits = onlyDigits(text);
              onChange({ min, max: digits ? Number(digits) : null });
            }}
            onBlur={swapIfReversed}
            keyboardType="number-pad"
          />
        </View>
      </View>

      <View style={styles.group}>
        <Text style={styles.groupTitle}>빠른 선택</Text>
        <View style={styles.chips}>
          {QUICK_PRICES.map((quick) => {
            const onPress = () => onChange({ min: quick.min, max: quick.max });
            return quick.min === min && quick.max === max ? (
              <ChipActiveButton key={quick.label} title={quick.label} onPress={onPress} />
            ) : (
              <ChipButton key={quick.label} title={quick.label} onPress={onPress} />
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 20,
  },

  group: {
    gap: 10,
  },

  groupTitle: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: 0,
    color: COLORS.text,
    includeFontPadding: false,
  },

  inputs: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 14,
  },

  input: {
    flex: 1,
  },

  // 입력 박스 세로 가운데에 맞춤
  tilde: {
    paddingBottom: 12,
    fontFamily: 'Pretendard-Regular',
    fontSize: 16,
    lineHeight: 22.4,
    letterSpacing: 0,
    color: COLORS.textSub,
    includeFontPadding: false,
  },

  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
});
