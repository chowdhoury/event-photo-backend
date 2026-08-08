/**
 * Private file storage service.
 *
 * This implementation uses the local filesystem. The interface is designed
 * so that swapping to S3-compatible storage later requires changing only
 * this file — all other modules call these functions without knowing
 * the underlying storage backend.
 *
 * Storage layout:
 *   <storagePath>/events/<eventId>/original/<uuid>-<filename>
 *
 * Files are NEVER served statically. Downloads go through an authenticated
 * endpoint that streams the file after authorization checks.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const config = require('../config');

/**
 * Save a file to private storage.
 * @param {string} eventId - Event UUID
 * @param {Buffer} fileBuffer - File contents
 * @param {string} originalName - Original filename
 * @returns {Promise<string>} Relative storage path
 */
async function saveFile(eventId, fileBuffer, originalName) {
  const eventDir = path.join(config.storagePath, 'events', eventId, 'original');

  // Ensure directory exists
  await fs.promises.mkdir(eventDir, { recursive: true });

  // Generate a unique filename to avoid collisions
  const ext = path.extname(originalName).toLowerCase();
  const uniqueName = `${uuidv4()}${ext}`;
  const filePath = path.join(eventDir, uniqueName);

  await fs.promises.writeFile(filePath, fileBuffer);

  // Return relative path for database storage
  return path.join('events', eventId, 'original', uniqueName);
}

/**
 * Delete a single file from storage.
 * @param {string} storagePath - Relative storage path
 */
async function deleteFile(storagePath) {
  const fullPath = path.join(config.storagePath, storagePath);
  try {
    await fs.promises.unlink(fullPath);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    // File already gone — not an error
  }
}

/**
 * Delete all files for an event.
 * @param {string} eventId - Event UUID
 */
async function deleteEventFiles(eventId) {
  const eventDir = path.join(config.storagePath, 'events', eventId);
  try {
    await fs.promises.rm(eventDir, { recursive: true, force: true });
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

/**
 * Get the absolute filesystem path for a stored file.
 * @param {string} storagePath - Relative storage path
 * @returns {string} Absolute path
 */
function getAbsolutePath(storagePath) {
  return path.join(config.storagePath, storagePath);
}

/**
 * Read a file from storage as a Buffer.
 * @param {string} storagePath - Relative storage path
 * @returns {Promise<Buffer>}
 */
async function readFile(storagePath) {
  const fullPath = path.join(config.storagePath, storagePath);
  return fs.promises.readFile(fullPath);
}

/**
 * Create a readable stream for a stored file.
 * Used for streaming downloads without loading entire file into memory.
 * @param {string} storagePath - Relative storage path
 * @returns {fs.ReadStream}
 */
function createReadStream(storagePath) {
  const fullPath = path.join(config.storagePath, storagePath);
  return fs.createReadStream(fullPath);
}

/**
 * Generate a signed download token for a photo.
 * The token contains the storage path and expiry, signed with HMAC-SHA256.
 * This prevents guests from guessing or tampering with download URLs.
 *
 * @param {string} photoId - Photo UUID
 * @param {number} [expiresInSeconds] - Token validity period
 * @returns {string} Signed token (base64url encoded)
 */
function generateSignedToken(photoId, expiresInSeconds = config.signedUrlExpirySeconds) {
  const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const payload = `${photoId}:${expiresAt}`;
  const signature = crypto
    .createHmac('sha256', config.signedUrlSecret)
    .update(payload)
    .digest('base64url');

  // Combine payload and signature
  return Buffer.from(`${payload}:${signature}`).toString('base64url');
}

/**
 * Verify and decode a signed download token.
 * @param {string} token - Signed token from generateSignedToken
 * @returns {{ photoId: string, valid: boolean }}
 */
function verifySignedToken(token) {
  try {
    const decoded = Buffer.from(token, 'base64url').toString();
    const parts = decoded.split(':');

    if (parts.length !== 3) return { photoId: null, valid: false };

    const [photoId, expiresAtStr, signature] = parts;
    const expiresAt = parseInt(expiresAtStr, 10);

    // Check expiry
    if (Date.now() / 1000 > expiresAt) {
      return { photoId, valid: false };
    }

    // Verify signature
    const payload = `${photoId}:${expiresAtStr}`;
    const expectedSignature = crypto
      .createHmac('sha256', config.signedUrlSecret)
      .update(payload)
      .digest('base64url');

    const valid = crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expectedSignature)
    );

    return { photoId, valid };
  } catch {
    return { photoId: null, valid: false };
  }
}

module.exports = {
  saveFile,
  deleteFile,
  deleteEventFiles,
  getAbsolutePath,
  readFile,
  createReadStream,
  generateSignedToken,
  verifySignedToken,
};
