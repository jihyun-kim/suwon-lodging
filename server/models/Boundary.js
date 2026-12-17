const mongoose = require('mongoose');

// 교구 외곽선, 대리구 영역, 제1/제2대리구 경계선 (seed/seedParishes.js 가 본당 관할구역으로 계산)
//   kind: 'diocese'   coords = MultiPolygon [[[ [lat,lng], ... ]]]
//         'vicariate' coords = MultiPolygon
//         'split'     coords = 선 목록 [[ [lat,lng], ... ], ...]
const BoundarySchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    kind: { type: String, enum: ['diocese', 'vicariate', 'split'], required: true },
    vicariate: { type: Number, enum: [1, 2, null], default: null },
    name: { type: String, required: true },
    coords: { type: mongoose.Schema.Types.Mixed, required: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Boundary', BoundarySchema);
