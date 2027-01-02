
const mongoose = require('mongoose');

const performanceReportSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    websiteUrl: {
      type: String,
      required: true,
      trim: true,
    },

    strategy: {
      type: String,
      enum: ['mobile', 'desktop'],
      required: true,
    },

    performanceScore: {
      type: Number,
      min: 0,
      max: 100,
      required: true,
    },

    coreWebVitals: {
      type: Object,
      default: {},
    },

    labMetrics: {
      type: Object,
      default: {},
    },

    recommendations: {
      type: Array,
      default: [],
    },

    diagnostics: {
      type: Array,
      default: [],
    },

    analyzedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

performanceReportSchema.index({
  userId: 1,
  createdAt: -1,
});

module.exports = mongoose.model(
  'PerformanceReport',
  performanceReportSchema
);
