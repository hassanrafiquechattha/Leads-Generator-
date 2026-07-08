import Bull from 'bull';
import contactService from '../services/contactService.js';
import aiService from './aiService.js';
import crmService from './crmService.js';
import communicationService from './communicationService.js';
import appointmentService from './appointmentService.js';
import pool from './database.js';

// Job queues
const qualificationQueue = new Bull('lead-qualification', process.env.REDIS_URL);
const followupQueue = new Bull('followup-messages', process.env.REDIS_URL);
const reminderQueue = new Bull('appointment-reminders', process.env.REDIS_URL);
const syncQueue = new Bull('crm-sync', process.env.REDIS_URL);

/**
 * Initialize job processors
 */
export function initializeWorkers() {
  // Lead Qualification Processor
  qualificationQueue.process(async (job) => {
    const { contactId } = job.data;
    
    try {
      const contact = await contactService.getById(contactId);
      if (!contact) throw new Error('Contact not found');

      // Run AI qualification
      const result = await aiService.qualifyLead(contact);
      
      // Update contact with qualification data
      await contactService.update(contactId, {
        lead_score: result.score,
        qualification_notes: result.notes,
        ai_qualification_data: result,
        status: result.status === 'qualified' ? 'qualified' : 
                result.status === 'not_qualified' ? 'lost' : 'contacted'
      });

      // If qualified, trigger follow-up sequence
      if (result.status === 'qualified') {
        await followupQueue.add('nurture-sequence', {
          contactId,
          sequenceType: 'new_lead_nurture'
        }, { delay: 5 * 60 * 1000 }); // Start after 5 minutes
      }

      return { success: true, score: result.score };
    } catch (error) {
      console.error('Qualification job failed:', error);
      throw error;
    }
  });

  // Follow-up Message Processor
  followupQueue.process(async (job) => {
    const { contactId, sequenceType, stepIndex = 0 } = job.data;
    
    try {
      const contact = await contactService.getById(contactId);
      if (!contact) throw new Error('Contact not found');

      // Get follow-up content based on sequence type and step
      const messageConfig = getFollowUpMessage(sequenceType, stepIndex, contact);
      
      if (messageConfig) {
        await communicationService.sendSequenceMessage(contact, messageConfig);
        
        // Schedule next step if exists
        const nextStep = stepIndex + 1;
        if (nextStep < getTotalSteps(sequenceType)) {
          await followupQueue.add('nurture-sequence', {
            contactId,
            sequenceType,
            stepIndex: nextStep
          }, {
            delay: getStepDelay(stepIndex)
          });
        }
      }

      return { success: true, step: stepIndex };
    } catch (error) {
      console.error('Follow-up job failed:', error);
      throw error;
    }
  });

  // Appointment Reminder Processor
  reminderQueue.process(async (job) => {
    const { appointmentId } = job.data;
    
    try {
      const appointment = await appointmentService.getById(appointmentId);
      if (!appointment) throw new Error('Appointment not found');

      // Get contact details
      const contactResult = await pool.query(
        'SELECT * FROM contacts WHERE id = $1',
        [appointment.contact_id]
      );
      const contact = contactResult.rows[0];

      if (contact) {
        await communicationService.sendAppointmentReminder(contact, appointment);
        
        // Mark reminder as sent
        await appointmentService.update(appointmentId, {
          reminder_sent: true
        });
      }

      return { success: true };
    } catch (error) {
      console.error('Reminder job failed:', error);
      throw error;
    }
  });

  // CRM Sync Processor
  syncQueue.process(async (job) => {
    const { contactId } = job.data;
    
    try {
      const contact = await contactService.getById(contactId);
      if (!contact) throw new Error('Contact not found');

      const result = await crmService.syncContact(contact);
      
      if (result.success) {
        await contactService.update(contactId, {
          crm_synced: true,
          crm_id: result.crm_id
        });
      }

      return result;
    } catch (error) {
      console.error('CRM sync job failed:', error);
      throw error;
    }
  });

  console.log('Job workers initialized');
}

/**
 * Queue a lead for AI qualification
 */
export async function queueLeadQualification(contactId) {
  const job = await qualificationQueue.add({ contactId });
  return job.id;
}

/**
 * Queue a follow-up sequence
 */
export async function queueFollowUp(contactId, sequenceType, delay = 0) {
  const job = await followupQueue.add('nurture-sequence', {
    contactId,
    sequenceType,
    stepIndex: 0
  }, { delay });
  return job.id;
}

/**
 * Queue an appointment reminder
 */
export async function queueAppointmentReminder(appointmentId, delay) {
  const job = await reminderQueue.add({ appointmentId }, { delay });
  return job.id;
}

/**
 * Queue a CRM sync
 */
export async function queueCRMSync(contactId) {
  const job = await syncQueue.add({ contactId });
  return job.id;
}

