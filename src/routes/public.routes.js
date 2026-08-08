const { Router } = require('express');
const multer = require('multer');
const publicController = require('../controllers/public.controller');
const config = require('../config');

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxFileSizeMB * 1024 * 1024,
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

// Guest-accessible routes
router.get('/events/:shareToken', publicController.getEventByShareToken);

// Guest email access verification & request routes
router.post('/events/:shareToken/verify-access', publicController.verifyGuestAccess);
router.post('/events/:shareToken/request-access', publicController.requestGuestAccess);

// Guest face search endpoint (accepts single selfie image)
router.post('/events/:shareToken/search', upload.single('image'), publicController.searchEventPhotos);

// Signed download — the token itself is the authorization
router.get('/photos/download/:signedToken', publicController.downloadPhoto);

module.exports = router;
