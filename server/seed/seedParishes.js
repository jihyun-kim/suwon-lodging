// server/seed/seedParishes.js
// seed/parishes_222.json (npm run crawl 로 생성) 을 읽어 지구(District)와 장소(Place)를 MongoDB에 적재한다.
//   - 지구: 크롤링한 "제N대리구 > ○○지구" 정보로 구성. 중심 = 소속 본당 좌표 평균,
//           경계 = 소속 본당 관할구역 폴리곤을 합친 영역 (lib/boundaries.js)
//   - 경계(Boundary): 교구 외곽선, 제1/제2대리구 영역, 대리구 경계선 (lib/boundaries.js)
//   - 본당: 222개 실제 본당 (code = parish_<사이트 serial>)
//   - 성당 숙박시설(Lodging, category 'parish'): 본당마다 1개. 이미 입력한 인원(홈스테이·성당스테이)과 메모는 유지한다
//   - 이 데이터에 없는 지구와 본당 문서는 삭제한다 (이전 시드의 가상 데이터 정리)
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const District = require('../models/District');
const Place = require('../models/Place');
const Boundary = require('../models/Boundary');
const Lodging = require('../models/Lodging');
const { buildBoundaries } = require('../lib/boundaries');

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/suwon_lodging';
const PARISH_JSON = path.join(__dirname, 'parishes_222.json');

const FEATURED_PLACES = [
  { code: 'curia_suwon', type: 'curia', vicariate: 1, districtName: '팔달장안지구', name: '천주교 수원교구청', address: '경기도 수원시 장안구 이목로 39', phone: '031-244-2201', desc: '천주교 수원교구 행정 및 사목 중심 기관', lat: 37.3175, lng: 126.9858 },
  { code: 'shrine_namyang', type: 'shrine', vicariate: 1, districtName: '화성지구', name: '남양성모성지', address: '경기도 화성시 남양읍 남양성지로 112', phone: '031-356-2730', desc: '병인박해 순교지이자 성모 순례지', lat: 37.2114, lng: 126.8245 },
  { code: 'shrine_mirinae', type: 'shrine', vicariate: 1, districtName: '안성지구', name: '미리내성지', address: '경기도 안성시 양성면 미리내성지로 420', phone: '031-674-1256', desc: '성 김대건 안드레아 신부 묘소가 있는 성지', lat: 37.1458, lng: 127.2582 },
  { code: 'shrine_cheonjinam', type: 'shrine', vicariate: 2, districtName: '광주지구', name: '천진암성지', address: '경기도 광주시 퇴촌면 천진암로 1203', phone: '031-767-8103', desc: '한국 천주교회 발상지(강학회 터)', lat: 37.4342, lng: 127.3585 }
];

// 대리구별 지구 색상 (제1대리구: 파랑 계열, 제2대리구: 주황/초록 계열)
const PALETTE = {
  1: ['#2563eb', '#1d4ed8', '#3b82f6', '#0284c7', '#0ea5e9', '#0369a1', '#1e40af', '#4f46e5', '#6366f1', '#3730a3', '#60a5fa', '#7c3aed'],
  2: ['#b45309', '#d97706', '#ea580c', '#c2410c', '#9a3412', '#dc2626', '#059669', '#10b981', '#047857', '#0d9488', '#0f766e', '#65a30d']
};

function loadParishes() {
  if (!fs.existsSync(PARISH_JSON)) {
    throw new Error(`${PARISH_JSON} 파일이 없습니다. 먼저 "npm run crawl" 을 실행하세요.`);
  }
  const list = JSON.parse(fs.readFileSync(PARISH_JSON, 'utf8'));
  const valid = list.filter((p) => p.vicariate && p.districtName && p.lat != null && p.lng != null);
  if (valid.length !== list.length) {
    console.warn(`경고: 대리구/지구/좌표가 없는 본당 ${list.length - valid.length}개는 제외합니다.`);
  }
  return valid;
}

function buildDistricts(parishes, districtShapes) {
  const groups = new Map();
  for (const p of parishes) {
    const key = `${p.vicariate}|${p.districtName}`;
    if (!groups.has(key)) groups.set(key, { vicariate: p.vicariate, name: p.districtName, parishes: [] });
    groups.get(key).parishes.push(p);
  }

  const sorted = [...groups.values()].sort((a, b) => a.vicariate - b.vicariate || a.name.localeCompare(b.name, 'ko'));
  const colorIndex = { 1: 0, 2: 0 };

  return sorted.map((g) => {
    const n = g.parishes.length;
    const center = [
      Number((g.parishes.reduce((s, p) => s + p.lat, 0) / n).toFixed(6)),
      Number((g.parishes.reduce((s, p) => s + p.lng, 0) / n).toFixed(6))
    ];
    const palette = PALETTE[g.vicariate] || PALETTE[1];
    const color = palette[colorIndex[g.vicariate]++ % palette.length];

    return {
      code: `d${g.vicariate}_${g.name}`,
      vicariate: g.vicariate,
      name: g.name,
      color,
      center,
      coords: districtShapes[g.name] || []
    };
  });
}

