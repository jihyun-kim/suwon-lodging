// server/routes/districts.js
const express = require('express');
const router = express.Router();
const District = require('../models/District');

router.get('/', async (_req, res) => {
  try {
    const districts = await District.find({}).sort({ vicariate: 1, name: 1 }).lean();
    res.json({ total: districts.length, districts });
  } catch (err) {
    res.status(500).json({ error: '지구 조회 실패', detail: err.message });
  }
});

module.exports = router;