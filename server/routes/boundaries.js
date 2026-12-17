// server/routes/boundaries.js
const express = require('express');
const router = express.Router();
const Boundary = require('../models/Boundary');

router.get('/', async (_req, res) => {
  try {
    const boundaries = await Boundary.find({}, { _id: 0, __v: 0, createdAt: 0, updatedAt: 0 }).lean();
    res.json({ total: boundaries.length, boundaries });
  } catch (err) {
    res.status(500).json({ error: '경계 조회 실패', detail: err.message });
  }
});

module.exports = router;
