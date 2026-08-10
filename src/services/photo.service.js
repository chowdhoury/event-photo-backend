/**
 * Photo management service.
 *
 * Handles the full lifecycle: upload → storage → AI processing → embedding storage.
 * This is where the Node.js backend connects to the Python AI service.
 */

const { query, getClient } = require('../db');
const storageService = require('./storage.service');
const aiService = require('./ai.service');
const eventService = require('./event.service');

/**
 * Save uploaded photos to storage and create database records.
 * Photos start with processing_status = 'pending'.
 *
 * @param {string} eventId - Event UUID
 * @param {Array<{buffer: Buffer, originalname: string, mimetype: string, size: number}>} files - Multer file objects
 * @returns {Promise<Array>} Created photo records
 */
async function uploadPhotos(eventId, files) {
  const photos = [];

  for (const file of files) {
    // Save to private storage
    const storagePath = await storageService.saveFile(eventId, file.buffer, file.originalname);

    // Insert DB record
    const result = await query(
      `INSERT INTO photos (event_id, storage_path, original_name, mime_type, file_size)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, event_id, original_name, mime_type, file_size,
                 processing_status, face_count, created_at`,
      [eventId, storagePath, file.originalname, file.mimetype, file.size]
    );

    photos.push(result.rows[0]);
  }

  return photos;
}

/**
 * Process a single photo through the AI pipeline.
 *
 * Flow:
 * 1. Read the image from private storage
 * 2. Send to Python AI service for face detection + embedding
 * 3. Store each face embedding in pgvector
 * 4. Update photo status to 'completed'
 * 5. Update event-level counts
 *
 * @param {string} photoId - Photo UUID
 */
