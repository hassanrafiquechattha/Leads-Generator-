import pool from './database.js';

class AppointmentService {
  /**
   * Create a new appointment
   */
  async create(appointmentData) {
    const {
      contact_id,
      deal_id,
      scheduled_with,
      type_id,
      start_time,
      end_time,
      timezone = 'UTC',
      location_type = 'phone',
      location_details,
      booked_via = 'manual',
      notes
    } = appointmentData;

    const query = `
      INSERT INTO appointments (
        contact_id, deal_id, scheduled_with, type_id,
        start_time, end_time, timezone, location_type,
        location_details, booked_via, notes, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'scheduled')
      RETURNING *
    `;

    const values = [
      contact_id, deal_id, scheduled_with, type_id,
      start_time, end_time, timezone, location_type,
      location_details, booked_via, notes
    ];

    const result = await pool.query(query, values);
    return result.rows[0];
  }

  /**
   * Get appointment by ID
   */
  async getById(id) {
    const query = `
      SELECT a.*, 
             c.first_name as contact_first_name, 
             c.last_name as contact_last_name,
             c.email as contact_email,
             c.phone as contact_phone,
             at.name as type_name,
             u.first_name as scheduled_with_first_name,
             u.last_name as scheduled_with_last_name
      FROM appointments a
      LEFT JOIN contacts c ON a.contact_id = c.id
      LEFT JOIN appointment_types at ON a.type_id = at.id
      LEFT JOIN users u ON a.scheduled_with = u.id
      WHERE a.id = $1
    `;
    const result = await pool.query(query, [id]);
    return result.rows[0];
  }

  /**
   * Update appointment
   */
  async update(id, updates) {
    const allowedFields = [
      'start_time', 'end_time', 'timezone', 'location_type',
      'location_details', 'status', 'notes', 'internal_notes',
      'reminder_sent', 'confirmation_sent', 'cancelled_at',
      'cancellation_reason'
    ];

    const fields = [];
    const values = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key) && value !== undefined) {
        fields.push(`${key} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (fields.length === 0) {
      throw new Error('No valid fields to update');
    }

    values.push(id);
    const query = `
      UPDATE appointments 
      SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $${paramIndex}
      RETURNING *
    `;

    const result = await pool.query(query, values);
    return result.rows[0];
  }

  /**
   * Cancel appointment
   */
  async cancel(id, reason) {
    return await this.update(id, {
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      cancellation_reason: reason
    });
  }

  /**
   * Reschedule appointment
   */
  async reschedule(id, newStartTime, newEndTime) {
    const client = await pool.connect();
    
    try {
      await client.query('BEGIN');
      
      // Mark old appointment as rescheduled
      await client.query(`
        UPDATE appointments 
        SET status = 'rescheduled', updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
      `, [id]);
      
      // Get original appointment data
      const originalResult = await client.query(
        'SELECT * FROM appointments WHERE id = $1',
        [id]
      );
      const original = originalResult.rows[0];
      
      // Create new appointment
      const newResult = await client.query(`
        INSERT INTO appointments (
          contact_id, deal_id, scheduled_with, type_id,
          start_time, end_time, timezone, location_type,
          location_details, booked_via, notes, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'scheduled')
        RETURNING *
      `, [
        original.contact_id, original.deal_id, original.scheduled_with, original.type_id,
        newStartTime, newEndTime, original.timezone, original.location_type,
        original.location_details, 'reschedule', original.notes + '\n[Rescheduled from previous appointment]',
        'scheduled'
      ]);
      
      await client.query('COMMIT');
      return newResult.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * List appointments with filtering
   */
  async list(options = {}) {
    const {
      contact_id,
      status,
      date_from,
      date_to,
      scheduled_with,
      page = 1,
      limit = 20
    } = options;

    let whereClauses = [];
    let values = [];
    let paramIndex = 1;

    if (contact_id) {
      whereClauses.push(`contact_id = $${paramIndex}`);
      values.push(contact_id);
      paramIndex++;
    }

    if (status) {
      whereClauses.push(`status = $${paramIndex}`);
      values.push(status);
      paramIndex++;
    }

    if (date_from) {
      whereClauses.push(`start_time >= $${paramIndex}`);
      values.push(date_from);
      paramIndex++;
    }

    if (date_to) {
      whereClauses.push(`start_time <= $${paramIndex}`);
      values.push(date_to);
      paramIndex++;
    }

    if (scheduled_with) {
      whereClauses.push(`scheduled_with = $${paramIndex}`);
      values.push(scheduled_with);
      paramIndex++;
    }

    const whereClause = whereClauses.length > 0 
      ? `WHERE ${whereClauses.join(' AND ')}` 
      : '';

    const offset = (page - 1) * limit;

    const query = `
      SELECT a.*, 
             c.first_name as contact_first_name, 
             c.last_name as contact_last_name,
             c.email as contact_email,
             c.phone as contact_phone
      FROM appointments a
      LEFT JOIN contacts c ON a.contact_id = c.id
      ${whereClause}
      ORDER BY a.start_time ASC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    values.push(limit, offset);

    const result = await pool.query(query, values);
    
    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total FROM appointments ${whereClause}
    `;
    const countResult = await pool.query(countQuery, values.slice(0, paramIndex));

    return {
      appointments: result.rows,
      pagination: {
        page,
        limit,
        total: parseInt(countResult.rows[0].total),
        totalPages: Math.ceil(countResult.rows[0].total / limit)
      }
    };
  }

  /**
   * Get upcoming appointments
   */
  async getUpcoming(hours = 24) {
    const query = `
      SELECT a.*, 
             c.first_name as contact_first_name, 
             c.last_name as contact_last_name,
             c.email as contact_email,
             c.phone as contact_phone
      FROM appointments a
      LEFT JOIN contacts c ON a.contact_id = c.id
      WHERE a.status IN ('scheduled', 'confirmed')
        AND a.start_time BETWEEN NOW() AND NOW() + INTERVAL '${hours} hours'
      ORDER BY a.start_time ASC
    `;
    const result = await pool.query(query);
    return result.rows;
  }

  /**
   * Check availability for scheduling
   */
  async checkAvailability(startTime, endTime, excludeAppointmentId = null) {
    let query = `
      SELECT COUNT(*) as count FROM appointments
      WHERE status NOT IN ('cancelled')
        AND (
          (start_time <= $1 AND end_time >= $1) OR
          (start_time <= $2 AND end_time >= $2) OR
          (start_time >= $1 AND end_time <= $2)
        )
    `;
    
    const values = [startTime, endTime];
    
    if (excludeAppointmentId) {
      query += ' AND id != $3';
      values.push(excludeAppointmentId);
    }

    const result = await pool.query(query, values);
    return parseInt(result.rows[0].count) === 0;
  }

  /**
   * Get appointment types
   */
  async getTypes() {
    const query = `
      SELECT * FROM appointment_types 
      WHERE is_active = true 
      ORDER BY order_index
    `;
    const result = await pool.query(query);
    return result.rows;
  }

  /**
   * Mark appointment as completed
   */
  async complete(id) {
    return await this.update(id, {
      status: 'completed'
    });
  }

  /**
   * Mark appointment as no-show
   */
  async markNoShow(id) {
    return await this.update(id, {
      status: 'no_show'
    });
  }
}

export default new AppointmentService();
