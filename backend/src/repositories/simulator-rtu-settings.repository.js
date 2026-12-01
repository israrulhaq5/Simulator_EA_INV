'use strict';

const mongoose = require('mongoose');
const { sqliteModel } = require('../storage/sqlite');

const schema = new mongoose.Schema({
  key: { type: String, required: true },
  path: { type: String, required: true },
  baudRate: { type: Number, required: true },
  parity: { type: String, enum: ['none', 'even', 'odd'], required: true },
  stopBits: { type: Number, enum: [1, 2], required: true },
  unitIds: { type: [Number], required: true },
  maxReadQuantity: { type: Number, min: 1, max: 125, default: 125 },
  enabled: { type: Boolean, default: false },
}, { timestamps: true, versionKey: false, strict: 'throw' });
const Model = mongoose.model('SimulatorRtuSettings', schema);

class RtuSettingsRepository {
  constructor(model = sqliteModel(Model)) { this.model = model; }
  async get(key) { return this.model.findOne({ key }).lean().exec(); }
  async save(key, settings) {
    return this.model.findOneAndUpdate(
      { key }, { $set: settings, $setOnInsert: { key } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean().exec();
  }
  async saveMany(entries) {
    if (!entries.length) return { acknowledged: true, matchedCount: 0, upsertedCount: 0 };
    return this.model.bulkWrite(entries.map(([key, settings]) => ({
      updateOne: {
        filter: { key },
        update: { $set: settings, $setOnInsert: { key } },
        upsert: true,
      },
    })));
  }
}

module.exports = RtuSettingsRepository;
