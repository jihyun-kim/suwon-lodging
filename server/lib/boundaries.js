// server/lib/boundaries.js
// 크롤링한 본당 관할구역 폴리곤(parishes_222.json 의 range)으로 교구 외곽선, 대리구 영역,
// 제1/제2대리구 경계선을 계산한다.
//
// 본당 폴리곤 사이에는 하천, 미지정 구역 같은 빈틈이 있어서 그냥 합치면 구멍과 조각이 많이 생긴다.
//   1) 교구 전체: 모든 본당을 합친 뒤 closing(바깥으로 키웠다가 다시 줄이기)으로 빈틈을 메우고 구멍 제거
//   2) 제2대리구 = (제2대리구 본당 합집합을 closing 한 영역) ∩ 교구 전체
//      제1대리구 = 교구 전체 − 제2대리구
//      → 두 대리구가 빈틈 없이 정확히 맞닿는다
//   3) 경계선 = 제1대리구 외곽선 중 제2대리구와 맞닿은 부분
//   4) 지구: 대리구 영역을 지구별로 빈틈·겹침 없이 나눈다
//
// 좌표 규칙: 입력/출력은 Leaflet 형식 [lat, lng], 내부 계산은 GeoJSON 형식 [lng, lat]

const pc = require('polygon-clipping');
const buffer = require('@turf/buffer').default;

const DIOCESE_CLOSE_KM = 1.0; // 교구 외곽 빈틈 메우기 폭
const VICARIATE_CLOSE_KM = 0.5; // 대리구 내부 빈틈 메우기 폭
const MIN_PIECE_KM2 = 1; // 이보다 작은 조각은 버림
const MIN_SPLIT_KM = 0.5; // 이보다 짧은 경계선 조각은 버림

const KM_PER_DEG_LAT = 111.0;
const KM_PER_DEG_LNG = 88.5; // 위도 37° 부근

function ringAreaKm2(ring) {
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(s / 2) * KM_PER_DEG_LAT * KM_PER_DEG_LNG;
}

// [[lat,lng], ...] → GeoJSON Polygon 좌표 [[[lng,lat], ...]] (닫힌 고리)
function rangeToPolygon(range) {
  const ring = range.map(([lat, lng]) => [lng, lat]);
  const [f, l] = [ring[0], ring[ring.length - 1]];
  if (f[0] !== l[0] || f[1] !== l[1]) ring.push(f);
  return [ring];
}

// 구멍과 작은 조각을 제거한 MultiPolygon
function cleanup(multi) {
  return multi.map((poly) => [poly[0]]).filter((poly) => ringAreaKm2(poly[0]) >= MIN_PIECE_KM2);
}

// closing: 바깥으로 km 만큼 키운 뒤 다시 줄여 폭 2*km 미만의 틈을 메운다
function closeGaps(multi, km) {
  const feature = { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: multi } };
  const grown = buffer(feature, km, { units: 'kilometers', steps: 4 });
  const shrunk = buffer(grown, -km, { units: 'kilometers', steps: 4 });
  const g = shrunk.geometry;
  return g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
}

function unionOf(parishes) {
  return pc.union(...parishes.filter((p) => p.range && p.range.length >= 3).map((p) => rangeToPolygon(p.range)));
}

