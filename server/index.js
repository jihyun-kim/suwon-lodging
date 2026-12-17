// server/index.js
// .env 는 프로젝트 최상위 폴더에 있다 (server/ 에서 실행해도 찾도록 경로를 지정)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const districtRoutes = require('./routes/districts');
const placeRoutes = require('./routes/places');
const boundaryRoutes = require('./routes/boundaries');
const lodgingRoutes = require('./routes/lodgings');
const geocodeRoutes = require('./routes/geocode');

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api/districts', districtRoutes);
app.use('/api/places', placeRoutes);
app.use('/api/boundaries', boundaryRoutes);
app.use('/api/lodgings', lodgingRoutes);
app.use('/api/geocode', geocodeRoutes);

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