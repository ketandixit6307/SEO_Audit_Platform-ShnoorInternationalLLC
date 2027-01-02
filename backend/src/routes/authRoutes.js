
const express = require('express');
const rateLimit = require('express-rate-limit');

const router = express.Router();

const {
  registerUser,
  loginUser,
  getCurrentUser,
} = require('../controllers/authController');

const authMiddleware = require('../middleware/authMiddleware');

// ========================================
// LOGIN RATE LIMITER
// ========================================

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again after 15 minutes.',
  },
});

// ========================================
// REGISTRATION RATE LIMITER
// ========================================

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many registration attempts. Please try again after 15 minutes.',
  },
});

// ========================================
// AUTHENTICATION ROUTES
// ========================================

router.post('/register', registerLimiter, registerUser);

router.post('/login', loginLimiter, loginUser);

router.get('/me', authMiddleware, getCurrentUser);

module.exports = router;
