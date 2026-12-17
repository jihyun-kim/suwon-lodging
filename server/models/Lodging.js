const mongoose = require('mongoose');

// 숙박시설
//   category: 'parish'    성당 (본당마다 1개, 시드가 만든다) → homestay(홈스테이) + churchstay(성당스테이) 인원
//             'diocese'   교구시설 (교구 안의 특정 시설, 화면에서 추가)  → capacity 인원
//             'municipal' 지자체 공동시설 (화면에서 추가)               → capacity 인원
//   인원이 null 이면 아직 입력하지 않은 것 (0 과 구분)
const count = { type: Number, min: 0, default: null };

const LodgingSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    category: { type: String, enum: ['parish', 'diocese', 'municipal'], required: true, index: true },
    placeCode: { type: String, default: null }, // 성당: Place.code (parish_<serial>)
    vicariate: { type: Number, enum: [1, 2, null], default: null },
    districtName: { type: String, default: '', trim: true },
    name: { type: String, required: true, trim: true },
    address: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    memo: { type: String, default: '', trim: true },
    homestay: count,
    churchstay: count,
    capacity: count,
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true } // [lng, lat]
    }
  },
  { timestamps: true }
);

LodgingSchema.index({ location: '2dsphere' });

module.exports = mongoose.model('Lodging', LodgingSchema);
