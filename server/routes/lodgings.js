// server/routes/lodgings.js
// 숙박시설 조회 / 인원 입력 / 교구·지자체 시설 추가·삭제
const express = require('express');
const router = express.Router();
const Lodging = require('../models/Lodging');
const Place = require('../models/Place');

const CODE_PREFIX = { diocese: 'diocese', municipal: 'municipal' };

function toJson(d) {
  const total =
    d.category === 'parish'
      ? d.homestay == null && d.churchstay == null
        ? null
        : (d.homestay || 0) + (d.churchstay || 0)
      : d.capacity;
  return {
    code: d.code,
    category: d.category,
    placeCode: d.placeCode,
    vicariate: d.vicariate,
    districtName: d.districtName,
    name: d.name,
    address: d.address,
    phone: d.phone,
    memo: d.memo,
    homestay: d.homestay,
    churchstay: d.churchstay,
    capacity: d.capacity,
    total, // 표시용 인원 합계 (입력 전이면 null)
    lat: d.location.coordinates[1],
    lng: d.location.coordinates[0],
    updatedAt: d.updatedAt
  };
}

// 인원 값: 빈 값 → null, 그 밖에는 0 이상의 정수만 허용
function parseCount(v, label) {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${label}은(는) 0 이상의 정수여야 합니다`);
  return n;
}

function parseLatLng(body) {
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('위치(lat, lng)가 필요합니다');
  return { lat, lng };
}

// [lat,lng] 다각형 안에 점이 있는지 (ray casting)
function inPolygon(lat, lng, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i];
    const [yj, xj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// 위치가 속한 본당 관할구역으로 대리구·지구를 정한다 (구역 밖이면 가장 가까운 본당)
async function locate(lat, lng) {
  const parishes = await Place.find({ type: 'parish' }, { vicariate: 1, districtName: 1, area: 1, location: 1 }).lean();
  const hit = parishes.find((p) => Array.isArray(p.area) && p.area.length >= 3 && inPolygon(lat, lng, p.area));
  if (hit) return { vicariate: hit.vicariate, districtName: hit.districtName };
  let best = null;
  let bestD = Infinity;
  for (const p of parishes) {
    const [x, y] = p.location.coordinates;
    const d = (x - lng) ** 2 + (y - lat) ** 2;
    if (d < bestD) [best, bestD] = [p, d];
  }
  return best ? { vicariate: best.vicariate, districtName: best.districtName } : { vicariate: null, districtName: '' };
}

router.get('/', async (_req, res) => {
  try {
    const docs = await Lodging.find({}).sort({ category: 1, vicariate: 1, districtName: 1, name: 1 }).lean();
    res.json({ total: docs.length, lodgings: docs.map(toJson) });
  } catch (err) {
    res.status(500).json({ error: '숙박시설 조회 실패', detail: err.message });
  }
});

// 교구시설 / 지자체 공동시설 추가
router.post('/', async (req, res) => {
  try {
    const { category, name } = req.body;
    if (!CODE_PREFIX[category]) throw new Error('category 는 diocese 또는 municipal 이어야 합니다');
    if (!name || !name.trim()) throw new Error('시설 이름이 필요합니다');
    const { lat, lng } = parseLatLng(req.body);
    const doc = await Lodging.create({
      code: `${CODE_PREFIX[category]}_${Date.now().toString(36)}`,
      category,
      name: name.trim(),
      address: req.body.address || '',
      phone: req.body.phone || '',
      memo: req.body.memo || '',
      capacity: parseCount(req.body.capacity, '인원') ?? null,
      ...(await locate(lat, lng)),
      location: { type: 'Point', coordinates: [lng, lat] }
    });
    res.status(201).json(toJson(doc.toObject()));
  } catch (err) {
    res.status(400).json({ error: '시설 추가 실패', detail: err.message });
  }
});

// 인원·메모 수정. 교구/지자체 시설은 이름·주소·전화·위치도 수정할 수 있다
router.put('/:code', async (req, res) => {
  try {
    const doc = await Lodging.findOne({ code: req.params.code });
    if (!doc) return res.status(404).json({ error: '시설을 찾을 수 없습니다' });
    const b = req.body;

    if (b.memo !== undefined) doc.memo = b.memo;
    if (doc.category === 'parish') {
      const homestay = parseCount(b.homestay, '홈스테이 인원');
      const churchstay = parseCount(b.churchstay, '성당스테이 인원');
      if (homestay !== undefined) doc.homestay = homestay;
      if (churchstay !== undefined) doc.churchstay = churchstay;
    } else {
      const capacity = parseCount(b.capacity, '인원');
      if (capacity !== undefined) doc.capacity = capacity;
      if (b.name !== undefined) {
        if (!b.name.trim()) throw new Error('시설 이름이 필요합니다');
        doc.name = b.name.trim();
      }
      if (b.address !== undefined) doc.address = b.address;
      if (b.phone !== undefined) doc.phone = b.phone;
      if (b.lat !== undefined || b.lng !== undefined) {
        const { lat, lng } = parseLatLng(b);
        doc.location = { type: 'Point', coordinates: [lng, lat] };
        Object.assign(doc, await locate(lat, lng));
      }
    }
    await doc.save();
    res.json(toJson(doc.toObject()));
  } catch (err) {
    res.status(400).json({ error: '수정 실패', detail: err.message });
  }
});

// 교구/지자체 시설 삭제 (성당 숙박은 본당과 함께 시드가 관리하므로 삭제하지 않는다)
router.delete('/:code', async (req, res) => {
  try {
    const doc = await Lodging.findOne({ code: req.params.code });
    if (!doc) return res.status(404).json({ error: '시설을 찾을 수 없습니다' });
    if (doc.category === 'parish') return res.status(400).json({ error: '성당 숙박시설은 삭제할 수 없습니다' });
    await doc.deleteOne();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: '삭제 실패', detail: err.message });
  }
});

module.exports = router;
