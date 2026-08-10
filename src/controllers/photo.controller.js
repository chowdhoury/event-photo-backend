const photoService = require('../services/photo.service');
const eventService = require('../services/event.service');
const storageService = require('../services/storage.service');

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function uploadPhotos(req, res, next) {
  try {
    const { eventId } = req.params;

    // Verify event ownership
    const event = await eventService.getEventById(eventId, req.user.id);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, error: 'No files uploaded' });
    }

    // Validate MIME types
    for (const file of req.files) {
      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        return res.status(400).json({
          success: false,
          error: `Unsupported file type: ${file.mimetype}. Allowed: JPEG, PNG, WebP`,
        });
      }
    }

    // Save photos to storage and DB
    const rawPhotos = await photoService.uploadPhotos(eventId, req.files);
    const photos = rawPhotos.map((photo) => ({
      ...photo,
      download_url: `/api/public/photos/download/${storageService.generateSignedToken(photo.id)}`,
    }));

    // Trigger AI processing asynchronously
    photoService.processEventPhotos(eventId).catch((err) => {
      console.error(`Background processing error for event ${eventId}:`, err.message);
    });

    res.status(201).json({
      success: true,
      message: `${photos.length} photo(s) uploaded. Processing started.`,
      photos,
    });
  } catch (err) {
    next(err);
  }
}

async function getPhotos(req, res, next) {
  try {
    const { eventId } = req.params;

    // Verify event ownership
    const event = await eventService.getEventById(eventId, req.user.id);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    const rawPhotos = await photoService.getPhotosByEvent(eventId);
    const photos = rawPhotos.map((photo) => ({
      ...photo,
      download_url: `/api/public/photos/download/${storageService.generateSignedToken(photo.id)}`,
    }));

    res.json({ success: true, photos });
  } catch (err) {
    next(err);
  }
}

async function deletePhoto(req, res, next) {
  try {
    const photo = await photoService.getPhotoById(req.params.photoId);

    if (!photo) {
      return res.status(404).json({ success: false, error: 'Photo not found' });
    }

    // Verify ownership via the photo's event
    if (photo.owner_id !== req.user.id) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }

    await photoService.deletePhoto(photo.id, photo.storage_path);
    res.json({ success: true, message: 'Photo deleted' });
  } catch (err) {
    next(err);
  }
}

async function deleteAllPhotos(req, res, next) {
  try {
    const { eventId } = req.params;

    // Verify ownership
    const event = await eventService.getEventById(eventId, req.user.id);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    const count = await photoService.deleteAllPhotosByEvent(eventId);
    res.json({ success: true, message: `Deleted ${count} photo(s)` });
  } catch (err) {
    next(err);
  }
}

module.exports = { uploadPhotos, getPhotos, deletePhoto, deleteAllPhotos };
