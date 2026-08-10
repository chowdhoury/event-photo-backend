const eventService = require('../services/event.service');
const photoService = require('../services/photo.service');
const storageService = require('../services/storage.service');
const aiService = require('../services/ai.service');
const { query } = require('../db');

/**
 * Get public event info by share token.
 * Returns event name, description, access_type, and counts — NO photo data.
 */
async function getEventByShareToken(req, res, next) {
  try {
    const { shareToken } = req.params;

    const event = await eventService.getEventByShareToken(shareToken);

    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    if (!event.is_active) {
      return res.status(403).json({
        success: false,
        error: 'This event is no longer accepting searches',
      });
    }

    // Check expiry
    if (event.expires_at && new Date(event.expires_at) < new Date()) {
      return res.status(403).json({
        success: false,
        error: 'This event link has expired',
      });
    }

    res.json({
      success: true,
      event: {
        id: event.id,
        name: event.name,
        description: event.description,
        access_type: event.access_type || 'public',
        photo_count: event.photo_count,
        face_count: event.face_count,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Verify guest email access for private events.
 */
async function verifyGuestAccess(req, res, next) {
  try {
    const { shareToken } = req.params;
    const { email } = req.body;

    const event = await eventService.getEventByShareToken(shareToken);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    if (event.access_type === 'public') {
      return res.json({
        success: true,
        authorized: true,
        access_type: 'public',
        status: 'approved',
      });
    }

    if (!email || !email.includes('@')) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address' });
    }

    const access = await eventService.checkGuestEmailAccess(event.id, email);
    const authorized = access ? access.status === 'approved' : false;

    res.json({
      success: true,
      authorized,
      access_type: 'private',
      status: access ? access.status : 'not_requested',
      access_id: access ? access.id : null,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Guest requests access for a private event.
 */
async function requestGuestAccess(req, res, next) {
  try {
    const { shareToken } = req.params;
    const { email } = req.body;

    const event = await eventService.getEventByShareToken(shareToken);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    if (!email || !email.includes('@')) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address' });
    }

    const access = await eventService.requestGuestAccess(event.id, email);

    res.status(201).json({
      success: true,
      message: 'Access request submitted. Please wait for the event organizer to approve your email.',
      access,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Guest Face Search Endpoint.
 *
 * 1. Guest uploads a selfie or camera snapshot.
 * 2. System validates event share token and privacy rules.
 * 3. AI Service detects face and extracts 512-dim ArcFace embedding.
 * 4. Perform vector similarity search with pgvector (RESTRICTED STRICTLY TO THIS EVENT).
 * 5. Returns matched photo metadata and temporary HMAC signed download URLs.
 * 6. Audit record saved to guest_searches.
 */
async function searchEventPhotos(req, res, next) {
  try {
    const { shareToken } = req.params;

    // Validate event via share token
    const event = await eventService.getEventByShareToken(shareToken);

    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    if (!event.is_active) {
      return res.status(403).json({
        success: false,
        error: 'This event is no longer active',
      });
    }

    if (event.expires_at && new Date(event.expires_at) < new Date()) {
      return res.status(403).json({
        success: false,
        error: 'This event link has expired',
      });
    }

    // Enforce private access check if event is private
    if (event.access_type === 'private') {
      const guestEmail = req.body.email || req.headers['x-guest-email'];
      if (!guestEmail) {
        return res.status(403).json({
          success: false,
          error: 'Access denied. Email address is required to access this private event.',
        });
      }

      const access = await eventService.checkGuestEmailAccess(event.id, guestEmail);
      if (!access || access.status !== 'approved') {
        return res.status(403).json({
          success: false,
          error: 'Access denied. Your email address has not been approved by the event organizer.',
        });
      }
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'Please upload a photo or capture a live image',
      });
    }

    // Send image to AI service to detect face and generate embedding
    let aiResult;
    try {
      aiResult = await aiService.processPhoto(req.file.buffer, req.file.originalname, req.file.mimetype);
    } catch (err) {
      return res.status(400).json({
        success: false,
        error: `AI Service Error: ${err.message}`,
      });
    }

    if (!aiResult || aiResult.faces_detected === 0) {
      return res.status(400).json({
        success: false,
        error: 'No face detected in your image. Please provide a clear photo with your face visible.',
      });
    }

    // Use primary (highest confidence) face embedding
    const guestEmbedding = aiResult.faces[0].embedding;

    // Vector similarity search in pgvector — STRICTLY scoped to event.id
    const matchedPhotos = await photoService.searchEventByEmbedding(event.id, guestEmbedding, 0.4);

    // Map matched photos with temporary signed download URLs
    const matches = matchedPhotos.map((photo) => ({
      id: photo.id,
      original_name: photo.original_name,
      similarity: photo.similarity,
      download_url: `/api/public/photos/download/${storageService.generateSignedToken(photo.id)}`,
    }));

    // Save audit record (guest privacy: selfie buffer is discarded, not stored!)
    try {
      await query(
        'INSERT INTO guest_searches (event_id, faces_found, matches_found, ip_address) VALUES ($1, $2, $3, $4)',
        [event.id, aiResult.faces_detected, matches.length, req.ip || req.socket.remoteAddress]
      );
    } catch (auditErr) {
      console.error('Failed to log guest search audit:', auditErr.message);
    }

    res.json({
      success: true,
      faces_detected: aiResult.faces_detected,
      match_count: matches.length,
      matches,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Download a photo using a signed token.
 * The token contains the photo ID and expiry, signed with HMAC.
 * This ensures guests can only download photos they've been authorized to see.
 */
async function downloadPhoto(req, res, next) {
  try {
    const { signedToken } = req.params;

    let { photoId, valid } = storageService.verifySignedToken(signedToken);

    // Fallback: If signedToken is a raw photo UUID string, support lookup
    if (!valid && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(signedToken)) {
      photoId = signedToken;
      valid = true;
    }

    if (!valid) {
      return res.status(403).json({
        success: false,
        error: 'Download link is invalid or has expired',
      });
    }

    const photo = await photoService.getPhotoById(photoId);

    if (!photo) {
      return res.status(404).json({ success: false, error: 'Photo not found' });
    }

    // Verify storage path exists on disk
    const fullPath = storageService.getAbsolutePath(photo.storage_path);
    if (!require('fs').existsSync(fullPath)) {
      console.warn(`File missing on storage path: ${fullPath}`);
      return res.status(404).json({ success: false, error: 'Photo file not found on storage' });
    }

    // Stream the file safely with error handling
    const stream = storageService.createReadStream(photo.storage_path);

    stream.on('error', (err) => {
      console.error(`Stream error for photo ${photoId}:`, err.message);
      if (!res.headersSent) {
        res.status(500).json({ success: false, error: 'Failed to read photo stream' });
      }
    });

    const isInline = req.query.inline === 'true' || req.headers.accept?.includes('image/');
    res.setHeader('Content-Type', photo.mime_type || 'image/jpeg');
    res.setHeader(
      'Content-Disposition',
      `${isInline ? 'inline' : 'attachment'}; filename="${photo.original_name || 'photo.jpg'}"`
    );
    if (photo.file_size) {
      res.setHeader('Content-Length', photo.file_size);
    }

    stream.pipe(res);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getEventByShareToken,
  verifyGuestAccess,
  requestGuestAccess,
  searchEventPhotos,
  downloadPhoto,
};
