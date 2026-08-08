const express = require('express');
const cors = require('cors');
const config = require('./config');
const { errorHandler } = require('./middleware/errorHandler');

// Route imports
const authRoutes = require('./routes/auth.routes');
const eventRoutes = require('./routes/event.routes');
const photoRoutes = require('./routes/photo.routes');
const publicRoutes = require('./routes/public.routes');

const app = express();

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

// CORS — Allow Vercel frontend, local dev, and all guest origins dynamically
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like Postman or server-to-server) or any frontend origin
      callback(null, true);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Handle CORS Preflight Requests explicitly for all endpoints
app.options('*', cors());

// JSON body parsing with size limit
app.use(express.json({ limit: '10mb' }));

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/public', publicRoutes);
app.use('/api', photoRoutes);

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'healthy', service: 'event-photo-ai-backend', version: '0.1.0' });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'healthy', service: 'event-photo-ai-backend', version: '0.1.0' });
});

// ---------------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------------

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Route not found' });
});

// Global error handler (must be last)
app.use(errorHandler);

module.exports = app;
