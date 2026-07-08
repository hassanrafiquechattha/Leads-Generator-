import pkg from 'twilio';
const { Twilio } = pkg;
import axios from 'axios';

class CommunicationService {
  constructor() {
    this.twilioClient = null;
    if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
      this.twilioClient = new Twilio(
        process.env.TWILIO_ACCOUNT_SID,
        process.env.TWILIO_AUTH_TOKEN
      );
    }
  }

  /**
   * Send SMS message
   */
  async sendSMS(to, body, mediaUrl = null) {
    if (!this.twilioClient) {
      console.warn('Twilio not configured, SMS not sent');
      return { success: false, error: 'Twilio not configured' };
    }

    try {
      const message = await this.twilioClient.messages.create({
        body,
        from: process.env.TWILIO_PHONE_NUMBER,
        to,
        ...(mediaUrl ? { mediaUrl: [mediaUrl] } : {})
      });

      return {
        success: true,
        sid: message.sid,
        status: message.status
      };
    } catch (error) {
      console.error('Error sending SMS:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Make outbound call
   */
  async makeCall(to, twimlUrl, callbackUrl = null) {
    if (!this.twilioClient) {
      console.warn('Twilio not configured, call not placed');
      return { success: false, error: 'Twilio not configured' };
    }

    try {
      const call = await this.twilioClient.calls.create({
        to,
        from: process.env.TWILIO_PHONE_NUMBER,
        url: twimlUrl,
        ...(callbackUrl ? { statusCallback: callbackUrl } : {})
      });

      return {
        success: true,
        sid: call.sid,
        status: call.status
      };
    } catch (error) {
      console.error('Error making call:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Send email via SendGrid
   */
  async sendEmail(to, subject, html, text = null, from = null) {
    const sgMail = (await import('@sendgrid/mail')).default;
    sgMail.setApiKey(process.env.SENDGRID_API_KEY);

    const msg = {
      to,
      from: from || process.env.SENDGRID_FROM_EMAIL,
      subject,
      html,
      ...(text ? { text } : {})
    };

    try {
      await sgMail.send(msg);
      return { success: true };
    } catch (error) {
      console.error('Error sending email:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Send bulk emails
   */
  async sendBulkEmails(recipients, subject, html, text = null) {
    const results = [];
    
    for (const recipient of recipients) {
      const result = await this.sendEmail(recipient, subject, html, text);
      results.push({ recipient, ...result });
      
      // Rate limiting - SendGrid allows 100 emails/second on free tier
      if (recipients.length > 10) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    return results;
  }

  /**
   * Send appointment reminder
   */
  async sendAppointmentReminder(contact, appointment) {
    const smsBody = `Hi ${contact.first_name}, this is a reminder about your appointment scheduled for ${new Date(appointment.start_time).toLocaleString()}. Reply CONFIRM to confirm or RESCHEDULE to change. Thanks!`;
    
    const emailSubject = 'Appointment Reminder';
    const emailHtml = `
      <h2>Appointment Reminder</h2>
      <p>Hi ${contact.first_name},</p>
      <p>This is a reminder about your upcoming appointment:</p>
      <ul>
        <li><strong>Date:</strong> ${new Date(appointment.start_time).toLocaleDateString()}</li>
        <li><strong>Time:</strong> ${new Date(appointment.start_time).toLocaleTimeString()}</li>
        <li><strong>Type:</strong> ${appointment.location_type}</li>
        <li><strong>Details:</strong> ${appointment.location_details || 'To be provided'}</li>
      </ul>
      <p>Please reply to confirm or contact us if you need to reschedule.</p>
      <p>Looking forward to speaking with you!</p>
    `;

    const [smsResult, emailResult] = await Promise.all([
      contact.phone ? this.sendSMS(contact.phone, smsBody) : Promise.resolve({ success: false }),
      contact.email ? this.sendEmail(contact.email, emailSubject, emailHtml) : Promise.resolve({ success: false })
    ]);

    return { sms: smsResult, email: emailResult };
  }

  /**
   * Send follow-up sequence message
   */
  async sendSequenceMessage(contact, messageConfig) {
    const results = {};

    if (messageConfig.type === 'email' && contact.email) {
      results.email = await this.sendEmail(
        contact.email,
        messageConfig.subject,
        messageConfig.body
      );
    }

    if (messageConfig.type === 'sms' && contact.phone) {
      results.sms = await this.sendSMS(contact.phone, messageConfig.body);
    }

    return results;
  }

  /**
   * Handle missed call with SMS follow-up
   */
  async handleMissedCall(phoneNumber, contactId) {
    const smsBody = "Hi! We noticed we missed your call. How can we help? Reply here or book a time directly at [booking link]. Thanks!";
    return await this.sendSMS(phoneNumber, smsBody);
  }

  /**
   * Send Google review request
   */
  async sendReviewRequest(contact, businessName, reviewLink) {
    const emailSubject = `We'd love your feedback, ${contact.first_name}!`;
    const emailHtml = `
      <h2>How did we do?</h2>
      <p>Hi ${contact.first_name},</p>
      <p>Thank you for working with us! We hope you're happy with our services.</p>
      <p>If you have a moment, we'd greatly appreciate it if you could leave us a review on Google:</p>
      <p><a href="${reviewLink}" style="background-color: #4285f4; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Leave a Review</a></p>
      <p>Your feedback helps us improve and serve you better!</p>
      <p>Best regards,<br>The ${businessName} Team</p>
    `;

    if (contact.email) {
      return await this.sendEmail(contact.email, emailSubject, emailHtml);
    }

    return { success: false, error: 'No email address' };
  }

  /**
   * Initialize voice AI call (using Vapi or similar)
   */
  async initializeVoiceCall(contactId, phoneNumber, callConfig) {
    // This would integrate with Vapi, Retell AI, or Twilio Voice AI
    // For now, returning a placeholder structure
    
    const vapiApiKey = process.env.VAPI_API_KEY;
    
    if (!vapiApiKey) {
      console.warn('Vapi not configured');
      return { success: false, error: 'Voice AI not configured' };
    }

    try {
      const response = await axios.post(
        'https://api.vapi.ai/call',
        {
          phoneNumber: phoneNumber,
          assistant: {
            firstMessage: callConfig.firstMessage,
            model: {
              provider: 'openai',
              model: 'gpt-4-turbo'
            },
            voice: {
              provider: 'elevenlabs',
              voiceId: 'Rachel' // Professional female voice
            }
          }
        },
        {
          headers: {
            'Authorization': `Bearer ${vapiApiKey}`,
            'Content-Type': 'application/json'
          }
        }
      );

      return {
        success: true,
        callId: response.data.id,
        status: response.data.status
      };
    } catch (error) {
      console.error('Error initializing voice call:', error);
      return { success: false, error: error.message };
    }
  }
}

export default new CommunicationService();
