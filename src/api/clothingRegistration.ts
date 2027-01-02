import { Platform } from 'react-native';
import { REQUIRED_PHOTO_PARTS } from '../components/camera/photoPolicy';
import { REGIONS, type Region } from '../constants/regions';
import type { ColorKey } from '../constants/clothing';
import type { RegistrationDraft } from '../types/registration';
import {
  createRegistrationDraft,
  MEASUREMENT_LABELS,
  registrationErrors,
} from '../utils/registration';
import { apiPost, apiPut } from './client';
import {
  categories as categoryLabels,
  findClothingRegionId,
  getClothingDetailResponse,
  measurementLabels,
  refreshCatalog,
  toSido,
  type ClothingDetailResponse,
} from './clothing';
import { toApiDate } from '../utils/formatDate';
import { parseDay } from '../utils/tradeStage';

const categories = { 상의: 'TOP', 하의: 'BOTTOM', 원피스: 'DRESS', 아우터: 'OUTER', 잡화: 'ACC' };
const measurementFields: Record<string, string> = {
  총장: 'totalLength',
  어깨너비: 'shoulderWidth',
  가슴단면: 'chestWidth',
  소매길이: 'sleeveLength',
  허리단면: 'waistWidth',
  엉덩이단면: 'hipWidth',
  허벅지단면: 'thighWidth',
  밑단단면: 'hemWidth',
};
export const photoParts = { 전면: 'FRONT', 후면: 'BACK', 라벨: 'LABEL', 디테일: 'DETAIL' };

