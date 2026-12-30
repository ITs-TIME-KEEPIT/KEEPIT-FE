import { apiGet, apiPatch, apiPost } from './client';
import type { RentalActor, RentalStatus } from '../types/rental';

export const reportReasons = {
  DAMAGE_WASHABLE: '얼룩·오염 (세탁으로 지워질 것 같아요)',
  DAMAGE_REPAIRABLE: '수선이 필요해요 (작은 구멍, 안 지워지는 얼룩)',
  DAMAGE_UNWEARABLE: '입을 수 없어요 (찢어짐, 탈색)',
  DELAY: '반납이 늦어지고 있어요',
  NO_SHOW: '옷을 받지 못했어요 (노쇼)',
  ETC: '기타',
} as const;
export type ReportType = keyof typeof reportReasons;
export type ReportStatus = 'RECEIVED' | 'REVIEWING' | 'RESOLVED';
export type AdminReport = {
  reportId: number;
  rentalId: number;
  rentalStatus: RentalStatus;
  reporterId: number;
  ownerId: number;
  borrowerId: number;
  type: ReportType;
  status: ReportStatus;
  content: string | null;
  reporterNickname: string | null;
  ownerNickname: string | null;
  borrowerNickname: string | null;
  reportedAt: string;
  resolvedAt: string | null;
  adminNote: string | null;
};

const reportable: RentalStatus[] = ['ACCEPTED', 'HANDED_OVER', 'RECEIVED', 'RETURNED', 'COMPLETED'];
export const canReportRental = (status: RentalStatus, role: RentalActor) =>
  (role === 'OWNER' || role === 'BORROWER') && reportable.includes(status);

export async function createReport(rentalId: number, type: ReportType, detail = '') {
  const content = detail.trim();
  if (!Number.isSafeInteger(rentalId) || rentalId <= 0)
    throw new Error('거래 번호를 확인해주세요.');
  if (!Object.hasOwn(reportReasons, type)) throw new Error('신고 유형을 확인해주세요.');
  if (type === 'ETC' && !content) throw new Error('기타 사유를 입력해주세요.');
  if (content.length > 1000) throw new Error('상세 내용은 1,000자까지 입력할 수 있어요.');
  return apiPost<{ reportId: number }>(`/api/v1/rentals/${rentalId}/reports`, {
    type,
    content: content || undefined,
  });
}

export const getReports = (status?: ReportStatus) =>
  apiGet<AdminReport[]>('/api/v1/admin/reports', { status });

// 운영자 전용. 신고 목록에서 확인한 현재 상태를 기준으로 한 단계만 변경한다.
export async function advanceReport(report: Pick<AdminReport, 'reportId' | 'status'>, note = '') {
  if (!Number.isSafeInteger(report.reportId) || report.reportId <= 0)
    throw new Error('신고 번호를 확인해주세요.');
  const status =
    report.status === 'RECEIVED' ? 'REVIEWING' : report.status === 'REVIEWING' ? 'RESOLVED' : null;
  if (!status) throw new Error('이미 종결된 신고예요.');
  const adminNote = note.trim();
  if (adminNote.length > 1000) throw new Error('처리 메모는 1,000자까지 입력할 수 있어요.');
  return apiPatch<AdminReport>(`/api/v1/admin/reports/${report.reportId}`, {
    status,
    adminNote: adminNote || undefined,
  });
}
