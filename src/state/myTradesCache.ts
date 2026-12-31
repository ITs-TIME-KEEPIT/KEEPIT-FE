import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { getMyRentals, isRentalPage } from '../api/rental';
import { API_DEMO_MODE } from '../constants/demoMode';

export type MyTrades = Awaited<ReturnType<typeof getMyRentals>>;
const pending = new Map<string, Promise<MyTrades>>();

function storageKey(userId: string) {
  return `keepit.trades.v2.${API_DEMO_MODE ? 'demo' : 'member'}.${userId}`;
}

export async function readMyTrades(userId: string): Promise<MyTrades | undefined> {
  if (Platform.OS === 'web') return;
  try {
    const raw = await SecureStore.getItemAsync(storageKey(userId));
    if (!raw) return;
    const data = JSON.parse(raw);
    if (isRentalPage(data?.BORROWER) && isRentalPage(data?.OWNER)) return data;
  } catch {
    // 저장소를 읽지 못해도 서버 조회는 계속합니다.
  }
}

// 같은 계정의 진입과 당겨서 새로고침이 겹치면 진행 중인 조회를 공유합니다.
export function loadMyTrades(userId: string): Promise<MyTrades> {
  const key = storageKey(userId);
  const current = pending.get(key);
  if (current) return current;

  const request = getMyRentals()
    .then(async (trades) => {
      if (Platform.OS !== 'web') {
        try {
          await SecureStore.setItemAsync(key, JSON.stringify(trades));
        } catch {
          // 기기의 저장 용량 제한과 무관하게 최신 목록을 표시합니다.
        }
      }
      return trades;
    })
    .finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
