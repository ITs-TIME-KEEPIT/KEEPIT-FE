import { apiGet, apiPatch, apiPut } from './client';

const base = '/api/v1/users/me';
export type Notice = {
  notificationId: number;
  type: string;
  rentalId: number | null;
  read: boolean;
  createdAt: string;
};
type Page = { content: Notice[]; nextCursor: number | null; hasNext: boolean };

export const registerToken = (token: string) => apiPut(base + '/tokens', { token });
export const fetchNotifications = (cursor?: number) =>
  apiGet<Page>(base + '/notifications', { cursor, size: 20 });
export const fetchUnread = () => apiGet<{ unreadCount: number }>(base + '/notifications/unread');
export const markNotificationRead = (id: number) =>
  apiPatch(base + '/notifications/' + id + '/read');

const messages: Record<string, [string, string]> = {
  REQUEST_ARRIVED: ['대여 신청이 왔어요', '받은 신청을 확인하고 수락하거나 거절해주세요.'],
  ACCEPTED: ['신청이 수락됐어요', '거래 상세에서 상대방 연락처를 확인해주세요.'],
  REJECTED: ['신청이 거절됐어요', '거래 상세에서 거절 사유를 확인해주세요.'],
  EXPIRED: ['신청이 만료됐어요', '응답 기한이 지나 대여 신청이 만료됐어요.'],
  INVALIDATED: ['신청이 무효 처리됐어요', '신청한 대여를 진행할 수 없어요.'],
  CANCELED: ['대여가 취소됐어요', '대여 신청 또는 거래가 취소됐어요.'],
  REMINDER_START: ['대여 시작일이 다가와요', '거래 상세에서 전달 일정을 확인해주세요.'],
  REMINDER_RETURN: ['반납일이 다가와요', '거래 상세에서 반납 일정을 확인해주세요.'],
  ADMIN_STATUS_CHANGED: ['거래 상태가 변경됐어요', '관리자가 변경한 거래 상태를 확인해주세요.'],
};

export function noticeRow(item: Notice) {
  const [title, body] = Object.hasOwn(messages, item.type)
    ? messages[item.type]
    : ['새 알림이 있어요', '알림 내용을 확인해주세요.'];
  const date = new Date(item.createdAt);
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  const timeLabel = !Number.isFinite(minutes)
    ? ''
    : minutes === 0
      ? '방금'
      : minutes < 60
        ? minutes + '분 전'
        : minutes < 1440
          ? Math.floor(minutes / 60) + '시간 전'
          : date.toLocaleDateString('ko-KR');
  return {
    id: String(item.notificationId),
    title,
    body,
    timeLabel,
    read: item.read,
    rentalId: item.rentalId,
  };
}
