const { Router } = require('express');
const eventController = require('../controllers/event.controller');
const { authenticate } = require('../middleware/auth');
const { validateRequired, validateUUIDParams } = require('../middleware/validate');

const router = Router();

// All event routes require authentication
router.use(authenticate);

router.post('/',
  validateRequired(['name']),
  eventController.createEvent
);

router.get('/', eventController.getEvents);

router.get('/:id',
  validateUUIDParams('id'),
  eventController.getEvent
);

router.patch('/:id',
  validateUUIDParams('id'),
  eventController.updateEvent
);

router.delete('/:id',
  validateUUIDParams('id'),
  eventController.deleteEvent
);

router.get('/:id/processing-status',
  validateUUIDParams('id'),
  eventController.getProcessingStatus
);

/* Access control routes */
router.get('/:id/access',
  validateUUIDParams('id'),
  eventController.getAccessList
);

router.post('/:id/access/invite',
  validateUUIDParams('id'),
  validateRequired(['email']),
  eventController.inviteGuest
);

router.patch('/:id/access/:accessId',
  validateUUIDParams('id', 'accessId'),
  validateRequired(['status']),
  eventController.updateAccessStatus
);

router.delete('/:id/access/:accessId',
  validateUUIDParams('id', 'accessId'),
  eventController.deleteAccess
);

module.exports = router;
