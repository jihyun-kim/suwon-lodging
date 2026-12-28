// 화면과 API 는 같은 주소에서 서비스한다 (개발 중에는 vite 가 /api 를 서버로 넘겨 준다). 다른 서버를 쓸 때만 VITE_API_URL 지정
export const API_BASE = import.meta.env.VITE_API_URL || '';

// 숙박시설 3가지 유형: 지도 마커 모양·색, 범례, 목록 배지가 모두 이 정의를 따른다
export const CATEGORIES = {
  parish: { label: '성당', desc: '홈스테이 · 성당스테이', color: '#1e3a8a', shape: 'circle' },
  diocese: { label: '교구시설', desc: '교구 내 지정 시설', color: '#7c3aed', shape: 'square' },
  municipal: { label: '지자체 공동시설', desc: '지자체 지정 시설', color: '#059669', shape: 'diamond' }
};
export const CATEGORY_ORDER = ['parish', 'diocese', 'municipal'];

export const fmt = (n) => (n == null ? '-' : n.toLocaleString('ko-KR'));

// 유형별 시설 수, 인원 입력한 시설 수, 인원 합계 (성당은 홈스테이·성당스테이 따로)
export function summarize(lodgings) {
  const s = Object.fromEntries(
    CATEGORY_ORDER.map((c) => [c, { count: 0, filled: 0, total: 0, homestay: 0, churchstay: 0 }])
  );
  for (const l of lodgings) {
    const t = s[l.category];
    t.count++;
    if (l.total != null) {
      t.filled++;
      t.total += l.total;
    }
    t.homestay += l.homestay || 0;
    t.churchstay += l.churchstay || 0;
  }
  return s;
}
