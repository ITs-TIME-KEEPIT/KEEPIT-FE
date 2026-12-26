import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import type { Availability } from '../../api/clothing';

type Props = {
  price?: number;
  shipping: boolean;
  fee?: number;
  laundry?: string;
  district?: string;
  schedule?: Availability;
  period?: string;
};

function ranges(from: string, to: string, blocked: { date: string }[]) {
  const unavailable = new Set(blocked.map((item) => item.date));
  const spans: string[] = [];
  let first = '',
    last = '';
  function flush() {
    if (first) spans.push(first === last ? first : first + ' ~ ' + last);
    first = '';
  }
  // 날짜 전용 값이므로 기기의 시간대와 무관하게 하루씩 이동합니다.
  const end = Date.parse(to);
  for (let day = Date.parse(from); day <= end; day += 86400000) {
    const date = new Date(day).toISOString().slice(0, 10);
    if (unavailable.has(date)) {
      flush();
      continue;
    }
    last = date.slice(5).replace('-', '.');
    if (!first) first = last;
  }
  flush();
  return spans.join(', ') || '가능한 날짜 없음';
}

export function availablePeriod(schedule: Availability) {
  if (!schedule.rentable) return '대여 중지';
  const direct = ranges(schedule.from, schedule.to, schedule.directUnavailableDates);
  if (!schedule.deliveryAvailable) return direct;
  const shipping = ranges(schedule.from, schedule.to, schedule.deliveryUnavailableDates);
  return direct === shipping ? direct : '직거래 ' + direct + '\n택배 ' + shipping;
}

const won = (value?: number) =>
  value === undefined || !Number.isFinite(value) ? '-' : value.toLocaleString('ko-KR') + '원';
export default function RentalInfoCard({
  price,
  shipping,
  fee,
  laundry,
  district,
  schedule,
  period,
}: Props) {
  const rows = [
    ['대여료', won(price)],
    [
      '택배비',
      shipping ? (fee === undefined ? '-' : won(fee) + ' (편도 · 택배 선택 시)') : '택배 불가',
    ],
    ['세탁', laundry ?? '-'],
    [
      '거래 방식',
      '직거래' + (district ? ' (' + district + ')' : '') + (shipping ? ' · 택배 가능' : ''),
    ],
    ['대여 가능 기간', schedule ? availablePeriod(schedule) : (period ?? '-')],
  ];
  return (
    <View style={styles.card}>
      <Text style={styles.title}>대여 정보</Text>
      {/* Figma: 첫 줄인 대여료만 강조 */}
      {rows.map(([label, value], index) => (
        <View key={label} style={styles.row}>
          <Text style={[styles.label, index === 0 && styles.primary]}>{label}</Text>
          <Text style={[styles.value, index === 0 && styles.primaryValue]}>{value}</Text>
        </View>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  card: { paddingVertical: 16, paddingHorizontal: 4, gap: 16 },
  title: {
    fontFamily: 'Pretendard-SemiBold',
    fontSize: 15,
    lineHeight: 21.75,
    color: COLORS.text,
    marginBottom: 4,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  label: { fontFamily: 'Pretendard-Medium', fontSize: 14, lineHeight: 20.3, color: COLORS.textSub },
  primary: { color: COLORS.primary },
  primaryValue: { fontFamily: 'Pretendard-SemiBold', color: COLORS.primary },
  value: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    lineHeight: 20.3,
    color: COLORS.text,
    textAlign: 'right',
    flexShrink: 1,
  },
});