export async function uploadPhoto(uri: string) {
  const form = new FormData();
  const png = /^data:image\/png[;,]/i.test(uri) || /\.png(?:[?#]|$)/i.test(uri);
  const filename = png ? 'clothing.png' : 'clothing.jpg';
  if (Platform.OS === 'web') {
    const response = await fetch(uri);
    if (!response.ok) throw new Error('촬영 사진 파일을 읽을 수 없어요. 사진을 다시 촬영해주세요.');
    const blob = await response.blob();
    const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : null;
    if (!extension) throw new Error('JPEG 또는 PNG 사진만 올릴 수 있어요.');
    form.append('file', blob, 'clothing.' + extension);
  } else {
    // React Native FormData accepts native file descriptors.
    form.append('file', {
      uri,
      name: filename,
      type: png ? 'image/png' : 'image/jpeg',
    } as unknown as Blob);
  }
  const { imageId } = await apiPost<{ imageId: number }>('/api/v1/images', form);
  if (!Number.isSafeInteger(imageId) || imageId <= 0)
    throw new Error('업로드된 사진 ID를 확인할 수 없어요.');
  return imageId;
}

// 등록과 수정이 함께 쓰는 필드. 지역 id, 사진, 하자 여부, 대여 불가 기간은 각각 따로 채웁니다
function clothingFields(draft: RegistrationDraft) {
  const errors = registrationErrors(draft);
  const { category, region } = draft;
  if (errors.length || !category || !region)
    throw new Error(errors[0] ?? '등록 정보를 확인해주세요.');
  const measurements = MEASUREMENT_LABELS[category].flatMap((label) => {
    const value = draft.measurements[label]?.trim();
    return value && Number(value) !== 0 ? [[measurementFields[label], Number(value)] as const] : [];
  });
  if (measurements.some(([, value]) => value < 0.1))
    throw new Error('실측은 0.1cm 이상으로 입력해주세요.');
  return {
    region,
    fields: {
      title: draft.title.trim(),
      description: draft.description.trim(),
      category: categories[category],
      size: category === '잡화' ? 'FREE' : draft.size,
      colors: draft.colors.map((color) => color.toUpperCase()),
      measurement: category === '잡화' ? undefined : Object.fromEntries(measurements),
      defectDescription: draft.hasDefect ? draft.defectDescription.trim() : undefined,
      rentalFee: Number(draft.price),
      deliveryAvailable: draft.shippingAvailable,
      deliveryFee: draft.shippingAvailable ? Number(draft.shippingFee) : undefined,
      laundryBy: draft.laundryBy === 'owner' ? 'OWNER' : 'BORROWER',
    },
  };
}

const toApiPeriods = (unavailable: RegistrationDraft['unavailable']) =>
  unavailable
    ? [
        {
          startDate: toApiDate(new Date(unavailable.start)),
          endDate: toApiDate(new Date(unavailable.end)),
        },
      ]
    : [];

export async function registerServerClothing(
  draft: RegistrationDraft,
  uploaded: Map<string, number>,
) {
  const { region, fields } = clothingFields(draft);
  const regionId = await findClothingRegionId(region);
  const photos = [];
  const shots = [
    ...REQUIRED_PHOTO_PARTS.map((part) => ({
      uri: draft.photos[part]!,
      kind: photoParts[part],
      description: '',
    })),
    ...draft.detailPhotos,
  ];
  for (const { uri, kind, description } of shots) {
    const key = uri;
    let imageId = uploaded.get(key);
    if (imageId === undefined) {
      imageId = await uploadPhoto(uri);
      uploaded.set(key, imageId);
    }
    photos.push({
      imageId,
      photoPart: kind,
      description: description.trim() || undefined,
      sortOrder: photos.length,
    });
  }
  const { clothesId } = await apiPost<{ clothesId: number }>('/api/v1/clothes', {
    ...fields,
    hasDefect: draft.hasDefect,
    regionId,
    unavailablePeriods: toApiPeriods(draft.unavailable),
    photos,
  });
  if (!Number.isSafeInteger(clothesId) || clothesId <= 0)
    throw new Error('등록 결과에서 옷 ID를 확인할 수 없어요.');
  return 'server-clothes:' + clothesId;
}

export type ClothingEdit = {
  id: string;
  original: ClothingDetailResponse;
  draft: RegistrationDraft;
};

/* 수정 화면 초기값. 서버에 저장된 옷 상세를 등록 폼 모양으로 바꿉니다 */
export async function getClothingEdit(id: string): Promise<ClothingEdit> {
  const original = await getClothingDetailResponse(id);
  const sido = toSido(original.region.sido);
  const district = original.region.sigungu;
  const region: Region =
    sido && REGIONS[sido].some((name) => name === district) ? { sido, district } : null;
  const period = original.unavailablePeriods?.[0];
  const photos = [...(original.photos ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  return {
    id,
    original,
    draft: {
      ...createRegistrationDraft(),
      photos: Object.fromEntries(
        REQUIRED_PHOTO_PARTS.flatMap((part) => {
          const photo = photos.find((item) => item.photoPart === photoParts[part]);
          return photo ? [[part, photo.imageUrl]] : [];
        }),
      ),
      detailPhotos: photos.flatMap((photo) =>
        photo.photoPart === 'DETAIL' || photo.photoPart === 'DEFECT'
          ? [
              {
                uri: photo.imageUrl,
                description: photo.description ?? '',
                kind: photo.photoPart,
                photoId: photo.photoId,
              },
            ]
          : [],
      ),
      title: original.title,
      category: categoryLabels[original.category],
      size: original.size,
      colors: (original.colors ?? []).map((color) => color.toLowerCase() as ColorKey),
      measurements: Object.fromEntries(
        Object.entries(original.measurement ?? {}).flatMap(([field, value]) =>
          typeof value === 'number'
            ? [[measurementLabels[field as keyof typeof measurementLabels], String(value)]]
            : [],
        ),
      ),
      hasDefect: original.hasDefect,
      defectDescription: original.defectDescription ?? '',
      description: original.description ?? '',
      region,
      unavailable: period
        ? { start: parseDay(period.startDate), end: parseDay(period.endDate) }
        : null,
      unavailableConfirmed: true,
      price: String(original.rentalFee),
      shippingAvailable: original.deliveryAvailable,
      shippingFee: String(original.deliveryFee ?? ''),
      laundryBy: original.laundryBy === 'OWNER' ? 'owner' : 'borrower',
    },
  };
}

/* 옷 수정 (REG-320). 서버가 등록 필드를 전체 교체하므로 화면에 없는 값은 원래 값을 그대로 보냅니다 */
export async function updateServerClothing(edit: ClothingEdit, draft: RegistrationDraft) {
  const { region, fields } = clothingFields(draft);
  const { original } = edit;
  const before = edit.draft;
  const sameRegion =
    before.region?.sido === region.sido && before.region.district === region.district;
  // shortcut: 화면은 대여 불가 기간을 하나만 다룹니다, 바꾸지 않았으면 여러 구간을 그대로 유지합니다
  const samePeriod =
    before.unavailable?.start === draft.unavailable?.start &&
    before.unavailable?.end === draft.unavailable?.end;
  const changes = draft.detailPhotos.flatMap(({ photoId, description }) => {
    const old = before.detailPhotos.find((p) => p.photoId === photoId);
    if (!old || !photoId || old.description === description) return [];
    return [{ photoId, description: description.trim() }];
  });
  await apiPut<{ clothesId: number }>(`/api/v1/clothes/${edit.id}`, {
    ...fields,
    regionId: sameRegion ? original.region.regionId : await findClothingRegionId(region),
    laundryMethod: original.laundryMethod,
    photos: changes.length ? changes : undefined,
    unavailablePeriods: samePeriod
      ? (original.unavailablePeriods ?? [])
      : toApiPeriods(draft.unavailable),
  });
  refreshCatalog();
}
