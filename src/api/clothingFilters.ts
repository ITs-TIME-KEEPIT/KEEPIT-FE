import { apiGet } from './client';
import type { Category } from '../constants/clothing';
import type { Region } from '../constants/regions';
import { useEffect, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import {
  categories,
  withRegion,
  getClothingAvailability,
  getClothingDetail,
  serverClothesId,
} from './clothing';
import type { ClothItem } from '../types/clothing';
import type { DateRange, DetailFilter } from '../types/filter';
import { rentalDays, toApiDate } from '../utils/formatDate';

type Match = { colors?: ClothItem['colors']; available: boolean };

export function useClothingFilterData(items: ClothItem[], range: DateRange, loadColors: boolean) {
  const focused = useIsFocused();
  const from = range ? toApiDate(range.start) : undefined;
  const to = range ? toApiDate(range.end) : undefined;
  const days = range ? rentalDays(range.start, range.end) : 0;
  const ids =
    range || loadColors
      ? items
          .map((item) => serverClothesId(item.id))
          .filter(Boolean)
          .join(',')
      : '';
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([ids, from, to, days, loadColors, attempt]);
  const [result, setResult] = useState<{
    key: string;
    matches: Map<string, Match>;
    error: boolean;
  }>();

  useEffect(() => {
    if (!ids || !focused) return;
    let active = true;

    async function load() {
      const matches = new Map<string, Match>();
      let error = false;
      const candidates = ids.split(',');
      // 한 번에 확인하는 옷의 수를 제한합니다.
      for (let offset = 0; active && offset < candidates.length; offset += 5) {
        await Promise.all(
          candidates.slice(offset, offset + 5).map(async (id) => {
            const [detail, schedule] = await Promise.allSettled([
              loadColors ? getClothingDetail(id) : undefined,
              from && to ? getClothingAvailability(id, { from, to }) : undefined,
            ]);
            const availability = schedule.status === 'fulfilled' ? schedule.value : undefined;
            error ||= detail.status === 'rejected' || schedule.status === 'rejected';
            matches.set(id, {
              colors: detail.status === 'fulfilled' ? detail.value?.colors : undefined,
              available:
                !from ||
                (!!availability &&
                  availability.rentable &&
                  days <= availability.maxRentalDays &&
                  (!availability.directUnavailableDates.length ||
                    (availability.deliveryAvailable &&
                      !availability.deliveryUnavailableDates.length))),
            });
          }),
        );
      }
      if (active) setResult({ key, matches, error });
    }

    void load();
    return () => {
      active = false;
    };
  }, [days, focused, from, ids, key, loadColors, to]);

  const current = result?.key === key ? result : undefined;
  const filteredItems = items.flatMap((item) => {
    const id = serverClothesId(item.id);
    if (id) {
      const match = current?.matches.get(id);
      if (range && !match?.available) return [];
      return [match?.colors ? { ...item, colors: match.colors } : item];
    }
    if (from && to) {
      const period = item.detail?.unavailablePeriod;
      const periods =
        item.detail?.unavailablePeriods ??
        (period
          ? [
              {
                startDate: toApiDate(new Date(period.start)),
                endDate: toApiDate(new Date(period.end)),
              },
            ]
          : []);
      if (periods.some(({ startDate, endDate }) => startDate <= to && from <= endDate)) return [];
    }
    return [item];
  });

  return {
    filteredItems,
    loading: !!ids && !current,
    error: current?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}

export type FilterContext = {
  category: Category | '전체';
  dateRange: DateRange;
  region?: Region;
  keyword?: string;
};

// 목록과 개수 요청은 커서와 페이지 크기를 제외한 모든 조건을 공유합니다.
export function clothingQuery(
  { category, dateRange, keyword }: FilterContext,
  filter: DetailFilter,
) {
  const params = new URLSearchParams();
  const code = Object.entries(categories).find(([, name]) => name === category)?.[0];
  if (code) params.append('category', code);
  if (keyword?.trim()) params.append('keyword', keyword.trim());
  for (const size of filter.sizes) params.append('sizes', size);
  for (const color of filter.colors) params.append('colors', color.toUpperCase());
  const { min, max } = filter.price;
  const low = max === null ? min : Math.min(min, max);
  if (low > 0) params.append('minFee', String(low));
  if (max !== null) params.append('maxFee', String(Math.max(min, max)));
  if (dateRange) {
    params.append('startDate', toApiDate(dateRange.start));
    params.append('endDate', toApiDate(dateRange.end));
  }
  return params.toString();
}

export async function countClothes(filters: string, region?: Region) {
  const params = await withRegion(filters, region);
  const { count } = await apiGet<{ count: number }>(
    '/api/v1/clothes/count' + (params ? '?' + params : ''),
  );
  return count;
}
export function useClothingCount(context: FilterContext, filter: DetailFilter, enabled: boolean) {
  const { region } = context;
  const filters = clothingQuery(context, filter);
  const key = JSON.stringify([filters, region]);
  const [result, setResult] = useState<{ key: string; count?: number }>();
  const focused = useIsFocused();
  useEffect(() => {
    if (!enabled || !focused) return;
    let active = true;
    const timer = setTimeout(() => {
      countClothes(filters, region).then(
        (count) => {
          if (active) setResult({ key, count });
        },
        () => {
          if (active) setResult({ key });
        },
      );
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [enabled, focused, key, filters, region]);
  return enabled && result?.key === key ? result.count : undefined;
}