async function processPhoto(photoId) {
  const client = await getClient();

  try {
    // Get photo record
    const { rows } = await client.query(
      'SELECT id, event_id, storage_path, original_name, mime_type FROM photos WHERE id = $1',
      [photoId]
    );

    if (rows.length === 0) {
      throw Object.assign(new Error('Photo not found'), { statusCode: 404 });
    }

    const photo = rows[0];

    // Mark as processing
    await client.query(
      "UPDATE photos SET processing_status = 'processing' WHERE id = $1",
      [photoId]
    );

    // Read image from storage safely
    let imageBuffer;
    try {
      imageBuffer = await storageService.readFile(photo.storage_path);
    } catch (readErr) {
      console.error(`File missing on storage for photo ${photoId}:`, readErr.message);
      await client.query(
        "UPDATE photos SET processing_status = 'failed', error_message = $2 WHERE id = $1",
        [photoId, `File missing on storage: ${readErr.message}`]
      );
      await eventService.updateEventCounts(photo.event_id);
      return;
    }

    // Send to AI service for face detection and embedding generation
    let aiResult;
    try {
      aiResult = await aiService.processPhoto(imageBuffer, photo.original_name, photo.mime_type);
    } catch (err) {
      // AI service error — mark photo as failed
      await client.query(
        "UPDATE photos SET processing_status = 'failed', error_message = $2 WHERE id = $1",
        [photoId, `AI service error: ${err.message}`]
      );
      await eventService.updateEventCounts(photo.event_id);
      return;
    }

    // Update photo dimensions if returned by AI service
    if (aiResult.image_width && aiResult.image_height) {
      await client.query(
        'UPDATE photos SET width = $2, height = $3 WHERE id = $1',
        [photoId, aiResult.image_width, aiResult.image_height]
      );
    }

    // Store face embeddings in pgvector
    await client.query('BEGIN');

    try {
      for (const face of aiResult.faces) {
        // pgvector expects the vector as a string: '[0.1, 0.2, ...]'
        const embeddingStr = `[${face.embedding.join(',')}]`;

        await client.query(
          `INSERT INTO face_embeddings
             (event_id, photo_id, embedding, bbox_x, bbox_y, bbox_width, bbox_height, confidence, model_name)
           VALUES ($1, $2, $3::vector, $4, $5, $6, $7, $8, $9)`,
          [
            photo.event_id,
            photoId,
            embeddingStr,
            face.bbox.x,
            face.bbox.y,
            face.bbox.width,
            face.bbox.height,
            face.confidence,
            aiResult.model_name,
          ]
        );
      }

      // Update photo status
      await client.query(
        "UPDATE photos SET processing_status = 'completed', face_count = $2 WHERE id = $1",
        [photoId, aiResult.faces_detected]
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      await client.query(
        "UPDATE photos SET processing_status = 'failed', error_message = $2 WHERE id = $1",
        [photoId, `Embedding storage error: ${err.message}`]
      );
    }

    // Update event-level counts
    await eventService.updateEventCounts(photo.event_id);

  } finally {
    client.release();
  }
}

/**
 * Process all pending photos for an event.
 * For the MVP this runs synchronously. In production, this would
 * be dispatched to a background job queue (e.g., BullMQ + Redis).
 *
 * @param {string} eventId
 */
async function processEventPhotos(eventId) {
  const { rows: pendingPhotos } = await query(
    "SELECT id FROM photos WHERE event_id = $1 AND processing_status = 'pending' ORDER BY created_at",
    [eventId]
  );

  console.log(`Processing ${pendingPhotos.length} photos for event ${eventId}`);

  for (const photo of pendingPhotos) {
    try {
      await processPhoto(photo.id);
    } catch (err) {
      console.error(`Failed to process photo ${photo.id}:`, err.message);
    }
  }
}

/**
 * Get all photos for an event (organizer view).
 */
async function getPhotosByEvent(eventId) {
  const result = await query(
    `SELECT id, original_name, mime_type, file_size, width, height,
            processing_status, face_count, error_message, created_at
     FROM photos
     WHERE event_id = $1
     ORDER BY created_at DESC`,
    [eventId]
  );
  return result.rows;
}

/**
 * Get a photo record by ID.
 */
async function getPhotoById(photoId) {
  const result = await query(
    `SELECT p.id, p.event_id, p.storage_path, p.original_name, p.mime_type,
            p.file_size, p.width, p.height, p.processing_status,
            e.owner_id
     FROM photos p
     JOIN events e ON e.id = p.event_id
     WHERE p.id = $1`,
    [photoId]
  );
  return result.rows[0] || null;
}

/**
 * Delete a photo (storage + DB). Authorization checked by caller.
 */
async function deletePhoto(photoId, storagePath) {
  // Delete from storage
  await storageService.deleteFile(storagePath);

  // DB cascades handle face_embeddings deletion
  const result = await query('DELETE FROM photos WHERE id = $1 RETURNING event_id', [photoId]);

  return result.rowCount > 0;
}

/**
 * Search event photos by facial embedding similarity (pgvector).
 *
 * Scoped STRICTLY to a single event_id. Uses pgvector cosine distance (<=>).
 * Returns matching photos that meet or exceed the similarity threshold (default 0.4).
 *
 * @param {string} eventId - Event UUID
 * @param {Array<number>} guestEmbedding - 512-dim ArcFace embedding vector
 * @param {number} [similarityThreshold=0.4] - Minimum cosine similarity score
 * @returns {Promise<Array>} List of matching photos with similarity scores
 */
async function searchEventByEmbedding(eventId, guestEmbedding, similarityThreshold = 0.4) {
  const embeddingStr = `[${guestEmbedding.join(',')}]`;

  const result = await query(
    `SELECT DISTINCT ON (p.id)
            p.id, p.original_name, p.mime_type, p.file_size, p.width, p.height,
            ROUND((1 - (fe.embedding <=> $1::vector))::numeric, 4) AS similarity
     FROM face_embeddings fe
     JOIN photos p ON p.id = fe.photo_id
     WHERE fe.event_id = $2
       AND (1 - (fe.embedding <=> $1::vector)) >= $3
     ORDER BY p.id, similarity DESC`,
    [embeddingStr, eventId, similarityThreshold]
  );

  // Sort by similarity descending
  return result.rows.sort((a, b) => b.similarity - a.similarity);
}

/**
 * Delete all photos for an event (storage + DB).
 */
async function deleteAllPhotosByEvent(eventId) {
  await storageService.deleteEventFiles(eventId);
  const result = await query('DELETE FROM photos WHERE event_id = $1', [eventId]);
  await eventService.updateEventCounts(eventId);
  return result.rowCount;
}

module.exports = {
  uploadPhotos,
  processPhoto,
  processEventPhotos,
  getPhotosByEvent,
  getPhotoById,
  deletePhoto,
  searchEventByEmbedding,
  deleteAllPhotosByEvent,
};
