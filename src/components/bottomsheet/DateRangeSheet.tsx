import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';

import { MAX_RENTAL_DAYS } from '../../constants/clothing';
import { COLORS } from '../../constants/colors';
import type { DateRange } from '../../types/filter';
import { formatDate } from '../../utils/formatDate';

import BottomSheet from './BottomSheet';
import DateRangeCalendar from '../common/DateRangeCalendar';
import CtaButton from '../common/CtaButton';
import CtaDisabledButton from '../common/CtaDisabledButton';
import SecondaryButton from '../common/SecondaryButton';

interface DateRangeSheetProps {
  visible: boolean;
  value: DateRange;
  onApply: (range: DateRange) => void;
  onClose: () => void;
}

export default function DateRangeSheet({ visible, value, onApply, onClose }: DateRangeSheetProps) {
  const [start, setStart] = useState<Date | null>(value?.start ?? null);
  const [end, setEnd] = useState<Date | null>(value?.end ?? null);

  // 열릴 때마다 적용된 기간을 복사해서 편집 (닫으면 버려짐)
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setStart(value?.start ?? null);
      setEnd(value?.end ?? null);
    }
  }

  return (
    <BottomSheet
      visible={visible}
      title="언제 빌릴까요?"
      onClose={onClose}
      footer={
        start && end ? (
          <CtaButton title="이 날짜로 보기" onPress={() => onApply({ start, end })} />
        ) : (
          <CtaDisabledButton title="이 날짜로 보기" />
        )
      }
    >
      {/* 열릴 때마다 새로 그려서 달력이 받는 날이 있는 달부터 보이도록 */}
      {visible && (
        <DateRangeCalendar
          start={start}
          end={end}
          maxDays={MAX_RENTAL_DAYS}
          onChange={(s, e) => {
            setStart(s);
            setEnd(e);
          }}
        />
      )}

      <View style={styles.summary}>
        <Text style={styles.summaryText}>받는 날 {start ? formatDate(start) : '-'}</Text>
        <Text style={styles.summaryText}>돌려주는 날 {end ? formatDate(end) : '-'}</Text>
      </View>
      {value && <SecondaryButton title="날짜 초기화" onPress={() => onApply(null)} />}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  summary: {
    flexDirection: 'row',
    gap: 16,
  },

  summaryText: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: 0,
    color: COLORS.text,
    includeFontPadding: false,
  },
});
