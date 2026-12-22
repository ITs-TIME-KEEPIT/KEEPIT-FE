import { MOCK_CLOTH_ITEMS } from '../mocks/clothItems';

// 시연용 mock 옷. 등록, 수정, 삭제는 서버 API로 처리합니다 (api/clothing, api/clothingRegistration)
export const useClothingItems = () => MOCK_CLOTH_ITEMS;
