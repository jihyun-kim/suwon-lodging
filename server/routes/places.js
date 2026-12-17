// server/routes/places.js
const express = require('express');
const router = express.Router();
const Place = require('../models/Place');

router.get('/', async (req, res) => {
  try {
    const { vicariate, district, type, q } = req.query;
    const filter = {};

    if (vicariate && Number(vicariate) !== 0) {
      filter.vicariate = Number(vicariate);
    }
    if (district && district !== 'ALL') {
      filter.districtName = district;
    }
    if (type && type !== 'ALL') {
      filter.type = type;
    }
    if (q && q.trim()) {
      const regex = new RegExp(q.trim(), 'i');
      filter.$or = [{ name: regex }, { districtName: regex }, { address: regex }];
    }

    const docs = await Place.find(filter, { area: 0 }).sort({ vicariate: 1, districtName: 1, name: 1 }).lean();
    const places = docs.map((d) => ({
      id: String(d._id),
      code: d.code,
      type: d.type,
      vicariate: d.vicariate,
      districtName: d.districtName,
      name: d.name,
      address: d.address,
      phone: d.phone,
      desc: d.desc,
      homepage: d.homepage || '',
      sourceUrl: d.sourceUrl || '',
      lat: d.location.coordinates[1],
      lng: d.location.coordinates[0]
    }));

    res.json({ total: places.length, places });
  } catch (err) {
    res.status(500).json({ error: '장소 조회 실패', detail: err.message });
  }
});

// 본당 관할구역 폴리곤 목록 (지도에 본당 경계를 그릴 때 사용)
router.get('/areas', async (_req, res) => {
  try {
    const docs = await Place.find(
      { type: 'parish', area: { $exists: true, $ne: [] } },
      { _id: 0, code: 1, name: 1, vicariate: 1, districtName: 1, area: 1 }
    ).lean();
    res.json({ total: docs.length, areas: docs });
  } catch (err) {
    res.status(500).json({ error: '본당 경계 조회 실패', detail: err.message });
  }
});

module.exports = router;