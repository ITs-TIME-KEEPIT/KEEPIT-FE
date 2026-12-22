import type { MyClothingResponse } from '../api/clothing';
import type { Rental } from '../types/rental';
import { hoursUntil } from './tradeStage';

// 수락 후 ~ 거래 완료 전 (진행 중 거래)
export const ACTIVE_STAGES: Rental['stage'][] = ['accepted', 'handed-over', 'received', 'returned'];

export const hasActiveTrade = (rentals: Rental[], clothId: string) =>
  rentals.some((r) => r.clothId === clothId && ACTIVE_STAGES.includes(r.stage));

// 내 옷 카드 상태 뱃지. 서버는 상태 문구 대신 개수와 기한만 줍니다
export function myClothingBadge(cloth: MyClothingResponse) {
  if (cloth.inProgressRentals.length) return { label: '거래 중', tone: 'primary' as const };
  if (cloth.status === 'PAUSED') return { label: '대여 중지', tone: 'gray' as const };
  if (cloth.receivedRequestCount && cloth.pendingResponseDeadline)
    return {
      label: `신청 · 응답 대기 ${hoursUntil(cloth.pendingResponseDeadline)}시간`,
      tone: 'alert' as const,
    };
  return { label: '대여 가능', tone: 'primary' as const };
}
