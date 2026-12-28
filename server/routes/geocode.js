// server/routes/geocode.js
// 주소 → 좌표 (카카오 로컬 API). 키는 서버 .env 의 KAKAO_REST_API_KEY 에만 두고 화면에는 내보내지 않는다
//   GET /api/geocode?query=경기도 수원시 팔달구 ...
//   → { results: [{ label, address, roadAddress, lat, lng }] }, 실패하면 { results: [], error }
// 주소 검색에서 못 찾으면 키워드(장소 이름) 검색으로 한 번 더 찾는다
const express = require('express');
const https = require('https');
const router = express.Router();

const KAKAO = 'https://dapi.kakao.com/v2/local/search';
const MAX_RESULTS = 10;
const TIMEOUT_MS = 10000;

// GET 요청 → { ok, status, json() }.
// fetch 는 Node 18 부터 있어서, Node 16 인 가비아 컨테이너에서도 되도록 기본 https 모듈로 부른다
function getJson(url, headers) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () =>
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          json: async () => JSON.parse(body)
        })
      );
    });
    req.setTimeout(TIMEOUT_MS, () => req.destroy(Object.assign(new Error('응답 시간 초과'), { code: 'ETIMEDOUT' })));
    req.on('error', (err) => reject(Object.assign(new Error(err.message), { cause: err })));
  });
}

async function kakao(kind, query, key) {
  const url = `${KAKAO}/${kind}.json?${new URLSearchParams({ query, size: String(MAX_RESULTS) })}`;
  const res = await getJson(url, { Authorization: `KakaoAK ${key}` });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    let msg = `카카오 API 오류 (HTTP ${res.status}${detail.message ? `: ${detail.message}` : ''})`;
    if (res.status === 401) msg = '카카오 REST API 키가 올바르지 않습니다';
    else if (/OPEN_MAP_AND_LOCAL/.test(detail.message || ''))
      msg = '카카오 앱에서 카카오맵 서비스가 꺼져 있습니다 (developers.kakao.com → 내 애플리케이션 → 카카오맵 → 사용 설정 ON)';
    const err = new Error(msg);
    err.status = 502;
    throw err;
  }
  return (await res.json()).documents || [];
}

router.get('/', async (req, res) => {
  const query = String(req.query.query || '').trim();
  if (!query) return res.status(400).json({ error: '주소를 입력하세요' });
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) return fail(res, '서버에 KAKAO_REST_API_KEY 가 설정되지 않았습니다 (배포 환경변수 확인)');

  try {
    const addresses = await kakao('address', query, key);
    let results = addresses.map((d) => ({
      label: d.road_address?.address_name || d.address_name,
      address: d.address?.address_name || d.address_name,
      roadAddress: d.road_address?.address_name || '',
      lat: Number(d.y),
      lng: Number(d.x)
    }));
    if (!results.length) {
      const places = await kakao('keyword', query, key);
      results = places.map((d) => ({
        label: `${d.place_name} (${d.road_address_name || d.address_name})`,
        address: d.address_name,
        roadAddress: d.road_address_name || '',
        lat: Number(d.y),
        lng: Number(d.x)
      }));
    }
    res.json({ results });
  } catch (err) {
    // fetch 자체가 실패하면(컨테이너에서 카카오로 접속 불가 등) err.status 가 없다
    fail(res, err.status ? err.message : `카카오 API 에 접속하지 못했습니다 (${err.cause?.code || err.message})`);
  }
});

// 실패도 HTTP 200 + { error } 로 보낸다.
// 가비아 컨테이너 앞단(nginx)이 5xx·404 응답을 가비아 오류 페이지(errdoc.gabia.net)로 바꿔 버려서,
// 오류 코드로 보내면 화면에 원인이 전달되지 않는다. 원인은 컨테이너 로그에도 남긴다
function fail(res, message) {
  console.error(`[geocode] ${message}`);
  res.json({ results: [], error: message });
}

module.exports = router;
