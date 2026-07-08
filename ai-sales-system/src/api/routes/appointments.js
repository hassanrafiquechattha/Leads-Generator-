import express from 'express';
import appointmentService from '../services/appointmentService.js';
import contactService from '../services/contactService.js';
import communicationService from '../services/communicationService.js';

const router = express.Router();

/**
 * POST /api/v1/appointments
 * Create a new appointment
 */
router.post('/', async (req, res, next) => {
  try {
    const {
      contact_id,
      start_time,
      end_time,
      type_id,
      location_type,
      location_details,
      notes,
      booked_via = 'manual'
    } = req.body;

    // Validate required fields
    if (!contact_id || !start_time) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'contact_id and start_time are required'
      });
    }

    // Check availability
    const available = await appointmentService.checkAvailability(start_time, end_time || start_time);
    if (!available) {
      return res.status(409).json({
        error: 'Conflict',
        message: 'Time slot is not available'
      });
    }

    // Get contact details
    const contact = await contactService.getById(contact_id);
    if (!contact) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Contact not found'
      });
    }

    // Create appointment
    const appointment = await appointmentService.create({
      contact_id,
      start_time,
      end_time: end_time || new Date(new Date(start_time).getTime() + 30 * 60000).toISOString(),
      type_id,
      location_type: location_type || 'phone',
      location_details,
      notes,
      booked_via
    });

    // Send confirmation
    if (appointment.booked_via !== 'voice_ai') {
      await communicationService.sendAppointmentReminder(contact, appointment);
    }

    res.status(201).json({
      success: true,
      appointment
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/appointments
 * List appointments with filtering
 */
router.get('/', async (req, res, next) => {
  try {
    const {
      contact_id,
      status,
      date_from,
      date_to,
      page,
      limit
    } = req.query;

    const result = await appointmentService.list({
      contact_id,
      status,
      date_from,
      date_to,
      page: parseInt(page),
      limit: parseInt(limit)
    });

    res.json(result);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/appointments/upcoming
 * Get upcoming appointments
 */
router.get('/upcoming', async (req, res, next) => {
  try {
    const hours = req.query.hours || 48;
    const appointments = await appointmentService.getUpcoming(parseInt(hours));
    
    res.json({
      appointments
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/appointments/types
 * Get appointment types
 */
router.get('/types', async (req, res, next) => {
  try {
    const types = await appointmentService.getTypes();
    res.json({ types });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/appointments/:id
 * Get appointment by ID
 */
router.get('/:id', async (req, res, next) => {
  try {
    const appointment = await appointmentService.getById(req.params.id);
    
    if (!appointment) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Appointment not found'
      });
    }

    res.json({ appointment });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/v1/appointments/:id
 * Update appointment
 */
router.put('/:id', async (req, res, next) => {
  try {
    const updates = req.body;
    const appointment = await appointmentService.update(req.params.id, updates);

    res.json({
      success: true,
      appointment
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/appointments/:id/cancel
 * Cancel an appointment
 */
router.post('/:id/cancel', async (req, res, next) => {
  try {
    const { reason } = req.body;
    const appointment = await appointmentService.cancel(req.params.id, reason);

    // Notify relevant parties
    const contact = await contactService.getById(appointment.contact_id);
    if (contact && contact.email) {
      await communicationService.sendEmail(
        contact.email,
        'Appointment Cancelled',
        `<p>Your appointment has been cancelled.</p><p>Reason: ${reason || 'Not specified'}</p><p>Please feel free to reschedule at your convenience.</p>`
      );
    }

    res.json({
      success: true,
      appointment
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/appointments/:id/reschedule
 * Reschedule an appointment
 */
router.post('/:id/reschedule', async (req, res, next) => {
  try {
    const { new_start_time, new_end_time } = req.body;

    if (!new_start_time) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'new_start_time is required'
      });
    }

    // Check availability for new time
    const available = await appointmentService.checkAvailability(
      new_start_time, 
      new_end_time || new_start_time,
      req.params.id
    );

    if (!available) {
      return res.status(409).json({
        error: 'Conflict',
        message: 'New time slot is not available'
      });
    }

    const appointment = await appointmentService.reschedule(
      req.params.id,
      new_start_time,
      new_end_time
    );

    // Send rescheduling confirmation
    const contact = await contactService.getById(appointment.contact_id);
    if (contact && contact.email) {
      await communicationService.sendAppointmentReminder(contact, appointment);
    }

    res.json({
      success: true,
      appointment
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/appointments/:id/complete
 * Mark appointment as completed
 */
router.post('/:id/complete', async (req, res, next) => {
  try {
    const appointment = await appointmentService.complete(req.params.id);

    res.json({
      success: true,
      appointment
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/appointments/:id/no-show
 * Mark appointment as no-show
 */
router.post('/:id/no-show', async (req, res, next) => {
  try {
    const appointment = await appointmentService.markNoShow(req.params.id);

    // Queue follow-up for no-show
    const contact = await contactService.getById(appointment.contact_id);
    if (contact) {
      // Send re-engagement message
      await communicationService.sendEmail(
        contact.email,
        'We missed you!',
        `<p>Hi ${contact.first_name},</p><p>We noticed you couldn't make it to your scheduled appointment. No worries!</p><p>Would you like to reschedule? Click here to pick a new time that works better for you.</p>`
      );
    }

    res.json({
      success: true,
      appointment
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/appointments/:id/remind
 * Send reminder for appointment
 */
router.post('/:id/remind', async (req, res, next) => {
  try {
    const appointment = await appointmentService.getById(req.params.id);
    const contact = await contactService.getById(appointment.contact_id);

    const result = await communicationService.sendAppointmentReminder(contact, appointment);

    // Update appointment to mark reminder as sent
    await appointmentService.update(req.params.id, {
      reminder_sent: true
    });

    res.json({
      success: true,
      result
    });
  } catch (error) {
    next(error);
  }
});

export default router;