// 점 p 에서 선분 ab 까지의 거리(km)
function segmentDistKm(p, a, b) {
  const ax = (a[0] - p[0]) * KM_PER_DEG_LNG;
  const ay = (a[1] - p[1]) * KM_PER_DEG_LAT;
  const dx = (b[0] - a[0]) * KM_PER_DEG_LNG;
  const dy = (b[1] - a[1]) * KM_PER_DEG_LAT;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

function lineLengthKm(line) {
  let s = 0;
  for (let i = 1; i < line.length; i++) {
    s += Math.hypot((line[i][0] - line[i - 1][0]) * KM_PER_DEG_LNG, (line[i][1] - line[i - 1][1]) * KM_PER_DEG_LAT);
  }
  return s;
}

// A 의 외곽선 중 B 의 외곽선과 맞닿은(eps km 이내) 부분을 선(polyline)들로 반환
function sharedEdges(A, B, epsKm = 0.01, minKm = MIN_SPLIT_KM) {
  const segs = B.flatMap((poly) => poly.flatMap((ring) => ring.slice(1).map((q, i) => [ring[i], q])));
  const isShared = (pt) =>
    segs.some(([a, b]) => {
      // 빠른 사전 필터 (약 2km 범위 밖 선분은 건너뜀)
      if (Math.abs(a[0] - pt[0]) > 0.03 && Math.abs(b[0] - pt[0]) > 0.03) return false;
      if (Math.abs(a[1] - pt[1]) > 0.03 && Math.abs(b[1] - pt[1]) > 0.03) return false;
      return segmentDistKm(pt, a, b) <= epsKm;
    });

  const lines = [];
  for (const poly of A) {
    const ring = poly[0].slice(0, -1); // 닫는 점 제외
    const flags = ring.map(isShared);
    // 고리가 공유 구간 중간에서 시작하지 않도록, 공유되지 않는 점부터 순회
    const start = flags.indexOf(false);
    if (start === -1) {
      lines.push([...ring, ring[0]]);
      continue;
    }
    let cur = [];
    for (let k = 0; k <= ring.length; k++) {
      const i = (start + k) % ring.length;
      if (flags[i]) cur.push(ring[i]);
      else {
        if (cur.length > 1) lines.push(cur);
        cur = [];
      }
    }
    if (cur.length > 1) lines.push(cur);
  }
  return lines.filter((l) => lineLengthKm(l) >= minKm);
}

// polygon-clipping 은 거의 겹치는 선분에서 가끔 실패한다. 좌표를 1e-6 로 반올림해 다시 시도하고,
// 그래도 실패하면 fallback 을 돌려준다
const snap = (multi) => multi.map((poly) => poly.map((ring) => ring.map(([x, y]) => [round6(x), round6(y)])));
function safeOp(op, a, b, fallback = a) {
  try {
    return pc[op](a, b);
  } catch {
    try {
      return pc[op](snap(a), snap(b));
    } catch {
      return fallback;
    }
  }
}

const bboxOf = (multi) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const poly of multi) for (const [x, y] of poly[0]) {
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
  }
  return b;
};
const bboxNear = (a, b, pad = 0.01) => a[0] <= b[2] + pad && b[0] <= a[2] + pad && a[1] <= b[3] + pad && b[1] <= a[3] + pad;

// 지구 영역: 대리구 영역을 지구별로 빈틈·겹침 없이 나눈다 (지구 경계선이 이중으로 그려지지 않도록)
//   1) 지구 본당 합집합을 closing 한 뒤 대리구 영역 안으로 잘라낸다
//   2) 다른 지구 본당의 실제 관할구역은 빼고, 그래도 겹치는 부분은 먼저 처리한 지구가 갖는다
//   3) 어느 지구에도 속하지 않은 빈틈 조각은 가장 길게 맞닿은 지구에 붙인다
function partitionDistricts(parishes, vicariateArea) {
  const groups = new Map();
  for (const p of parishes) {
    if (!groups.has(p.districtName)) groups.set(p.districtName, { vicariate: p.vicariate, parishes: [] });
    groups.get(p.districtName).parishes.push(p);
  }

  const result = {};
  for (const vic of [1, 2]) {
    const area = vicariateArea[vic];
    const names = [...groups.keys()].filter((n) => groups.get(n).vicariate === vic);
    const raw = Object.fromEntries(names.map((n) => [n, pc.intersection(unionOf(groups.get(n).parishes), area)]));
    const rawBox = Object.fromEntries(names.map((n) => [n, bboxOf(raw[n])]));

    const shapes = {};
    for (const name of names) {
      let shape = pc.intersection(closeGaps(unionOf(groups.get(name).parishes), VICARIATE_CLOSE_KM), area);
      const box = bboxOf(shape);
      for (const other of names) {
        if (other === name || !bboxNear(box, rawBox[other])) continue;
        shape = safeOp('difference', shape, other in shapes ? shapes[other] : raw[other]);
      }
      shapes[name] = shape;
    }

    // 빈틈 조각 = 대리구 영역 − 모든 지구
    let rest = area;
    for (const name of names) rest = safeOp('difference', rest, shapes[name]);
    for (const piece of rest) {
      const pieceBox = bboxOf([piece]);
      let best = null;
      let bestLen = 0;
      for (const name of names) {
        if (!bboxNear(pieceBox, bboxOf(shapes[name]))) continue;
        const len = sharedEdges([[piece[0]]], shapes[name], 0.01, 0).reduce((s, l) => s + lineLengthKm(l), 0);
        if (len > bestLen) [best, bestLen] = [name, len];
      }
      if (!best) continue;
      shapes[best] = safeOp('union', shapes[best], [piece]);
    }

    for (const name of names) result[name] = cleanup(shapes[name]);
  }
  return result;
}

