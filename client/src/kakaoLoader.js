// 카카오맵 JavaScript SDK 를 한 번만 불러온다
// 키: 프로젝트 최상위 .env 의 VITE_KAKAO_JS_KEY (카카오 developers 의 'JavaScript 키', REST API 키와 다름)
//   JavaScript 키는 브라우저에 그대로 보이는 키라서, 카카오 앱 설정의 플랫폼 → Web 에 등록한 도메인에서만 동작한다
let promise = null;

export function loadKakaoMaps() {
  if (promise) return promise;
  promise = new Promise((resolve, reject) => {
    const key = import.meta.env.VITE_KAKAO_JS_KEY;
    if (!key) {
      reject(new Error('.env 에 VITE_KAKAO_JS_KEY (카카오 JavaScript 키)가 없습니다'));
      return;
    }
    if (window.kakao?.maps) {
      window.kakao.maps.load(() => resolve(window.kakao.maps));
      return;
    }
    const script = document.createElement('script');
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false`;
    script.onload = () => {
      if (!window.kakao?.maps) {
        reject(new Error('카카오맵 SDK를 불러오지 못했습니다. JavaScript 키와 플랫폼(Web) 도메인 등록을 확인하세요'));
        return;
      }
      window.kakao.maps.load(() => resolve(window.kakao.maps));
    };
    script.onerror = () =>
      reject(new Error(`카카오맵 SDK를 불러오지 못했습니다. JavaScript 키와 플랫폼(Web) 도메인 등록(${window.location.origin})을 확인하세요`));
    document.head.appendChild(script);
  }).catch((err) => {
    promise = null; // 키를 고친 뒤 새로고침 없이 다시 시도할 수 있도록
    throw err;
  });
  return promise;
}
