
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();

const connectDB = require('./config/db');

const auditRoutes = require('./routes/auditRoutes');
const authRoutes = require('./routes/authRoutes');
const performanceRoutes = require('./routes/performanceRoutes');

const {
  notFound,
  errorHandler,
} = require('./middleware/errorMiddleware');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

// ========================================
// SECURITY CONFIGURATION
// ========================================

app.disable('x-powered-by');

// Apply HTTP security headers
app.use(helmet());

// Configure allowed frontend origins
const allowedOrigins = (
  process.env.CORS_ORIGIN || 'http://localhost:5173'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ========================================
// REQUEST BODY CONFIGURATION
// ========================================

app.use(
  express.json({
    limit: '1mb',
    strict: true,
  })
);

// ========================================
// NOSQL INJECTION PROTECTION
// ========================================

const checkForUnsafeKeys = (value) => {
  if (Array.isArray(value)) {
    return value.some(checkForUnsafeKeys);
  }

  if (value !== null && typeof value === 'object') {
    return Object.entries(value).some(([key, nestedValue]) => {
      if (key.startsWith('$') || key.includes('.')) {
        return true;
      }

      return checkForUnsafeKeys(nestedValue);
    });
  }

  return false;
};

const preventNoSQLInjection = (req, res, next) => {
  if (checkForUnsafeKeys(req.body)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid request data detected.',
    });
  }

  next();
};

app.use(preventNoSQLInjection);

// ========================================
// HEALTH CHECK
// ========================================

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'SEO Audit Platform API is running',
  });
});

// ========================================
// API ROUTES
// ========================================

app.use('/api/auth', authRoutes);
app.use('/api/audits', auditRoutes);
app.use('/api/performance', performanceRoutes);

// ========================================
// ERROR HANDLING
// ========================================

app.use(notFound);
app.use(errorHandler);

// ========================================
// START SERVER
// ========================================

const startServer = async () => {
  try {
    await connectDB();

    const server = app.listen(PORT, '127.0.0.1', () => {
      console.log(`Server running at http://127.0.0.1:${PORT}`);
      console.log('MongoDB connection established');
      console.log('API routes are ready');
      console.log('Helmet security headers enabled');
      console.log('Request security middleware is enabled');
    });

    server.on('error', (error) => {
      console.error('Server listening error:', error);
    });

  } catch (error) {
    console.error('Server startup failed:', error);
    process.exit(1);
  }
};

startServer();

module.exports = app;
