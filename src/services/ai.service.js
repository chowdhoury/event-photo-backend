/**
 * HTTP client for the Python FastAPI AI service.
 *
 * All AI/ML operations (face detection, embedding generation) are delegated
 * to the Python service. This module handles the HTTP communication,
 * including multipart file uploads and error handling.
 */

const axios = require('axios');
const FormData = require('form-data');
const config = require('../config');

const aiClient = axios.create({
  baseURL: config.aiServiceUrl,
  timeout: 60000, // 60s timeout — face processing can be slow on CPU
});

/**
 * Check if the AI service is healthy and models are loaded.
 */
async function healthCheck() {
  const { data } = await aiClient.get('/health');
  return data;
}

/**
 * Process a photo through the full AI pipeline:
 * face detection → alignment → ArcFace embedding generation.
 *
 * @param {Buffer} imageBuffer - Image file contents
 * @param {string} filename - Original filename (for content-type detection)
 * @param {string} mimeType - MIME type of the image
 * @returns {Promise<Object>} Processing result with faces and embeddings
 */
async function processPhoto(imageBuffer, filename, mimeType) {
  const form = new FormData();
  form.append('file', imageBuffer, {
    filename: filename,
    contentType: mimeType,
  });

  const { data } = await aiClient.post('/api/face/process-photo', form, {
    headers: form.getHeaders(),
    maxContentLength: config.maxFileSizeMB * 1024 * 1024 * 2,
    maxBodyLength: config.maxFileSizeMB * 1024 * 1024 * 2,
  });

  return data;
}

/**
 * Detect faces in an image without generating embeddings.
 *
 * @param {Buffer} imageBuffer
 * @param {string} filename
 * @param {string} mimeType
 * @returns {Promise<Object>} Detection results
 */
async function detectFaces(imageBuffer, filename, mimeType) {
  const form = new FormData();
  form.append('file', imageBuffer, {
    filename: filename,
    contentType: mimeType,
  });

  const { data } = await aiClient.post('/api/face/detect', form, {
    headers: form.getHeaders(),
  });

  return data;
}

/**
 * Check if the AI service is reachable.
 * @returns {Promise<boolean>}
 */
async function isAvailable() {
  try {
    const health = await healthCheck();
    return health.status === 'healthy' && health.model_loaded === true;
  } catch {
    return false;
  }
}

module.exports = {
  healthCheck,
  processPhoto,
  detectFaces,
  isAvailable,
};
