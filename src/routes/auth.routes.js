const { Router } = require('express');
const authController = require('../controllers/auth.controller');
const { authenticate } = require('../middleware/auth');
const { validateRequired } = require('../middleware/validate');

const router = Router();

router.post('/register',
  validateRequired(['email', 'password', 'name']),
  authController.register
);

router.post('/login',
  validateRequired(['email', 'password']),
  authController.login
);

router.get('/me', authenticate, authController.getMe);

module.exports = router;
