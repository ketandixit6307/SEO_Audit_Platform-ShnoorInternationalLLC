const express = require('express');
const router = express.Router();

const { createAudit } = require('../controllers/auditController');
const authMiddleware = require('../middleware/authMiddleware');

// Protected audit creation route
router.post('/', authMiddleware, createAudit);

module.exports = router;