import express from 'express';
import crmService from '../services/crmService.js';

const router = express.Router();

/**
 * POST /api/v1/crm/sync/contact/:id
 * Manually sync a contact to CRM
 */
router.post('/sync/contact/:id', async (req, res, next) => {
  try {
    // Import here to avoid circular dependency
    const contactService = (await import('../services/contactService.js')).default;
    
    const contact = await contactService.getById(req.params.id);
    
    if (!contact) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Contact not found'
      });
    }

    const result = await crmService.syncContact(contact);

    if (result.success) {
      await contactService.update(req.params.id, {
        crm_synced: true,
        crm_id: result.crm_id
      });
    }

    res.json({
      success: result.success,
      ...result
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/crm/sync/contacts
 * Bulk sync contacts to CRM
 */
router.post('/sync/contacts', async (req, res, next) => {
  try {
    const { status_filter } = req.body;
    
    const contactService = (await import('../services/contactService.js')).default;
    
    // Get contacts that need syncing
    const options = status_filter ? { status: status_filter } : {};
    const allContacts = [];
    let page = 1;
    
    while (true) {
      const result = await contactService.list({ ...options, page, limit: 100 });
      allContacts.push(...result.contacts);
      
      if (page >= result.pagination.totalPages) break;
      page++;
    }

    // Filter unsynced contacts
    const unsyncedContacts = allContacts.filter(c => !c.crm_synced);

    // Sync in batches
    const results = await crmService.bulkSyncContacts(unsyncedContacts);

    res.json({
      success: true,
      total: unsyncedContacts.length,
      results
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/crm/contact/:crmId
 * Get contact from CRM by CRM ID
 */
router.get('/contact/:crmId', async (req, res, next) => {
  try {
    const result = await crmService.getContact(req.params.crmId);
    
    if (result.success) {
      res.json(result);
    } else {
      res.status(404).json(result);
    }
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/v1/crm/contact/:crmId/status
 * Update contact status in CRM
 */
router.put('/contact/:crmId/status', async (req, res, next) => {
  try {
    const { status } = req.body;
    
    if (!status) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'status is required'
      });
    }

    const result = await crmService.updateContactStatus(req.params.crmId, status);

    res.json(result);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/crm/activity
 * Log activity in CRM
 */
router.post('/activity', async (req, res, next) => {
  try {
    const { contact_crm_id, type, content, subject } = req.body;
    
    if (!contact_crm_id || !content) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'contact_crm_id and content are required'
      });
    }

    const result = await crmService.logActivity(contact_crm_id, {
      type,
      content,
      subject
    });

    res.json(result);
  } catch (error) {
    next(error);
  }
});

export default router;
