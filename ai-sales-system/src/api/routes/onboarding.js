import express from 'express';
import pool from '../services/database.js';

const router = express.Router();

/**
 * POST /api/v1/onboarding/start
 * Start client onboarding process
 */
router.post('/start', async (req, res, next) => {
  try {
    const { contact_id, deal_id, template_id } = req.body;

    if (!contact_id) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'contact_id is required'
      });
    }

    // Get or use default template
    const actualTemplateId = template_id || (await getDefaultTemplateId());

    // Create onboarding record
    const onboardingResult = await pool.query(`
      INSERT INTO client_onboardings (contact_id, deal_id, template_id, status, started_at)
      VALUES ($1, $2, $3, 'in_progress', CURRENT_TIMESTAMP)
      RETURNING *
    `, [contact_id, deal_id, actualTemplateId]);

    const onboarding = onboardingResult.rows[0];

    // Get template steps and create onboarding steps
    const templateSteps = await getTemplateSteps(actualTemplateId);
    
    for (const step of templateSteps) {
      await pool.query(`
        INSERT INTO onboarding_steps (onboarding_id, step_name, step_type, description, order_index)
        VALUES ($1, $2, $3, $4, $5)
      `, [onboarding.id, step.name, step.type, step.description || '', step.order]);
    }

    // Update contact status
    await pool.query(`
      UPDATE contacts SET status = 'onboarding' WHERE id = $1
    `, [contact_id]);

    // Send welcome email
    const contact = await pool.query('SELECT * FROM contacts WHERE id = $1', [contact_id]);
    if (contact.rows.length > 0 && contact.rows[0].email) {
      // TODO: Send welcome email using communicationService
      console.log('Would send welcome email to:', contact.rows[0].email);
    }

    res.status(201).json({
      success: true,
      onboarding
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/onboarding/:id
 * Get onboarding details
 */
router.get('/:id', async (req, res, next) => {
  try {
    const onboardingResult = await pool.query(`
      SELECT o.*, c.first_name, c.last_name, c.email, c.company
      FROM client_onboardings o
      JOIN contacts c ON o.contact_id = c.id
      WHERE o.id = $1
    `, [req.params.id]);

    if (onboardingResult.rows.length === 0) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'Onboarding not found'
      });
    }

    const onboarding = onboardingResult.rows[0];

    // Get steps
    const stepsResult = await pool.query(`
      SELECT * FROM onboarding_steps 
      WHERE onboarding_id = $1 
      ORDER BY order_index
    `, [req.params.id]);

    // Get forms
    const formsResult = await pool.query(`
      SELECT * FROM onboarding_forms 
      WHERE onboarding_id = $1 
      ORDER BY submitted_at
    `, [req.params.id]);

    res.json({
      success: true,
      onboarding: {
        ...onboarding,
        steps: stepsResult.rows,
        forms: formsResult.rows
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/v1/onboarding/:id/step/:stepId
 * Update onboarding step
 */
router.put('/:id/step/:stepId', async (req, res, next) => {
  try {
    const { status, form_data, due_date } = req.body;
    const allowedFields = ['status', 'form_data', 'due_date', 'assigned_to'];
    
    const updates = [];
    const values = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(req.body)) {
      if (allowedFields.includes(key) && value !== undefined) {
        updates.push(`${key} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'No valid fields to update'
      });
    }

    if (status === 'completed') {
      updates.push('completed_at = CURRENT_TIMESTAMP');
    }

    values.push(req.params.stepId);

    await pool.query(`
      UPDATE onboarding_steps 
      SET ${updates.join(', ')}
      WHERE id = $${paramIndex}
    `, values);

    // Check if all steps are complete
    const allComplete = await pool.query(`
      SELECT COUNT(*) as incomplete FROM onboarding_steps 
      WHERE onboarding_id = $1 AND status != 'completed'
    `, [req.params.id]);

    if (parseInt(allComplete.rows[0].incomplete) === 0) {
      await pool.query(`
        UPDATE client_onboardings 
        SET status = 'completed', completed_at = CURRENT_TIMESTAMP 
        WHERE id = $1
      `, [req.params.id]);

      // Update contact to active_client
      const onboarding = await pool.query('SELECT contact_id FROM client_onboardings WHERE id = $1', [req.params.id]);
      await pool.query(`
        UPDATE contacts SET status = 'active_client' WHERE id = $1
      `, [onboarding.rows[0].contact_id]);
    }

    res.json({
      success: true,
      message: 'Step updated'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/onboarding/:id/form
 * Submit onboarding form
 */
router.post('/:id/form', async (req, res, next) => {
  try {
    const { form_name, form_data } = req.body;

    if (!form_name || !form_data) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'form_name and form_data are required'
      });
    }

    await pool.query(`
      INSERT INTO onboarding_forms (onboarding_id, form_name, form_data)
      VALUES ($1, $2, $3)
    `, [req.params.id, form_name, JSON.stringify(form_data)]);

    // Mark related step as completed if applicable
    await pool.query(`
      UPDATE onboarding_steps 
      SET status = 'completed', completed_at = CURRENT_TIMESTAMP, form_data = $1
      WHERE onboarding_id = $2 AND step_type = 'form' AND status = 'pending'
      LIMIT 1
    `, [JSON.stringify(form_data), req.params.id]);

    res.json({
      success: true,
      message: 'Form submitted'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/onboarding/:id/kickoff
 * Schedule kickoff meeting
 */
router.post('/:id/kickoff', async (req, res, next) => {
  try {
    const { appointment_id } = req.body;

    if (!appointment_id) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'appointment_id is required'
      });
    }

    await pool.query(`
      UPDATE client_onboardings 
      SET kickoff_scheduled = true, kickoff_meeting_id = $1
      WHERE id = $2
    `, [appointment_id, req.params.id]);

    res.json({
      success: true,
      message: 'Kickoff meeting scheduled'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/onboarding/templates
 * Get onboarding templates
 */
router.get('/templates', async (req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT * FROM onboarding_templates 
      WHERE is_active = true
    `);

    res.json({
      success: true,
      templates: result.rows
    });
  } catch (error) {
    next(error);
  }
});

// Helper functions
async function getDefaultTemplateId() {
  const result = await pool.query(`
    SELECT id FROM onboarding_templates 
    WHERE is_active = true 
    LIMIT 1
  `);
  return result.rows[0]?.id;
}

async function getTemplateSteps(templateId) {
  const result = await pool.query(`
    SELECT * FROM onboarding_templates 
    WHERE id = $1
  `, [templateId]);
  
  if (result.rows.length === 0) return [];
  
  const template = result.rows[0];
  return template.template_data?.steps || [];
}

export default router;
