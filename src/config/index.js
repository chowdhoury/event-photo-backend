const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const config = {
  port: parseInt(process.env.PORT, 10) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',

  // Database
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/event_photo_ai',

  // JWT
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  // AI Service
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',

  // Storage
  storagePath: path.resolve(process.env.STORAGE_PATH || path.join(__dirname, '..', '..', 'storage')),

  // Upload limits
  maxFileSizeMB: parseInt(process.env.MAX_FILE_SIZE_MB, 10) || 10,
  maxFilesPerUpload: parseInt(process.env.MAX_FILES_PER_UPLOAD, 10) || 500,

  // CORS
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',

  // Signed URL secret (derived from JWT secret for simplicity in dev)
  get signedUrlSecret() {
    return process.env.SIGNED_URL_SECRET || this.jwtSecret || 'dev-signed-url-secret';
  },

  // Signed URL expiry in seconds (1 hour default)
  signedUrlExpirySeconds: parseInt(process.env.SIGNED_URL_EXPIRY_SECONDS, 10) || 3600,
};

// Validate required config in production
if (config.nodeEnv === 'production') {
  const required = ['jwtSecret', 'databaseUrl'];
  for (const key of required) {
    if (!config[key]) {
      throw new Error(`Missing required environment variable for: ${key}`);
    }
  }
}

// Dev-mode fallback for JWT secret
if (!config.jwtSecret) {
  config.jwtSecret = 'dev-jwt-secret-do-not-use-in-production';
  if (config.nodeEnv !== 'test') {
    console.warn('WARNING: Using default JWT secret. Set JWT_SECRET in .env for production.');
  }
}

module.exports = config;
