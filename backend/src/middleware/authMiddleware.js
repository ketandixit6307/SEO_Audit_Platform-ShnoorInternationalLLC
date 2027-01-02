const jwt = require('jsonwebtoken');
const User = require('../models/User');

const authMiddleware = async (req, res, next) => {
  try {
    // ========================================
    // 1. CHECK JWT SECRET
    // ========================================

    if (!process.env.JWT_SECRET) {
      console.error('JWT_SECRET is missing in backend/.env');

      return res.status(500).json({
        success: false,
        message: 'Authentication configuration error',
      });
    }

    // ========================================
    // 2. CHECK AUTHORIZATION HEADER
    // ========================================

    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please login.',
      });
    }

    const tokenMatch = authHeader.match(/^Bearer\s+(\S+)$/i);

    if (!tokenMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid authorization format. Use Bearer token.',
      });
    }

    const token = tokenMatch[1];

    // ========================================
    // 3. VERIFY JWT TOKEN
    // ========================================

    let decoded;

    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
      return res.status(401).json({
        success: false,
        message:
          error.name === 'TokenExpiredError'
            ? 'Authentication token has expired. Please login again.'
            : 'Invalid authentication token. Please login again.',
      });
    }

    // ========================================
    // 4. VALIDATE TOKEN PAYLOAD
    // ========================================

    if (
      !decoded ||
      typeof decoded !== 'object' ||
      !decoded.id
    ) {
      return res.status(401).json({
        success: false,
        message: 'Invalid authentication token payload',
      });
    }

    // ========================================
    // 5. FIND USER IN DATABASE
    // ========================================

    const user = await User.findById(decoded.id).select(
      '-passwordHash'
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User account not found. Please login again.',
      });
    }

    // ========================================
    // 6. CHECK ACCOUNT STATUS
    // ========================================

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Your account is inactive. Please contact support.',
      });
    }

    // ========================================
    // 7. ATTACH USER TO REQUEST
    // ========================================

    req.user = {
      id: user._id,
      role: user.role,
    };

    // Continue to the requested route
    return next();

  } catch (error) {
    console.error('Authentication middleware error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Authentication failed due to a server error',
    });
  }
};

module.exports = authMiddleware;