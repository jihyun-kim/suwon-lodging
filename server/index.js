// server/index.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const districtRoutes = require('./routes/districts');
const placeRoutes = require('./routes/places');
const boundaryRoutes = require('./routes/boundaries');
const lodgingRoutes = require('./routes/lodgings');

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api/districts', districtRoutes);
app.use('/api/places', placeRoutes);
app.use('/api/boundaries', boundaryRoutes);
app.use('/api/lodgings', lodgingRoutes);

const PORT = process.env.PORT || 4100;
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/suwon_lodging';

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log('MongoDB 연결 성공');
    app.listen(PORT, () => console.log(`API 서버 실행 중: http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB 연결 실패:', err);
    process.exit(1);
  });