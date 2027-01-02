
const express = require('express');
const router = express.Router();

const {
  createPerformanceReport,
  getPerformanceReports,
} = require('../controllers/performanceController');

const authMiddleware = require('../middleware/authMiddleware');

// Run a new performance analysis
router.post('/', authMiddleware, createPerformanceReport);

// Get saved performance reports
router.get('/', authMiddleware, getPerformanceReports);

module.exports = router;
