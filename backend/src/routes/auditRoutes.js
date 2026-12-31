
const express = require('express');
const router = express.Router();

const {
  createAudit,
  getAudits,
} = require('../controllers/auditController');

const authMiddleware = require('../middleware/authMiddleware');

// Create a new audit
router.post('/', authMiddleware, createAudit);

// Get all audits for the logged-in user
router.get('/', authMiddleware, getAudits);

module.exports = router;
