const mongoose = require('mongoose');

const PlaceSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    type: {
      type: String,
      enum: ['curia', 'parish', 'shrine'],
      default: 'parish',
      index: true
    },
    vicariate: { type: Number, enum: [1, 2], required: true, index: true },
    districtName: { type: String, required: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    address: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    desc: { type: String, default: '', trim: true },
    homepage: { type: String, default: '', trim: true },
    sourceUrl: { type: String, default: '', trim: true },
    // 본당 관할구역 폴리곤 [[lat,lng], ...] (사이트의 ca_range). 목록 API 에서는 제외하고 /api/places/areas 로 제공
    area: { type: [[Number]], default: undefined },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point'
      },
      coordinates: {
        type: [Number], // [lng, lat]
        required: true
      }
    }
  },
  { timestamps: true }
);

PlaceSchema.index({ name: 'text', districtName: 'text', address: 'text' });
PlaceSchema.index({ location: '2dsphere' });

module.exports = mongoose.model('Place', PlaceSchema);