function toPlace(p) {
  const name = p.name.endsWith('성당') ? p.name : `${p.name}성당`;
  return {
    code: p.code,
    type: 'parish',
    vicariate: p.vicariate,
    districtName: p.districtName,
    name,
    address: p.address || '',
    phone: p.phone || '',
    desc: `제${p.vicariate}대리구 ${p.districtName} 소속 본당`,
    homepage: p.homepage || '',
    sourceUrl: p.url || '',
    area: p.range || [],
    lat: p.lat,
    lng: p.lng
  };
}

async function seed() {
  const parishData = loadParishes();
  const shapes = buildBoundaries(parishData);
  const districts = buildDistricts(parishData, shapes.districts);
  const boundaries = [
    { code: 'diocese', kind: 'diocese', vicariate: null, name: '수원교구', coords: shapes.diocese },
    { code: 'vicariate_1', kind: 'vicariate', vicariate: 1, name: '제1대리구', coords: shapes.vicariates[1] },
    { code: 'vicariate_2', kind: 'vicariate', vicariate: 2, name: '제2대리구', coords: shapes.vicariates[2] },
    { code: 'vicariate_split', kind: 'split', vicariate: null, name: '제1대리구 / 제2대리구 경계선', coords: shapes.split }
  ];
  const parishes = parishData.map(toPlace);
  const allPlaces = [...FEATURED_PLACES, ...parishes];

  await mongoose.connect(MONGO_URI);

  await District.bulkWrite(
    districts.map((d) => ({
      updateOne: { filter: { code: d.code }, update: { $set: d }, upsert: true }
    }))
  );
  const removedDistricts = await District.deleteMany({ code: { $nin: districts.map((d) => d.code) } });

  await Boundary.bulkWrite(
    boundaries.map((b) => ({
      updateOne: { filter: { code: b.code }, update: { $set: b }, upsert: true }
    }))
  );
  await Boundary.deleteMany({ code: { $nin: boundaries.map((b) => b.code) } });

  await Place.bulkWrite(
    allPlaces.map((p) => ({
      updateOne: {
        filter: { code: p.code },
        update: {
          $set: {
            code: p.code,
            type: p.type,
            vicariate: p.vicariate,
            districtName: p.districtName,
            name: p.name,
            address: p.address,
            phone: p.phone,
            desc: p.desc,
            homepage: p.homepage || '',
            sourceUrl: p.sourceUrl || '',
            ...(p.type === 'parish' ? { area: p.area } : {}),
            location: { type: 'Point', coordinates: [p.lng, p.lat] }
          }
        },
        upsert: true
      }
    }))
  );

  const removedParishes = await Place.deleteMany({
    type: 'parish',
    code: { $nin: parishes.map((p) => p.code) }
  });

  // 성당 숙박시설: 본당 정보는 갱신하고, 인원·메모는 처음 만들 때만 비워 둔다 (다시 시드해도 입력값 유지)
  await Lodging.bulkWrite(
    parishes.map((p) => ({
      updateOne: {
        filter: { code: `parish_lodging_${p.code}` },
        update: {
          $set: {
            category: 'parish',
            placeCode: p.code,
            vicariate: p.vicariate,
            districtName: p.districtName,
            name: p.name,
            address: p.address,
            phone: p.phone,
            location: { type: 'Point', coordinates: [p.lng, p.lat] }
          },
          $setOnInsert: { homestay: null, churchstay: null, memo: '' }
        },
        upsert: true
      }
    }))
  );
  const removedLodgings = await Lodging.deleteMany({
    category: 'parish',
    placeCode: { $nin: parishes.map((p) => p.code) }
  });

  console.log(
    `적재 완료: 경계 ${boundaries.length}개, 지구 ${districts.length}개, 본당 ${parishes.length}개, 전체 장소 ${allPlaces.length}개, 성당 숙박 ${parishes.length}개` +
      ` (삭제: 지구 ${removedDistricts.deletedCount}개, 본당 ${removedParishes.deletedCount}개, 성당 숙박 ${removedLodgings.deletedCount}개)`
  );
  await mongoose.disconnect();
}

seed().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
