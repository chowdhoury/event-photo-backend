const crypto = require('crypto');
const { query } = require('../db');

/**
 * Generate a cryptographically secure share token for event links.
 * 32 random bytes = 64-char hex string, providing 256 bits of entropy.
 */
function generateShareToken() {
  return crypto.randomBytes(32).toString('hex');
}

async function createEvent(ownerId, name, description, accessType = 'public') {
  const shareToken = generateShareToken();
  const validAccessType = ['public', 'private'].includes(accessType) ? accessType : 'public';

  const result = await query(
    `INSERT INTO events (owner_id, name, description, share_token, access_type)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, owner_id, name, description, share_token, is_active, access_type,
               photo_count, face_count, expires_at, created_at, updated_at`,
    [ownerId, name.trim(), description?.trim() || null, shareToken, validAccessType]
  );

  return result.rows[0];
}

async function getEventsByOwner(ownerId) {
  const result = await query(
    `SELECT id, name, description, share_token, is_active, access_type,
            photo_count, face_count, expires_at, created_at, updated_at
     FROM events
     WHERE owner_id = $1
     ORDER BY created_at DESC`,
    [ownerId]
  );
  return result.rows;
}

async function getEventById(eventId, ownerId) {
  const result = await query(
    `SELECT id, owner_id, name, description, share_token, is_active, access_type,
            photo_count, face_count, expires_at, created_at, updated_at
     FROM events
     WHERE id = $1 AND owner_id = $2`,
    [eventId, ownerId]
  );
  return result.rows[0] || null;
}

async function updateEvent(eventId, ownerId, updates) {
  const allowedFields = ['name', 'description', 'is_active', 'access_type', 'expires_at'];
  const setClauses = [];
  const values = [];
  let paramIndex = 1;

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      if (field === 'access_type' && !['public', 'private'].includes(updates[field])) {
        continue;
      }
      setClauses.push(`${field} = $${paramIndex}`);
      values.push(updates[field]);
      paramIndex++;
    }
  }

  if (setClauses.length === 0) {
    return getEventById(eventId, ownerId);
  }

  setClauses.push(`updated_at = NOW()`);
  values.push(eventId, ownerId);

  const result = await query(
    `UPDATE events
     SET ${setClauses.join(', ')}
     WHERE id = $${paramIndex} AND owner_id = $${paramIndex + 1}
     RETURNING id, owner_id, name, description, share_token, is_active, access_type,
               photo_count, face_count, expires_at, created_at, updated_at`,
    values
  );

  return result.rows[0] || null;
}

async function deleteEvent(eventId, ownerId) {
  const result = await query(
    'DELETE FROM events WHERE id = $1 AND owner_id = $2 RETURNING id',
    [eventId, ownerId]
  );
  return result.rowCount > 0;
}

async function getEventByShareToken(shareToken) {
  const result = await query(
    `SELECT id, name, description, is_active, access_type, photo_count, face_count,
            expires_at, created_at
     FROM events
     WHERE share_token = $1`,
    [shareToken]
  );
  return result.rows[0] || null;
}

async function getProcessingStatus(eventId) {
  const result = await query(
    `SELECT
       COUNT(*)::int AS total_photos,
       COUNT(*) FILTER (WHERE processing_status = 'pending')::int AS pending,
       COUNT(*) FILTER (WHERE processing_status = 'processing')::int AS processing,
       COUNT(*) FILTER (WHERE processing_status = 'completed')::int AS completed,
       COUNT(*) FILTER (WHERE processing_status = 'failed')::int AS failed
     FROM photos
     WHERE event_id = $1`,
    [eventId]
  );

  const facesResult = await query(
    'SELECT COUNT(*)::int AS total_faces FROM face_embeddings WHERE event_id = $1',
    [eventId]
  );

  return {
    ...result.rows[0],
    total_faces: facesResult.rows[0].total_faces,
  };
}

async function updateEventCounts(eventId) {
  await query(
    `UPDATE events SET
       photo_count = (SELECT COUNT(*) FROM photos WHERE event_id = $1),
       face_count = (SELECT COUNT(*) FROM face_embeddings WHERE event_id = $1),
       updated_at = NOW()
     WHERE id = $1`,
    [eventId]
  );
}

/* =========================================================================
   EVENT ACCESS CONTROL & GUEST EMAIL PERMISSIONS
   ========================================================================= */

async function getEventAccessList(eventId) {
  const result = await query(
    `SELECT id, event_id, guest_email, status, requested_at, updated_at
     FROM event_access
     WHERE event_id = $1
     ORDER BY requested_at DESC`,
    [eventId]
  );
  return result.rows;
}

async function inviteGuestEmail(eventId, guestEmail, status = 'approved') {
  const email = guestEmail.trim().toLowerCase();
  const validStatus = ['approved', 'pending', 'rejected'].includes(status) ? status : 'approved';

  const result = await query(
    `INSERT INTO event_access (event_id, guest_email, status)
     VALUES ($1, $2, $3)
     ON CONFLICT (event_id, guest_email)
     DO UPDATE SET status = EXCLUDED.status, updated_at = NOW()
     RETURNING id, event_id, guest_email, status, requested_at, updated_at`,
    [eventId, email, validStatus]
  );
  return result.rows[0];
}

async function updateGuestAccessStatus(eventId, accessId, status) {
  const validStatus = ['approved', 'pending', 'rejected'].includes(status) ? status : 'approved';

  const result = await query(
    `UPDATE event_access
     SET status = $1, updated_at = NOW()
     WHERE id = $2 AND event_id = $3
     RETURNING id, event_id, guest_email, status, requested_at, updated_at`,
    [validStatus, accessId, eventId]
  );
  return result.rows[0] || null;
}

async function deleteGuestAccess(eventId, accessId) {
  const result = await query(
    'DELETE FROM event_access WHERE id = $1 AND event_id = $2 RETURNING id',
    [accessId, eventId]
  );
  return result.rowCount > 0;
}

async function checkGuestEmailAccess(eventId, guestEmail) {
  const email = guestEmail.trim().toLowerCase();
  const result = await query(
    `SELECT id, event_id, guest_email, status, requested_at, updated_at
     FROM event_access
     WHERE event_id = $1 AND guest_email = $2`,
    [eventId, email]
  );
  return result.rows[0] || null;
}

async function requestGuestAccess(eventId, guestEmail) {
  const email = guestEmail.trim().toLowerCase();

  const result = await query(
    `INSERT INTO event_access (event_id, guest_email, status)
     VALUES ($1, $2, 'pending')
     ON CONFLICT (event_id, guest_email)
     DO UPDATE SET updated_at = NOW()
     RETURNING id, event_id, guest_email, status, requested_at, updated_at`,
    [eventId, email]
  );
  return result.rows[0];
}

module.exports = {
  createEvent,
  getEventsByOwner,
  getEventById,
  updateEvent,
  deleteEvent,
  getEventByShareToken,
  getProcessingStatus,
  updateEventCounts,
  getEventAccessList,
  inviteGuestEmail,
  updateGuestAccessStatus,
  deleteGuestAccess,
  checkGuestEmailAccess,
  requestGuestAccess,
};
