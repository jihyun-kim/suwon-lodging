const mongoose = require('mongoose');

const DistrictSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    vicariate: { type: Number, enum: [1, 2], required: true },
    name: { type: String, required: true },
    color: { type: String, default: '#2563eb' },
    center: { type: [Number], required: true },
    // MultiPolygon [[[ [lat,lng], ... ]]] (Leaflet L.polygon 에 그대로 전달)
    coords: { type: mongoose.Schema.Types.Mixed, required: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model('District', DistrictSchema);