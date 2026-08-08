const { Router } = require('express');
const multer = require('multer');
const photoController = require('../controllers/photo.controller');
const { authenticate } = require('../middleware/auth');
const { validateUUIDParams } = require('../middleware/validate');
const config = require('../config');

const router = Router();

// All photo routes require authentication
router.use(authenticate);

// Multer configuration: memory storage, size and file count limits
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxFileSizeMB * 1024 * 1024,
    files: config.maxFilesPerUpload,
  },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}. Allowed: JPEG, PNG, WebP`));
    }
  },
});

router.post('/events/:eventId/photos',
  validateUUIDParams('eventId'),
  upload.array('photos', config.maxFilesPerUpload),
  photoController.uploadPhotos
);

router.get('/events/:eventId/photos',
  validateUUIDParams('eventId'),
  photoController.getPhotos
);

router.delete('/events/:eventId/photos',
  validateUUIDParams('eventId'),
  photoController.deleteAllPhotos
);

router.delete('/photos/:photoId',
  validateUUIDParams('photoId'),
  photoController.deletePhoto
);

module.exports = router;
