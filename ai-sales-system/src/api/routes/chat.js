import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import aiService from '../services/aiService.js';
import contactService from '../services/contactService.js';
import appointmentService from '../services/appointmentService.js';
import pool from '../services/database.js';

const router = express.Router();

// In-memory session store (use Redis in production)
const sessions = new Map();

/**
 * POST /api/v1/chat/session
 * Create a new chat session
 */
router.post('/session', async (req, res, next) => {
  try {
    const { contact_id, metadata } = req.body;

    const sessionToken = uuidv4();
    const session = {
      id: uuidv4(),
      session_token: sessionToken,
      contact_id,
      status: 'active',
      started_at: new Date().toISOString(),
      transcript: [],
      metadata: metadata || {}
    };

    // Save to database
    await pool.query(`
      INSERT INTO chat_sessions (id, session_token, contact_id, status, transcript, metadata)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [session.id, sessionToken, contact_id, session.status, 
        JSON.stringify(session.transcript), JSON.stringify(session.metadata)]);

    sessions.set(sessionToken, session);

    res.status(201).json({
      success: true,
      session: {
        id: session.id,
        session_token: sessionToken
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/chat/message
 * Send a message in a chat session
 */
router.post('/message', async (req, res, next) => {
  try {
    const { session_token, message, contact_info } = req.body;

    if (!session_token || !message) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'session_token and message are required'
      });
    }

    // Get or create session
    let session = sessions.get(session_token);
    
    if (!session) {
      // Try to load from database
      const result = await pool.query(
        'SELECT * FROM chat_sessions WHERE session_token = $1',
        [session_token]
      );
      
      if (result.rows.length > 0) {
        session = {
          ...result.rows[0],
          transcript: result.rows[0].transcript || [],
          metadata: result.rows[0].metadata || {}
        };
        sessions.set(session_token, session);
      } else {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Session not found'
        });
      }
    }

    // Add user message to transcript
    session.transcript.push({
      sender: 'user',
      content: message,
      timestamp: new Date().toISOString()
    });

    // If contact info provided and no contact_id, create/update contact
    let contactId = session.contact_id;
    if (contact_info && !contactId) {
      let contact = await contactService.getByEmail(contact_info.email);
      
      if (contact) {
        contactId = contact.id;
        session.contact_id = contactId;
      } else {
        contact = await contactService.create({
          source: 'chat',
          first_name: contact_info.first_name,
          last_name: contact_info.last_name,
          email: contact_info.email,
          phone: contact_info.phone,
          company: contact_info.company
        });
        contactId = contact.id;
        session.contact_id = contactId;
        
        // Update session with contact_id
        await pool.query(
          'UPDATE chat_sessions SET contact_id = $1 WHERE session_token = $2',
          [contactId, session_token]
        );
      }
    }

    // Generate AI response
    const context = {
      contact_id: contactId,
      page: session.metadata?.page,
      userRequestedHuman: message.toLowerCase().includes('speak to human') ||
                          message.toLowerCase().includes('talk to person')
    };

    const aiResponse = await aiService.generateChatResponse(
      message,
      session.transcript.slice(-10), // Last 10 messages for context
      context
    );

    // Add bot response to transcript
    session.transcript.push({
      sender: 'bot',
      content: aiResponse.content,
      timestamp: new Date().toISOString()
    });

    // Check if should transfer to human
    if (aiResponse.shouldTransfer) {
      session.status = 'transferred';
      await pool.query(
        'UPDATE chat_sessions SET status = $1, ended_at = CURRENT_TIMESTAMP WHERE session_token = $2',
        ['transferred', session_token]
      );

      // Notify team (implement Slack/email notification)
      console.log('Chat transfer requested for session:', session_token);
    }

    // Save transcript to database (periodically or on end)
    await pool.query(
      'UPDATE chat_sessions SET transcript = $1 WHERE session_token = $2',
      [JSON.stringify(session.transcript), session_token]
    );

    res.json({
      success: true,
      response: aiResponse.content,
      shouldTransfer: aiResponse.shouldTransfer,
      transcript_length: session.transcript.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/chat/session/:token
 * Get chat session details
 */
router.get('/session/:token', async (req, res, next) => {
  try {
    let session = sessions.get(req.params.token);
    
    if (!session) {
      const result = await pool.query(
        'SELECT * FROM chat_sessions WHERE session_token = $1',
        [req.params.token]
      );
      
      if (result.rows.length === 0) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Session not found'
        });
      }
      
      session = {
        ...result.rows[0],
        transcript: result.rows[0].transcript || [],
        metadata: result.rows[0].metadata || {}
      };
    }

    res.json({
      session: {
        id: session.id,
        status: session.status,
        started_at: session.started_at,
        ended_at: session.ended_at,
        transcript: session.transcript,
        metadata: session.metadata
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/chat/session/:token/end
 * End a chat session
 */
router.post('/session/:token/end', async (req, res, next) => {
  try {
    const { summary } = req.body;

    await pool.query(
      `UPDATE chat_sessions 
       SET status = 'closed', ended_at = CURRENT_TIMESTAMP, metadata = metadata || $1
       WHERE session_token = $2`,
      [JSON.stringify({ summary }), req.params.token]
    );

    sessions.delete(req.params.token);

    res.json({
      success: true,
      message: 'Session ended'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/chat/schedule
 * Schedule appointment from chat
 */
router.post('/schedule', async (req, res, next) => {
  try {
    const { session_token, start_time, type_id, notes } = req.body;

    if (!session_token || !start_time) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'session_token and start_time are required'
      });
    }

    const session = sessions.get(session_token);
    if (!session || !session.contact_id) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'No contact associated with session'
      });
    }

    // Check availability
    const available = await appointmentService.checkAvailability(start_time);
    if (!available) {
      return res.status(409).json({
        error: 'Conflict',
        message: 'Time slot is not available'
      });
    }

    // Create appointment
    const appointment = await appointmentService.create({
      contact_id: session.contact_id,
      start_time,
      type_id,
      notes: notes || 'Scheduled via chat',
      booked_via: 'chatbot'
    });

    res.json({
      success: true,
      appointment
    });
  } catch (error) {
    next(error);
  }
});

export default router;
