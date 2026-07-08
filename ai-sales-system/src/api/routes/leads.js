import express from 'express';
import contactService from '../services/contactService.js';
import aiService from '../services/aiService.js';
import crmService from '../services/crmService.js';
import communicationService from '../services/communicationService.js';

const router = express.Router();

/**
 * POST /api/v1/leads
 * Create a new lead from website form or other source
 */
router.post('/', async (req, res, next) => {
  try {
    const {
      source,
      first_name,
      last_name,
      email,
      phone,
      company,
      job_title,
      budget_min,
      budget_max,
      timeline,
      goals,
      needs,
      metadata
    } = req.body;

    // Validate required fields
    if (!email && !phone) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Either email or phone is required'
      });
    }

    // Check for existing contact
    let existingContact = null;
    if (email) {
      existingContact = await contactService.getByEmail(email);
    }

    if (existingContact) {
      // Update existing contact
      const updated = await contactService.update(existingContact.id, {
        first_name: first_name || existingContact.first_name,
        last_name: last_name || existingContact.last_name,
        phone: phone || existingContact.phone,
        company: company || existingContact.company,
        goals,
        needs,
        budget_min,
        budget_max,
        timeline
      });

      return res.status(200).json({
        success: true,
        contact: updated,
        message: 'Contact updated'
      });
    }

    // Create new contact
    const contact = await contactService.create({
      source: source || 'website_form',
      first_name,
      last_name,
      email,
      phone,
      company,
      job_title,
      budget_min,
      budget_max,
      timeline,
      goals,
      needs
    });

    // Store additional metadata
    if (metadata) {
      for (const [key, value] of Object.entries(metadata)) {
        await contactService.addMeta(contact.id, key, value);
      }
    }

    // Queue AI qualification
    // In production, this would be added to a job queue
    const qualificationResult = await aiService.qualifyLead(contact);
    await contactService.update(contact.id, {
      lead_score: qualificationResult.score,
      qualification_notes: qualificationResult.notes,
      ai_qualification_data: qualificationResult
    });

    // Sync to CRM
    const crmResult = await crmService.syncContact({
      ...contact,
      lead_score: qualificationResult.score
    });

    if (crmResult.success) {
      await contactService.update(contact.id, {
        crm_synced: true,
        crm_id: crmResult.crm_id
      });
    }

    // Send welcome/notification email
    if (qualificationResult.status === 'qualified') {
      const followUp = await aiService.generateFollowUp(contact, {
        type: 'email',
        previousInteraction: 'Initial inquiry via website'
      });

      await communicationService.sendEmail(
        contact.email,
        followUp.subject || 'Thanks for your interest!',
        followUp.body
      );
    }

    res.status(201).json({
      success: true,
      contact,
      qualification: qualificationResult,
      message: 'Lead created successfully'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/leads
 * List leads with filtering and pagination
 */
router.get('/', async (req, res, next) => {
  try {
    const {
      status,
      source,
      search,
      page,
      limit,
      sortBy,
      sortOrder
    } = req.query;

    const result = await contactService.list({
      status,
      source,
      search,
      page: parseInt(page),
      limit: parseInt(limit),
      sortBy,
      sortOrder
    });

    res.json(result);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/leads/:id
 * Get lead by ID
 */
router.get('/:id', async (req, res, next) => {
  try {
    const contact = await contactService.getById(req.params.id);
    
    if (!contact) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Contact not found'
      });
    }

    // Get meta data
    const meta = await contactService.getMeta(contact.id);

    res.json({
      contact,
      meta
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/v1/leads/:id
 * Update lead
 */
router.put('/:id', async (req, res, next) => {
  try {
    const updates = req.body;
    const contact = await contactService.update(req.params.id, updates);

    // Sync to CRM if relevant fields changed
    if (updates.email || updates.first_name || updates.last_name || 
        updates.phone || updates.company || updates.lead_score) {
      await crmService.syncContact(contact);
    }

    res.json({
      success: true,
      contact
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/leads/:id/qualify
 * Manually trigger AI qualification
 */
router.post('/:id/qualify', async (req, res, next) => {
  try {
    const contact = await contactService.getById(req.params.id);
    
    if (!contact) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Contact not found'
      });
    }

    const qualificationResult = await aiService.qualifyLead(contact);
    
    await contactService.update(req.params.id, {
      lead_score: qualificationResult.score,
      qualification_notes: qualificationResult.notes,
      ai_qualification_data: qualificationResult,
      status: qualificationResult.status === 'qualified' ? 'qualified' : 
              qualificationResult.status === 'not_qualified' ? 'lost' : 'contacted'
    });

    res.json({
      success: true,
      qualification: qualificationResult
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/leads/bulk-import
 * Bulk import leads
 */
router.post('/bulk-import', async (req, res, next) => {
  try {
    const { leads } = req.body;
    
    if (!Array.isArray(leads)) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'leads must be an array'
      });
    }

    const results = [];
    
    for (const leadData of leads) {
      try {
        const contact = await contactService.create(leadData);
        results.push({
          success: true,
          contact_id: contact.id,
          email: contact.email
        });
      } catch (error) {
        results.push({
          success: false,
          email: leadData.email,
          error: error.message
        });
      }
    }

    res.json({
      success: true,
      total: leads.length,
      results
    });
  } catch (error) {
    next(error);
  }
});

export default router;
