import { apiGet, apiPatch, apiPost } from './client';
import { photoParts, uploadPhoto } from './clothingRegistration';
import type { CapturedPhotos, PhotoPart } from '../components/camera/PhotoCapture';
import type {
  CheckpointStage,
  MyRentalResponse,
  MyRentalPage,
  MyRentalRole,
  ReceivedRentalRequestResponse,
  RentalCheckpointResponse,
  RejectReason,
  RentalDetailResponse,
  RentalStatus,
} from '../types/rental';

/* 받은 대여 신청 목록 (RENT-420). 최신순 */
export const getReceivedRentalRequests = (
  filter: { clothesId?: number; status?: RentalStatus } = {},
) => apiGet<ReceivedRentalRequestResponse[]>('/api/v1/users/me/rental-requests', filter);

/* 거래 상세 (TRD-501). 거래 당사자만 조회 가능 */
export const getRentalDetail = (rentalId: number) =>
  apiGet<RentalDetailResponse>(`/api/v1/rentals/${rentalId}`);

/* 신청, 거래 취소 (RENT-450). 수락 전은 신청자만 사유 없이, 수락 후 전달 전은 양쪽 모두 사유 필수(255자까지) */
type CancelTarget = Pick<RentalDetailResponse, 'rentalId' | 'status' | 'viewerRole'>;

export function cancellationMode({ status, viewerRole }: CancelTarget) {
  if (status === 'REQUESTED' && viewerRole === 'BORROWER') return 'request';
  if (status === 'ACCEPTED' && (viewerRole === 'OWNER' || viewerRole === 'BORROWER'))
    return 'trade';
  return null;
}

export async function cancelRentalRequest(target: CancelTarget, reason?: string) {
  const { rentalId } = target;
  if (!Number.isSafeInteger(rentalId) || rentalId <= 0)
    throw new Error('거래 번호를 확인해주세요.');
  const mode = cancellationMode(target);
  if (!mode) throw new Error('지금은 취소할 수 없어요.');
  const path = `/api/v1/rentals/${rentalId}/cancel`;
  if (mode === 'request') return apiPatch<null>(path);
  const text = reason?.trim();
  if (!text) throw new Error('취소 사유를 입력해주세요.');
  if (text.length > 255) throw new Error('취소 사유는 255자까지 입력할 수 있어요.');
  return apiPatch<null>(path, { reason: text });
}

/* 신청 수락 (RENT-430, RENT-440). 기간이 겹치는 다른 신청은 서버가 무효 처리 */
export const acceptRentalRequest = (rentalId: number) =>
  apiPatch<{ rentalId: number; invalidatedRentalIds: number[] }>(
    `/api/v1/rentals/${rentalId}/accept`,
  );

/* 신청 거절 (RENT-430). ETC면 reasonDetail 필수, 255자까지 */
export const rejectRentalRequest = (
  rentalId: number,
  body: { reason: RejectReason; reasonDetail?: string },
) => apiPatch<null>(`/api/v1/rentals/${rentalId}/reject`, body);

/* 거래 진행 (TRD-510~540). 전달, 수령, 반납, 완료 순서로 한 단계씩만 가능 */
export const advanceRental = (
  rentalId: number,
  step: 'handover' | 'receipt' | 'return' | 'complete',
) => apiPatch<null>(`/api/v1/rentals/${rentalId}/${step}`);

/* 내 거래 (MYP-601). BORROWER=빌린 옷, OWNER=빌려준 옷, 최신 신청순 */
const rentalsPath = '/api/v1/users/me/rentals';
const size = 20;
type RentalPages = Partial<Record<MyRentalRole, MyRentalPage>>;

export function isRentalPage(page?: MyRentalPage): page is MyRentalPage {
  return (
    Array.isArray(page?.content) &&
    page.content.every((item) => Number.isSafeInteger(item?.rentalId)) &&
    (page.hasNext === false || (page.hasNext === true && Number.isSafeInteger(page.nextCursor)))
  );
}

function checkedPage(page?: MyRentalPage, previous: MyRentalResponse[] = []): MyRentalPage {
  if (!isRentalPage(page)) throw new Error('거래 내역 응답 형식을 확인해주세요.');
  const unique = new Map(previous.map((item) => [item.rentalId, item]));
  for (const item of page.content) unique.set(item.rentalId, item);
  return { ...page, content: [...unique.values()] };
}

export async function getMyRentals() {
  const data = await apiGet<RentalPages | MyRentalResponse[]>(rentalsPath, { size });
  // 통합 API 배포 전에는 role 생략 시 BORROWER 배열이 내려옵니다.
  if (Array.isArray(data)) {
    const owner = await apiGet<MyRentalResponse[]>(rentalsPath, { role: 'OWNER' });
    const complete = (content: MyRentalResponse[]) =>
      checkedPage({ content, nextCursor: null, hasNext: false });
    return { BORROWER: complete(data), OWNER: complete(owner) };
  }
  return { BORROWER: checkedPage(data?.BORROWER), OWNER: checkedPage(data?.OWNER) };
}

export async function getMoreRentals(role: MyRentalRole, previous: MyRentalPage) {
  const cursor = previous.nextCursor;
  if (!previous.hasNext || cursor === null) return previous;
  const data = await apiGet<RentalPages>(rentalsPath, { role, cursor, size });
  const page = checkedPage(data?.[role], previous.content);
  if (page.hasNext && page.nextCursor === cursor)
    throw new Error('다음 거래 내역을 불러오지 못했어요.');
  return page;
}

/* 체크포인트 사진 비교 (TRD-550) */
export const getRentalCheckpoints = (rentalId: number) =>
  apiGet<RentalCheckpointResponse>(`/api/v1/rentals/${rentalId}/checkpoints`);

const STEP_OF = { HANDOVER: 'handover', RECEIVE: 'receipt', RETURN: 'return' } as const;

// 서버가 요구하는 순서: 사진 업로드 → 단계 사진 등록 → 전달·수령·반납 처리. 다시 올리면 서버가 사진을 바꿔서 재시도해도 안전합니다
export async function submitCheckpoint(
  rentalId: number,
  stage: CheckpointStage,
  captured: CapturedPhotos,
) {
  const photos = await Promise.all(
    (Object.entries(captured) as [PhotoPart, string | undefined][])
      .filter((entry): entry is [PhotoPart, string] => !!entry[1])
      .map(async ([part, uri]) => ({
        imageId: await uploadPhoto(uri),
        photoPart: photoParts[part],
      })),
  );
  await apiPost<null>(`/api/v1/rentals/${rentalId}/checkpoints/${stage}/photos`, { photos });
  await advanceRental(rentalId, STEP_OF[stage]);
}
