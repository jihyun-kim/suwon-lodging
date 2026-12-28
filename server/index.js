// server/index.js
// API 와 화면(client/dist, `npm run build` 결과)을 한 포트로 서비스한다 (가비아 컨테이너는 8080 만 열려 있음)
// .env 는 프로젝트 최상위 폴더에 있다 (server/ 에서 실행해도 찾도록 경로를 지정)
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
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

// 없는 API 주소는 화면(index.html) 대신 404 JSON
app.use('/api', (req, res) => res.status(404).json({ error: 'API 주소가 없습니다' }));

// 화면: 빌드한 client/dist 가 있으면 같은 포트에서 내보낸다
const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');
const hasClient = fs.existsSync(path.join(CLIENT_DIST, 'index.html'));
if (hasClient) {
  app.use(express.static(CLIENT_DIST));
  app.get('*', (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
} else {
  console.warn('client/dist 가 없어 API 만 서비스합니다. 화면까지 내보내려면 먼저 "npm run build" 를 실행하세요.');
}

const PORT = process.env.PORT || 8080;
const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/suwon_lodging';

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log('MongoDB 연결 성공');
    app.listen(PORT, () => console.log(`서버 실행 중: http://localhost:${PORT}${hasClient ? ' (화면 + API)' : ' (API 만)'}`));
  })
  .catch((err) => {
    console.error('MongoDB 연결 실패:', err);
    process.exit(1);
  });