const round6 = (n) => Number(n.toFixed(6));
// GeoJSON [lng,lat] MultiPolygon → Leaflet [lat,lng] (구멍 없는 바깥 고리 배열의 배열)
const multiToLatLng = (multi) => multi.map((poly) => poly.map((ring) => ring.map(([x, y]) => [round6(y), round6(x)])));
const linesToLatLng = (lines) => lines.map((line) => line.map(([x, y]) => [round6(y), round6(x)]));

/**
 * @param parishes  [{ code, vicariate, districtName, range: [[lat,lng],...] }, ...]
 * @returns {
 *   diocese:    [[[[lat,lng]...]]]          교구 전체 (MultiPolygon)
 *   vicariates: { 1: MultiPolygon, 2: MultiPolygon }
 *   split:      [[[lat,lng]...]]            제1/제2대리구 구분선
 *   districts:  { [districtName]: MultiPolygon }  지구 영역 (대리구 영역을 빈틈·겹침 없이 나눔)
 * }
 */
function buildBoundaries(parishes) {
  const diocese = cleanup(closeGaps(unionOf(parishes), DIOCESE_CLOSE_KM));

  const closed1 = closeGaps(unionOf(parishes.filter((p) => p.vicariate === 1)), VICARIATE_CLOSE_KM);
  const closed2 = closeGaps(unionOf(parishes.filter((p) => p.vicariate === 2)), VICARIATE_CLOSE_KM);

  // 교구 − 제2대리구 의 조각들 중, 제1대리구 본당과 거의 겹치지 않는 조각
  // (교구 외곽 closing 으로 생긴 얇은 띠)은 제2대리구에 붙인다
  const v2Core = pc.intersection(closed2, diocese);
  // difference 결과 조각들은 서로 겹치지 않으므로 그대로 제1대리구로 쓰고,
  // 제2대리구는 교구 − 제1대리구 로 만든다 (union 은 이 데이터에서 polygon-clipping 오류를 낸다)
  const v1 = pc.difference(diocese, v2Core).filter((piece) => {
    const total = ringAreaKm2(piece[0]);
    const overlap = pc.intersection([piece], closed1).reduce((s, p) => s + ringAreaKm2(p[0]), 0);
    return overlap / total >= 0.5 && total >= MIN_PIECE_KM2;
  });
  const v2 = cleanup(pc.difference(diocese, v1));

  // 대리구 구분선: 제1/제2대리구가 맞닿은 선
  const split = sharedEdges(v1, v2);

  const districts = {};
  for (const [name, shape] of Object.entries(partitionDistricts(parishes, { 1: v1, 2: v2 }))) {
    districts[name] = multiToLatLng(shape);
  }

  return {
    diocese: multiToLatLng(diocese),
    vicariates: { 1: multiToLatLng(v1), 2: multiToLatLng(v2) },
    split: linesToLatLng(split),
    districts
  };
}

module.exports = { buildBoundaries };
