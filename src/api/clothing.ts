import { useEffect, useState, useSyncExternalStore } from 'react';
import { API_DEMO_MODE } from '../constants/demoMode';
import { getRentalState } from '../state/rentalStore';
import { apiDelete, apiGet, apiPatch } from './client';
import { MOCK_CLOTH_ITEMS } from '../mocks/clothItems';
import { useClothingItems } from '../state/clothingStore';
import type { ClothItem } from '../types/clothing';
import type { Region, Sido } from '../constants/regions';
import type { ColorKey, Size } from '../constants/clothing';

export const categories = {
  TOP: '상의',
  BOTTOM: '하의',
  DRESS: '원피스',
  OUTER: '아우터',
  ACC: '잡화',
} as const;

export const measurementLabels = {
  totalLength: '총장',
  shoulderWidth: '어깨너비',
  chestWidth: '가슴단면',
  sleeveLength: '소매길이',
  waistWidth: '허리단면',
  hipWidth: '엉덩이단면',
  thighWidth: '허벅지단면',
  hemWidth: '밑단단면',
} as const;

export type Card = {
  clothesId: number;
  thumbnailUrl?: string;
  title: string;
  category: keyof typeof categories;
  size: Size;
  region: { regionId: number; sido: string; sigungu: string };
  rentalFee: number;
  laundryBy: 'BORROWER' | 'OWNER';
  deliveryAvailable: boolean;
  createdAt?: string;
};

export type ClothingDetailResponse = Omit<Card, 'thumbnailUrl'> & {
  status: 'AVAILABLE' | 'PAUSED';
  description?: string;
  measurement?: Partial<Record<keyof typeof measurementLabels, number | null>>;
  colors?: Uppercase<ColorKey>[];
  hasDefect: boolean;
  defectDescription?: string;
  deliveryFee?: number | null;
  laundryMethod?: 'DRY_CLEAN' | 'DISCUSS';
  unavailablePeriods?: { startDate: string; endDate: string }[];
  photos?: {
    photoId: number;
    description?: string | null;
    photoPart: 'FRONT' | 'BACK' | 'LABEL' | 'DETAIL' | 'DEFECT';
    sortOrder: number;
    imageUrl: string;
  }[];
  owner: { userId: number; nickname: string; profileImageUrl?: string | null };
};

export type Availability = {
  from: string;
  to: string;
  rentable: boolean;
  deliveryAvailable: boolean;
  maxRentalDays: number;
  directUnavailableDates: { date: string }[];
  deliveryUnavailableDates: { date: string }[];
};

export const serverClothesId = (id: string) => /^server-clothes:([1-9]\d*)$/.exec(id)?.[1];

const provinceAliases: Record<Sido, string[]> = {
  서울: ['서울', '서울시', '서울특별시'],
  경기: ['경기', '경기도'],
  인천: ['인천', '인천시', '인천광역시'],
};
const regionIds = new Map<string, Set<number>>();

// 서버 시/도 이름('서울특별시' 등) -> 앱의 시/도 키
export const toSido = (name: string) =>
  (Object.keys(provinceAliases) as Sido[]).find((key) => provinceAliases[key].includes(name));

function rememberRegion(region: Card['region']) {
  const sido = toSido(region.sido);
  if (!sido || !Number.isSafeInteger(region.regionId) || region.regionId <= 0) return;
  const key = sido + '/' + region.sigungu;
  const ids = regionIds.get(key) ?? new Set<number>();
  ids.add(region.regionId);
  regionIds.set(key, ids);
}

export async function findClothingRegionId(region: NonNullable<Region>) {
  const key = region.sido + '/' + region.district;
  const config = process.env.EXPO_PUBLIC_CLOTHING_REGION_IDS;
  if (config) {
    let configured: unknown;
    try {
      configured = (JSON.parse(config) as Record<string, unknown>)?.[key];
    } catch {
      throw new Error('서버 지역 ID 설정이 올바른 JSON이 아니에요.');
    }
    if (
      typeof configured === 'number' &&
      Number.isSafeInteger(configured) &&
      configured > 0 &&
      configured <= 2147483647
    ) {
      return configured;
    }
  }
  if (!regionIds.has(key)) await (catalogRequest ?? getCatalog());
  const ids = regionIds.get(key);
  if (ids?.size === 1) return [...ids][0];
  throw new Error('선택한 지역의 서버 ID를 확인할 수 없어요. 서버 지역 ID 목록을 확인해주세요.');
}

