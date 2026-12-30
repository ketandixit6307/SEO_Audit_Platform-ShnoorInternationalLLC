
const mongoose = require('mongoose');

const auditIssueSchema = new mongoose.Schema(
  {
    auditId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Audit',
      required: true,
    },

    ruleId: {
      type: String,
      required: true,
      trim: true,
    },

    category: {
      type: String,
      enum: [
        'SEO',
        'PERFORMANCE',
        'ACCESSIBILITY',
        'BEST_PRACTICES',
      ],
      required: true,
    },

    severity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'],
      default: 'MEDIUM',
    },

    status: {
      type: String,
      enum: ['OPEN', 'RESOLVED', 'IGNORED'],
      default: 'OPEN',
    },

    recommendation: {
      type: String,
      required: true,
    },

    auditorRemarks: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('AuditIssue', auditIssueSchema);