/**
 * Get follow-up message configuration
 */
function getFollowUpMessage(sequenceType, stepIndex, contact) {
  const messages = {
    'new_lead_nurture': [
      {
        type: 'email',
        subject: `Thanks for your interest, ${contact.first_name}!`,
        body: generateNurtureEmail1(contact)
      },
      {
        type: 'email',
        subject: 'How we can help your business grow',
        body: generateNurtureEmail2(contact)
      },
      {
        type: 'sms',
        body: `Hi ${contact.first_name}, just checking in. Would you be available for a quick call this week?`
      }
    ],
    'proposal_followup': [
      {
        type: 'email',
        subject: 'Following up on your proposal',
        body: generateProposalFollowUp1(contact)
      },
      {
        type: 'email',
        subject: 'Any questions about the proposal?',
        body: generateProposalFollowUp2(contact)
      }
    ]
  };

  return messages[sequenceType]?.[stepIndex];
}

/**
 * Get total steps for a sequence
 */
function getTotalSteps(sequenceType) {
  const lengths = {
    'new_lead_nurture': 3,
    'proposal_followup': 2,
    'reengagement': 2
  };
  return lengths[sequenceType] || 0;
}

/**
 * Get delay between steps (in milliseconds)
 */
function getStepDelay(stepIndex) {
  const delays = [
    1 * 24 * 60 * 60 * 1000,  // 1 day
    3 * 24 * 60 * 60 * 1000,  // 3 days
    7 * 24 * 60 * 60 * 1000   // 7 days
  ];
  return delays[stepIndex] || delays[delays.length - 1];
}

// Email template generators (would use AI in production)
function generateNurtureEmail1(contact) {
  return `
    <p>Hi ${contact.first_name},</p>
    <p>Thank you for your interest in our services!</p>
    <p>We'd love to learn more about your goals and how we can help.</p>
    <p>Would you be available for a quick 15-minute call this week?</p>
    <p>Best regards,<br>The Team</p>
  `;
}

function generateNurtureEmail2(contact) {
  return `
    <p>Hi ${contact.first_name},</p>
    <p>I wanted to share some insights on how we've helped similar businesses...</p>
    <p>Let me know if you'd like to discuss further!</p>
    <p>Best,<br>The Team</p>
  `;
}

function generateProposalFollowUp1(contact) {
  return `
    <p>Hi ${contact.first_name},</p>
    <p>Just following up on the proposal we sent over.</p>
    <p>Do you have any questions I can answer?</p>
    <p>Best,<br>The Team</p>
  `;
}

function generateProposalFollowUp2(contact) {
  return `
    <p>Hi ${contact.first_name},</p>
    <p>Wanted to check in one more time regarding the proposal.</p>
    <p>We're here if you need anything!</p>
    <p>Best,<br>The Team</p>
  `;
}

/**
 * Schedule recurring jobs (daily metrics, etc.)
 */
import cron from 'node-cron';

export function scheduleRecurringJobs() {
  // Send appointment reminders 24 hours before
  cron.schedule('0 * * * *', async () => {
    const upcomingAppointments = await appointmentService.getUpcoming(24);
    
    for (const appt of upcomingAppointments) {
      if (!appt.reminder_sent) {
        await queueAppointmentReminder(appt.id, 0);
      }
    }
  });

  // Daily metrics aggregation (runs at midnight)
  cron.schedule('0 0 * * *', async () => {
    await aggregateDailyMetrics();
  });

  // Process unqualified leads every hour
  cron.schedule('0 * * * *', async () => {
    const unqualifiedLeads = await contactService.getUnqualifiedLeads();
    
    for (const lead of unqualifiedLeads) {
      await queueLeadQualification(lead.id);
    }
  });

  console.log('Recurring jobs scheduled');
}

/**
 * Aggregate daily metrics
 */
async function aggregateDailyMetrics() {
  try {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const dateStr = yesterday.toISOString().split('T')[0];

    // This would calculate and store daily metrics
    // Simplified version:
    await pool.query(`
      INSERT INTO daily_metrics (metric_date, new_leads, appointments_booked)
      SELECT 
        $1 as metric_date,
        COUNT(CASE WHEN DATE(created_at) = $1 THEN 1 END) as new_leads,
        COUNT(CASE WHEN DATE(start_time) = $1 THEN 1 END) as appointments_booked
      FROM contacts
      ON CONFLICT (metric_date) DO UPDATE SET
        new_leads = EXCLUDED.new_leads,
        appointments_booked = EXCLUDED.appointments_booked,
        updated_at = CURRENT_TIMESTAMP
    `, [dateStr]);

    console.log('Daily metrics aggregated for:', dateStr);
  } catch (error) {
    console.error('Error aggregating daily metrics:', error);
  }
}
