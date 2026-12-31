
const mongoose = require('mongoose');

const auditReportSchema = new mongoose.Schema(
  {
    auditId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Audit',
      required: true,
      unique: true,
    },

    toolVersions: {
      type: Object,
      default: {},
    },

    configuration: {
      type: Object,
      default: {},
    },

    performance: {
      type: Number,
      default: 0,
    },

    accessibility: {
      type: Number,
      default: 0,
    },

    bestPractices: {
      type: Number,
      default: 0,
    },

    seo: {
      type: Number,
      default: 0,
    },

    seoDetails: {
      type: Object,
      default: {},
    },

    summary: {
      type: Object,
      default: {},
    },

    scoringVersion: {
      type: String,
      default: '1.0',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('AuditReport', auditReportSchema);
