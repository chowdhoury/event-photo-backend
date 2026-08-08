const eventService = require('../services/event.service');
const storageService = require('../services/storage.service');

async function createEvent(req, res, next) {
  try {
    const { name, description, access_type } = req.body;

    if (!name || name.trim().length < 2) {
      return res.status(400).json({
        success: false,
        error: 'Event name must be at least 2 characters long',
      });
    }

    const event = await eventService.createEvent(req.user.id, name, description, access_type);

    res.status(201).json({ success: true, event });
  } catch (err) {
    next(err);
  }
}

async function getEvents(req, res, next) {
  try {
    const events = await eventService.getEventsByOwner(req.user.id);
    res.json({ success: true, events });
  } catch (err) {
    next(err);
  }
}

async function getEvent(req, res, next) {
  try {
    const event = await eventService.getEventById(req.params.id, req.user.id);

    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    res.json({ success: true, event });
  } catch (err) {
    next(err);
  }
}

async function updateEvent(req, res, next) {
  try {
    const { name, description, is_active, access_type, expires_at } = req.body;

    const event = await eventService.updateEvent(req.params.id, req.user.id, {
      name,
      description,
      is_active,
      access_type,
      expires_at,
    });

    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    res.json({ success: true, event });
  } catch (err) {
    next(err);
  }
}

async function deleteEvent(req, res, next) {
  try {
    // Check ownership first
    const event = await eventService.getEventById(req.params.id, req.user.id);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    // Delete stored files for this event
    await storageService.deleteEventFiles(req.params.id);

    // Delete from DB (cascades to photos and face_embeddings)
    await eventService.deleteEvent(req.params.id, req.user.id);

    res.json({ success: true, message: 'Event deleted' });
  } catch (err) {
    next(err);
  }
}

async function getProcessingStatus(req, res, next) {
  try {
    // Verify ownership
    const event = await eventService.getEventById(req.params.id, req.user.id);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    const status = await eventService.getProcessingStatus(req.params.id);
    res.json({ success: true, status });
  } catch (err) {
    next(err);
  }
}

/* =========================================================================
   ACCESS MANAGEMENT CONTROLLER (ORGANIZER ONLY)
   ========================================================================= */

async function getAccessList(req, res, next) {
  try {
    const event = await eventService.getEventById(req.params.id, req.user.id);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    const accessList = await eventService.getEventAccessList(req.params.id);
    res.json({ success: true, access_list: accessList });
  } catch (err) {
    next(err);
  }
}

async function inviteGuest(req, res, next) {
  try {
    const { email, status } = req.body;
    if (!email || !email.includes('@')) {
      return res.status(400).json({ success: false, error: 'Valid guest email is required' });
    }

    const event = await eventService.getEventById(req.params.id, req.user.id);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    const access = await eventService.inviteGuestEmail(req.params.id, email, status || 'approved');
    res.status(201).json({ success: true, access });
  } catch (err) {
    next(err);
  }
}

async function updateAccessStatus(req, res, next) {
  try {
    const { status } = req.body;
    if (!['approved', 'pending', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Invalid status value' });
    }

    const event = await eventService.getEventById(req.params.id, req.user.id);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    const access = await eventService.updateGuestAccessStatus(req.params.id, req.params.accessId, status);
    if (!access) {
      return res.status(404).json({ success: false, error: 'Access request not found' });
    }

    res.json({ success: true, access });
  } catch (err) {
    next(err);
  }
}

async function deleteAccess(req, res, next) {
  try {
    const event = await eventService.getEventById(req.params.id, req.user.id);
    if (!event) {
      return res.status(404).json({ success: false, error: 'Event not found' });
    }

    const deleted = await eventService.deleteGuestAccess(req.params.id, req.params.accessId);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Access request not found' });
    }

    res.json({ success: true, message: 'Guest access removed' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createEvent,
  getEvents,
  getEvent,
  updateEvent,
  deleteEvent,
  getProcessingStatus,
  getAccessList,
  inviteGuest,
  updateAccessStatus,
  deleteAccess,
};