export function toCard(card: Card): ClothItem {
  return {
    id: 'server-clothes:' + card.clothesId,
    title: card.title,
    region: card.region.sigungu,
    category: categories[card.category],
    size: card.size,
    colors: [],
    price: card.rentalFee,
    laundryIncluded: card.laundryBy === 'OWNER',
    shippingAvailable: card.deliveryAvailable,
    imageUrl: card.thumbnailUrl || undefined,
    detail: {
      ownerName: '',
      postedLabel: card.createdAt?.slice(0, 10),
      region: { sido: card.region.sido, district: card.region.sigungu },
    },
  };
}

export async function withRegion(filters: string, region?: Region) {
  if (!region) return filters;
  const id = await findClothingRegionId(region);
  return (filters ? filters + '&' : '') + 'regionId=' + id;
}
async function getCatalog(filters = '') {
  const demoUserId = API_DEMO_MODE ? getRentalState().currentUserId : undefined;
  const items = new Map<string, ClothItem>();
  // Swagger 기준 cursor 방식: 처음엔 cursor 없이, 다음 묶음은 응답의 nextCursor로 요청합니다
  let cursor: number | undefined;
  let hasNext: boolean;
  const seenCursors = new Set<number>();
  do {
    const result = await apiGet<{ content: Card[]; nextCursor?: number; hasNext: boolean }>(
      '/api/v1/clothes?' +
        (filters ? filters + '&' : '') +
        'size=50' +
        (cursor === undefined ? '' : '&cursor=' + cursor),
    );
    if (demoUserId && demoUserId !== getRentalState().currentUserId) return [];
    if (
      result.hasNext &&
      (!result.content.length ||
        !Number.isSafeInteger(result.nextCursor) ||
        result.nextCursor === undefined ||
        seenCursors.has(result.nextCursor))
    ) {
      throw new Error('옷 목록 페이지 정보가 올바르지 않습니다.');
    }
    for (const card of result.content) {
      rememberRegion(card.region);
      const item = toCard(card);
      if (!items.has(item.id)) items.set(item.id, item);
    }
    cursor = result.nextCursor;
    if (cursor !== undefined) seenCursors.add(cursor);
    hasNext = result.hasNext;
  } while (hasNext);
  return [...items.values()];
}

let catalogRequest: Promise<ClothItem[]> | undefined;

// 내 옷을 바꾸면 화면에 남아 있는 홈, 검색 목록도 다시 불러옵니다
let catalogVersion = 0;
const catalogListeners = new Set<() => void>();
const subscribeCatalog = (listener: () => void) => {
  catalogListeners.add(listener);
  return () => {
    catalogListeners.delete(listener);
  };
};
export function refreshCatalog() {
  catalogRequest = undefined;
  catalogVersion += 1;
  catalogListeners.forEach((listener) => listener());
}

const mockIds = new Set(MOCK_CLOTH_ITEMS.map((item) => item.id));

