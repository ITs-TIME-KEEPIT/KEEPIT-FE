import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';

import { COLORS } from '../../constants/colors';

import BottomSheet from '../bottomsheet/BottomSheet';
import RadioInputField from '../common/RadioInputField';
import AreaInputField from '../common/AreaInputField';
import CtaButton from '../common/CtaButton';
import CtaDisabledButton from '../common/CtaDisabledButton';

// 거절 사유 (선택지 4개 - 피그마 기준). 순서는 서버 사유 코드와 맞춥니다
export const REJECT_REASONS = [
  '그 날짜엔 제가 입어야 해요',
  '옷 상태가 지금 빌려주기 어려워요',
  '거래 지역이 너무 멀어요',
  '기타 (직접 입력)',
] as const;
const ETC = REJECT_REASONS[3];

interface RejectReasonSheetProps {
  visible: boolean;
  onReject: (reason: string) => void;
  onClose: () => void;
}

export default function RejectReasonSheet({ visible, onReject, onClose }: RejectReasonSheetProps) {
  const [reason, setReason] = useState<(typeof REJECT_REASONS)[number] | null>(null);
  const [etcText, setEtcText] = useState('');

  // 다시 열면 처음부터 고르도록 초기화
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setReason(null);
      setEtcText('');
    }
  }

  const finalReason = reason === ETC ? etcText.trim() : reason;

  return (
    <BottomSheet
      reasonSheet
      visible={visible}
      title="거절하는 이유를 알려주세요"
      onClose={onClose}
      footer={
        finalReason ? (
          <CtaButton title="거절하기" onPress={() => onReject(finalReason)} />
        ) : (
          <CtaDisabledButton title="거절하기" />
        )
      }
    >
      <Text style={styles.description}>대여자에게 그대로 전달돼요</Text>

      <View style={styles.options}>
        {REJECT_REASONS.map((item) => (
          <RadioInputField
            key={item}
            label={item}
            selected={reason === item}
            onPress={() => setReason(item)}
          />
        ))}

        {/* 입력칸은 처음부터 보이고, 누르면 '기타'가 선택됨 */}
        <View style={styles.input}>
          <AreaInputField
            label=""
            placeholder="입력해주세요"
            value={etcText}
            onChangeText={setEtcText}
            onFocus={() => setReason(ETC)}
            maxLength={200}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  input: { marginTop: -8 },
  description: {
    marginTop: -12,
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: 0,
    color: COLORS.textPlaceholder,
    includeFontPadding: false,
  },

  options: {
    marginTop: -4,
    gap: 20,
  },
});
