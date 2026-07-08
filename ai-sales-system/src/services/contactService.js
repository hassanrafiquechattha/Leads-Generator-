import pool from './database.js';

class ContactService {
  /**
   * Create a new contact/lead
   */
  async create(contactData) {
    const {
      source,
      source_id,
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
    } = contactData;

    const query = `
      INSERT INTO contacts (
        source, source_id, first_name, last_name, email, phone,
        company, job_title, budget_min, budget_max, timeline,
        goals, needs, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'new')
      RETURNING *
    `;

    const values = [
      source, source_id, first_name, last_name, email, phone,
      company, job_title, budget_min, budget_max, timeline,
      goals, needs
    ];

    const result = await pool.query(query, values);
    return result.rows[0];
  }

  /**
   * Get contact by ID
   */
  async getById(id) {
    const query = 'SELECT * FROM contacts WHERE id = $1';
    const result = await pool.query(query, [id]);
    return result.rows[0];
  }

  /**
   * Get contact by email
   */
  async getByEmail(email) {
    const query = 'SELECT * FROM contacts WHERE email = $1';
    const result = await pool.query(query, [email]);
    return result.rows[0];
  }

  /**
   * Update contact
   */
  async update(id, updates) {
    const allowedFields = [
      'first_name', 'last_name', 'email', 'phone', 'company',
      'job_title', 'budget_min', 'budget_max', 'timeline',
      'goals', 'needs', 'status', 'lead_score',
      'qualification_notes', 'ai_qualification_data',
      'crm_synced', 'crm_id', 'last_contacted_at'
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
      UPDATE contacts 
      SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $${paramIndex}
      RETURNING *
    `;

    const result = await pool.query(query, values);
    return result.rows[0];
  }

  /**
   * List contacts with filtering and pagination
   */
  async list(options = {}) {
    const {
      status,
      source,
      search,
      page = 1,
      limit = 20,
      sortBy = 'created_at',
      sortOrder = 'DESC'
    } = options;

    let whereClauses = [];
    let values = [];
    let paramIndex = 1;

    if (status) {
      whereClauses.push(`status = $${paramIndex}`);
      values.push(status);
      paramIndex++;
    }

    if (source) {
      whereClauses.push(`source = $${paramIndex}`);
      values.push(source);
      paramIndex++;
    }

    if (search) {
      whereClauses.push(`(
        first_name ILIKE $${paramIndex} OR 
        last_name ILIKE $${paramIndex} OR 
        email ILIKE $${paramIndex} OR 
        company ILIKE $${paramIndex}
      )`);
      values.push(`%${search}%`);
      paramIndex++;
    }

    const whereClause = whereClauses.length > 0 
      ? `WHERE ${whereClauses.join(' AND ')}` 
      : '';

    const offset = (page - 1) * limit;

    const query = `
      SELECT * FROM contacts 
      ${whereClause}
      ORDER BY ${sortBy} ${sortOrder}
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    values.push(limit, offset);

    const result = await pool.query(query, values);
    
    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total FROM contacts ${whereClause}
    `;
    const countResult = await pool.query(countQuery, values.slice(0, paramIndex));

    return {
      contacts: result.rows,
      pagination: {
        page,
        limit,
        total: parseInt(countResult.rows[0].total),
        totalPages: Math.ceil(countResult.rows[0].total / limit)
      }
    };
  }

  /**
   * Delete contact
   */
  async delete(id) {
    const query = 'DELETE FROM contacts WHERE id = $1 RETURNING id';
    const result = await pool.query(query, [id]);
    return result.rowCount > 0;
  }

  /**
   * Add meta data to contact
   */
  async addMeta(contactId, key, value) {
    const query = `
      INSERT INTO contact_meta (contact_id, key, value)
      VALUES ($1, $2, $3)
      ON CONFLICT (contact_id, key) DO UPDATE SET value = $3
      RETURNING *
    `;
    const result = await pool.query(query, [contactId, key, value]);
    return result.rows[0];
  }

  /**
   * Get contact meta data
   */
  async getMeta(contactId) {
    const query = 'SELECT * FROM contact_meta WHERE contact_id = $1';
    const result = await pool.query(query, [contactId]);
    return result.rows.reduce((acc, row) => {
      acc[row.key] = row.value;
      return acc;
    }, {});
  }

  /**
   * Get new leads that need qualification
   */
  async getUnqualifiedLeads() {
    const query = `
      SELECT * FROM contacts 
      WHERE status = 'new' 
        AND lead_score = 0
      ORDER BY created_at ASC
      LIMIT 50
    `;
    const result = await pool.query(query);
    return result.rows;
  }

  /**
   * Get leads by score range
   */
  async getLeadsByScore(minScore, maxScore = 100) {
    const query = `
      SELECT * FROM contacts 
      WHERE lead_score BETWEEN $1 AND $2
        AND status IN ('new', 'contacted', 'qualified')
      ORDER BY lead_score DESC
    `;
    const result = await pool.query(query, [minScore, maxScore]);
    return result.rows;
  }
}

export default new ContactService();