export function useClothingCatalog(filters: string | null = '', region?: Region) {
  const local = useClothingItems();
  const [result, setResult] = useState<{ key: string; catalog?: ClothItem[]; error?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const version = useSyncExternalStore(
    subscribeCatalog,
    () => catalogVersion,
    () => catalogVersion,
  );

  const key = JSON.stringify([filters, region, attempt, version]);
  const current = result?.key === key ? result : undefined;
  const catalog = current?.catalog;
  useEffect(() => {
    if (filters === null) return;
    let active = true;
    const request =
      filters || region
        ? withRegion(filters, region).then((query) => getCatalog(query))
        : API_DEMO_MODE
          ? getCatalog()
          : (catalogRequest ??= getCatalog().finally(() => {
              catalogRequest = undefined;
            }));
    request.then(
      (items) => {
        if (!active) return;
        setResult({ key, catalog: items });
      },
      () => {
        if (active) setResult({ key, error: true });
      },
    );
    return () => {
      active = false;
    };
  }, [key, filters, region]);

  const items = API_DEMO_MODE
    ? (catalog ?? [])
    : catalog
      ? [...local.filter((item) => !mockIds.has(item.id)), ...catalog]
      : current?.error
        ? local
        : [];
  return {
    items,
    catalog,
    catalogError: current?.error,
    loading: filters !== null && !current,
    retryCatalog: () => {
      setAttempt((value) => value + 1);
    },
  };
}

export const getClothingDetailResponse = (id: string) =>
  apiGet<ClothingDetailResponse>('/api/v1/clothes/' + id);

export function laundryText(by: 'OWNER' | 'BORROWER', method?: 'DRY_CLEAN' | 'DISCUSS') {
  return (
    (by === 'OWNER' ? '빌려준 사람' : '빌린 사람') +
    ' · ' +
    (method === 'DISCUSS' ? '협의' : '드라이클리닝')
  );
}
export async function getClothingDetail(id: string): Promise<ClothItem> {
  const clothing = await getClothingDetailResponse(id);
  const card = toCard(clothing);
  const photos = [...(clothing.photos ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const regularPhotos = photos.filter((photo) => photo.photoPart !== 'DEFECT');
  const defectPhotos = photos.filter((photo) => photo.photoPart === 'DEFECT');
  const measurements: Record<string, number> = {};
  for (const [field, label] of Object.entries(measurementLabels)) {
    const value = clothing.measurement?.[field as keyof typeof measurementLabels];
    if (typeof value === 'number') measurements[label] = value;
  }

  return {
    ...card,
    colors: (clothing.colors ?? []).map((color) => color.toLowerCase() as ColorKey),
    ownerId: clothing.owner.userId ? String(clothing.owner.userId) : undefined,
    hidden: clothing.status === 'PAUSED',
    detail: {
      ...card.detail,
      ownerName: clothing.owner.nickname,
      ownerPhoto: clothing.owner.profileImageUrl ?? undefined,
      description: clothing.description,
      shippingFee: clothing.deliveryFee ?? undefined,
      laundry: laundryText(clothing.laundryBy, clothing.laundryMethod),
      measurements,
      unavailablePeriods: clothing.unavailablePeriods ?? [],
      photoUris: regularPhotos.map((photo) => photo.imageUrl),
      photoDescriptions: regularPhotos.map((photo) => photo.description ?? ''),
      defect: clothing.hasDefect
        ? {
            description: clothing.defectDescription ?? '',
            photoDescriptions: defectPhotos.map((photo) => photo.description ?? ''),
            photoUris: defectPhotos.map((photo) => photo.imageUrl),
          }
        : undefined,
    },
  };
}

export const getClothingAvailability = (id: string, range?: { from: string; to: string }) =>
  apiGet<Availability>('/api/v1/clothes/' + id + '/availability', range);

export function useServerClothing(id: string | undefined, loadSchedule = true) {
  const [detail, setDetail] = useState<{ id: string; item?: ClothItem }>();
  const [availability, setAvailability] = useState<{ id: string; data?: Availability }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id) return;
    let active = true;
    getClothingDetail(id).then(
      (item) => {
        if (active) setDetail({ id, item });
      },
      () => {
        if (active) setDetail({ id });
      },
    );
    if (loadSchedule)
      getClothingAvailability(id).then(
        (data) => {
          if (active) setAvailability({ id, data });
        },
        () => {
          if (active) setAvailability({ id });
        },
      );
    return () => {
      active = false;
    };
  }, [id, attempt, loadSchedule]);

  const current = detail?.id === id ? detail : undefined;
  const schedule = availability?.id === id ? availability : undefined;
  return {
    item: current?.item,
    detailError: !!current && !current.item,
    schedule: schedule?.data,
    scheduleError: !!schedule && !schedule.data,
    retry: () => {
      setDetail(undefined);
      setAvailability(undefined);
      setAttempt((value) => value + 1);
    },
  };
}

export type MyClothingResponse = {
  clothesId: number;
  thumbnailUrl: string | null;
  title: string;
  status: 'AVAILABLE' | 'PAUSED';
  receivedRequestCount: number; // 지금 수락할 수 있는 대기 신청만
  pendingResponseDeadline: string | null;
  inProgressRentals: { startDate: string; endDate: string }[]; // 수락 이후 반납 확인 전 거래
  lastCompletedAt: string | null;
};

/* 내 옷 목록 (MYP-610). 최신 등록순, 삭제한 옷 제외 */
export async function getMyClothes() {
  const items: MyClothingResponse[] = [];
  let cursor: number | undefined;
  let hasNext: boolean;
  do {
    const result = await apiGet<{
      content: MyClothingResponse[];
      nextCursor: number | null;
      hasNext: boolean;
    }>('/api/v1/users/me/clothes', { cursor, size: 50 });
    if (result.hasNext && (!result.content.length || result.nextCursor === null)) {
      throw new Error('내 옷 목록 페이지 정보가 올바르지 않습니다.');
    }
    items.push(...result.content);
    cursor = result.nextCursor ?? undefined;
    hasNext = result.hasNext;
  } while (hasNext);
  return items;
}

/* 대여 중지, 재개 (MYP-610). 이미 수락된 거래는 그대로 진행됩니다 */
export async function setClothingRentalStatus(id: number, status: 'AVAILABLE' | 'PAUSED') {
  await apiPatch(`/api/v1/clothes/${id}/rental-status`, { status });
  refreshCatalog();
}

/* 옷 삭제 (MYP-610). 진행 중인 거래가 있으면 서버가 거절합니다 */
export async function deleteClothing(id: number) {
  await apiDelete(`/api/v1/clothes/${id}`);
  refreshCatalog();
}
