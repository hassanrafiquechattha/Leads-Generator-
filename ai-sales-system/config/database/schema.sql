-- AI Sales System Database Schema
-- PostgreSQL 14+

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- CORE TABLES
-- ============================================

-- Users (Internal team members)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'agent', -- admin, manager, agent, viewer
    phone VARCHAR(20),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Contacts (Leads and Clients)
CREATE TABLE contacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source VARCHAR(50) NOT NULL, -- website_form, chat, facebook, instagram, voice, referral
    source_id VARCHAR(255), -- External ID from source system
    status VARCHAR(50) NOT NULL DEFAULT 'new', -- new, contacted, qualified, proposal, won, lost, onboarding, active_client
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    email VARCHAR(255),
    phone VARCHAR(20),
    company VARCHAR(255),
    job_title VARCHAR(100),
    
    -- Qualification data
    budget_min DECIMAL(12, 2),
    budget_max DECIMAL(12, 2),
    budget_currency VARCHAR(3) DEFAULT 'USD',
    timeline VARCHAR(50), -- immediate, 1-3 months, 3-6 months, 6+ months
    goals TEXT,
    needs TEXT,
    
    -- AI scoring
    lead_score INTEGER DEFAULT 0,
    qualification_notes TEXT,
    ai_qualification_data JSONB,
    
    -- CRM sync
    crm_synced BOOLEAN DEFAULT false,
    crm_id VARCHAR(255),
    crm_last_synced_at TIMESTAMP WITH TIME ZONE,
    
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_contacted_at TIMESTAMP WITH TIME ZONE,
    
    CONSTRAINT valid_status CHECK (status IN ('new', 'contacted', 'qualified', 'proposal', 'won', 'lost', 'onboarding', 'active_client'))
);

-- Contact additional information (flexible fields)
CREATE TABLE contact_meta (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    key VARCHAR(100) NOT NULL,
    value TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(contact_id, key)
);

-- ============================================
-- SALES PIPELINE
-- ============================================

-- Pipeline stages
CREATE TABLE pipeline_stages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    order_index INTEGER NOT NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Deals/Opportunities
CREATE TABLE deals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    assigned_to UUID REFERENCES users(id),
    stage_id UUID NOT NULL REFERENCES pipeline_stages(id),
    title VARCHAR(255) NOT NULL,
    description TEXT,
    value DECIMAL(12, 2),
    currency VARCHAR(3) DEFAULT 'USD',
    probability INTEGER DEFAULT 0, -- 0-100
    expected_close_date DATE,
    actual_close_date DATE,
    close_reason VARCHAR(255), -- won, lost_competitor, lost_budget, lost_timing, lost_other
    is_won BOOLEAN DEFAULT false,
    is_lost BOOLEAN DEFAULT false,
    proposal_sent_at TIMESTAMP WITH TIME ZONE,
    proposal_url VARCHAR(500),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Deal activity history
CREATE TABLE deal_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    deal_id UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    action VARCHAR(50) NOT NULL, -- stage_changed, value_changed, assigned, note_added, etc.
    old_value TEXT,
    new_value TEXT,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- APPOINTMENTS
-- ============================================

-- Appointment types
CREATE TABLE appointment_types (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    duration_minutes INTEGER NOT NULL DEFAULT 30,
    buffer_minutes INTEGER DEFAULT 15,
    is_active BOOLEAN DEFAULT true,
    booking_url_slug VARCHAR(50) UNIQUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Appointments
CREATE TABLE appointments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    deal_id UUID REFERENCES deals(id) ON DELETE SET NULL,
    scheduled_with UUID REFERENCES users(id),
    type_id UUID REFERENCES appointment_types(id),
    
    start_time TIMESTAMP WITH TIME ZONE NOT NULL,
    end_time TIMESTAMP WITH TIME ZONE NOT NULL,
    timezone VARCHAR(50) DEFAULT 'UTC',
    
    status VARCHAR(50) NOT NULL DEFAULT 'scheduled', -- scheduled, confirmed, completed, cancelled, no_show, rescheduled
    location_type VARCHAR(50) DEFAULT 'phone', -- phone, video, in_person
    location_details TEXT, -- phone number, video link, address
    
    -- Booking info
    booked_via VARCHAR(50), -- voice_ai, chatbot, calendar_link, manual
    booking_reference VARCHAR(100),
    calendar_event_id VARCHAR(255),
    
    -- Reminders
    reminder_sent BOOLEAN DEFAULT false,
    confirmation_sent BOOLEAN DEFAULT false,
    
    -- Notes
    notes TEXT,
    internal_notes TEXT,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    cancelled_at TIMESTAMP WITH TIME ZONE,
    cancellation_reason TEXT,
    
    CONSTRAINT valid_appt_status CHECK (status IN ('scheduled', 'confirmed', 'completed', 'cancelled', 'no_show', 'rescheduled'))
);

-- ============================================
-- COMMUNICATIONS
-- ============================================

-- Communication logs
CREATE TABLE communications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    type VARCHAR(50) NOT NULL, -- call, sms, email, chat, voicemail
    direction VARCHAR(20) NOT NULL, -- inbound, outbound
    subject VARCHAR(255),
    content TEXT,
    metadata JSONB, -- provider-specific data
    
    -- Call specific
    call_duration_seconds INTEGER,
    call_recording_url VARCHAR(500),
    call_transcript TEXT,
    
    -- Status
    status VARCHAR(50) DEFAULT 'completed', -- completed, failed, pending
    error_message TEXT,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Chat sessions
CREATE TABLE chat_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
    session_token VARCHAR(255) UNIQUE NOT NULL,
    status VARCHAR(50) DEFAULT 'active', -- active, transferred, closed
    assigned_to UUID REFERENCES users(id),
    started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP WITH TIME ZONE,
    transcript JSONB, -- Array of message objects
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Chat messages
CREATE TABLE chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    sender VARCHAR(20) NOT NULL, -- user, bot, agent
    content TEXT NOT NULL,
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- AUTOMATION & WORKFLOWS
-- ============================================

-- Workflow definitions
CREATE TABLE workflows (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    trigger_type VARCHAR(50) NOT NULL, -- event, schedule, api
    trigger_config JSONB,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Workflow executions
CREATE TABLE workflow_executions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
    deal_id UUID REFERENCES deals(id) ON DELETE SET NULL,
    status VARCHAR(50) DEFAULT 'pending', -- pending, running, completed, failed
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    execution_data JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Workflow steps
CREATE TABLE workflow_steps (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    step_order INTEGER NOT NULL,
    step_type VARCHAR(50) NOT NULL, -- send_email, send_sms, create_task, update_crm, wait, condition
    step_config JSONB NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Follow-up sequences
CREATE TABLE followup_sequences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    sequence_type VARCHAR(50) NOT NULL, -- nurture, reminder, reengagement, review_request
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Sequence enrollments
CREATE TABLE sequence_enrollments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sequence_id UUID NOT NULL REFERENCES followup_sequences(id) ON DELETE CASCADE,
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    status VARCHAR(50) DEFAULT 'active', -- active, paused, completed, unsubscribed
    current_step INTEGER DEFAULT 0,
    enrolled_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP WITH TIME ZONE,
    UNIQUE(contact_id, sequence_id, status)
);

-- Scheduled follow-ups
CREATE TABLE scheduled_followups (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    enrollment_id UUID REFERENCES sequence_enrollments(id) ON DELETE CASCADE,
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL, -- email, sms, task, call
    content TEXT,
    scheduled_for TIMESTAMP WITH TIME ZONE NOT NULL,
    sent_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(50) DEFAULT 'pending', -- pending, sent, failed, skipped
    error_message TEXT,
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- TASKS
-- ============================================

-- Tasks
CREATE TABLE tasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    assigned_to UUID NOT NULL REFERENCES users(id),
    contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
    deal_id UUID REFERENCES deals(id) ON DELETE SET NULL,
    appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
    
    title VARCHAR(255) NOT NULL,
    description TEXT,
    priority VARCHAR(20) DEFAULT 'medium', -- low, medium, high, urgent
    status VARCHAR(50) DEFAULT 'pending', -- pending, in_progress, completed, cancelled
    due_date TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    
    task_type VARCHAR(50), -- call, email, meeting, proposal, followup, admin
    created_by UUID REFERENCES users(id),
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- CLIENT ONBOARDING
-- ============================================

-- Onboarding templates
CREATE TABLE onboarding_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    template_data JSONB NOT NULL, -- Structure of onboarding steps
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Client onboardings
CREATE TABLE client_onboardings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    deal_id UUID REFERENCES deals(id) ON DELETE SET NULL,
    template_id UUID REFERENCES onboarding_templates(id),
    status VARCHAR(50) DEFAULT 'pending', -- pending, in_progress, completed, on_hold
    kickoff_scheduled BOOLEAN DEFAULT false,
    kickoff_meeting_id UUID REFERENCES appointments(id),
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Onboarding steps
CREATE TABLE onboarding_steps (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    onboarding_id UUID NOT NULL REFERENCES client_onboardings(id) ON DELETE CASCADE,
    step_name VARCHAR(100) NOT NULL,
    step_type VARCHAR(50) NOT NULL, -- form, meeting, document, task, approval
    description TEXT,
    status VARCHAR(50) DEFAULT 'pending', -- pending, in_progress, completed, skipped
    due_date TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    form_data JSONB, -- For form-type steps
    assigned_to UUID REFERENCES users(id),
    order_index INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Onboarding forms (collected data)
CREATE TABLE onboarding_forms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    onboarding_id UUID NOT NULL REFERENCES client_onboardings(id) ON DELETE CASCADE,
    form_name VARCHAR(100) NOT NULL,
    form_data JSONB NOT NULL,
    submitted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- ANALYTICS & REPORTING
-- ============================================

-- Daily metrics aggregation
CREATE TABLE daily_metrics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    metric_date DATE NOT NULL UNIQUE,
    
    -- Lead metrics
    new_leads INTEGER DEFAULT 0,
    qualified_leads INTEGER DEFAULT 0,
    
    -- Appointment metrics
    appointments_booked INTEGER DEFAULT 0,
    appointments_completed INTEGER DEFAULT 0,
    appointments_no_show INTEGER DEFAULT 0,
    appointments_cancelled INTEGER DEFAULT 0,
    
    -- Conversion metrics
    deals_created INTEGER DEFAULT 0,
    deals_won INTEGER DEFAULT 0,
    deals_lost INTEGER DEFAULT 0,
    total_revenue DECIMAL(12, 2) DEFAULT 0,
    
    -- Communication metrics
    calls_made INTEGER DEFAULT 0,
    emails_sent INTEGER DEFAULT 0,
    sms_sent INTEGER DEFAULT 0,
    chats_initiated INTEGER DEFAULT 0,
    
    -- Response time (in seconds)
    avg_response_time DECIMAL(10, 2),
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Monthly KPI targets
CREATE TABLE monthly_kpi_targets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    year INTEGER NOT NULL,
    month INTEGER NOT NULL,
    
    target_new_leads INTEGER,
    target_qualified_leads INTEGER,
    target_appointments INTEGER,
    target_deals_won INTEGER,
    target_revenue DECIMAL(12, 2),
    target_conversion_rate DECIMAL(5, 2),
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(year, month)
);

-- ============================================
-- INTEGRATIONS & WEBHOOKS
-- ============================================

-- Integration configurations
CREATE TABLE integrations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL UNIQUE,
    provider VARCHAR(50) NOT NULL,
    config JSONB NOT NULL,
    is_active BOOLEAN DEFAULT true,
    last_synced_at TIMESTAMP WITH TIME ZONE,
    sync_status VARCHAR(50) DEFAULT 'idle', -- idle, syncing, success, failed
    last_error TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Webhook logs
CREATE TABLE webhook_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source VARCHAR(50) NOT NULL,
    event_type VARCHAR(100),
    payload JSONB NOT NULL,
    processed BOOLEAN DEFAULT false,
    processing_result TEXT,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- INDEXES FOR PERFORMANCE
-- ============================================

CREATE INDEX idx_contacts_status ON contacts(status);
CREATE INDEX idx_contacts_source ON contacts(source);
CREATE INDEX idx_contacts_email ON contacts(email);
CREATE INDEX idx_contacts_created_at ON contacts(created_at DESC);
CREATE INDEX idx_contacts_lead_score ON contacts(lead_score DESC);

CREATE INDEX idx_deals_stage_id ON deals(stage_id);
CREATE INDEX idx_deals_contact_id ON deals(contact_id);
CREATE INDEX idx_deals_assigned_to ON deals(assigned_to);
CREATE INDEX idx_deals_is_won ON deals(is_won);
CREATE INDEX idx_deals_created_at ON deals(created_at DESC);

CREATE INDEX idx_appointments_contact_id ON appointments(contact_id);
CREATE INDEX idx_appointments_start_time ON appointments(start_time);
CREATE INDEX idx_appointments_status ON appointments(status);

CREATE INDEX idx_communications_contact_id ON communications(contact_id);
CREATE INDEX idx_communications_type ON communications(type);
CREATE INDEX idx_communications_created_at ON communications(created_at DESC);

CREATE INDEX idx_tasks_assigned_to ON tasks(assigned_to);
CREATE INDEX idx_tasks_status ON tasks(status);
CREATE INDEX idx_tasks_due_date ON tasks(due_date);

CREATE INDEX idx_workflow_executions_status ON workflow_executions(status);
CREATE INDEX idx_scheduled_followups_scheduled_for ON scheduled_followups(scheduled_for);
CREATE INDEX idx_daily_metrics_date ON daily_metrics(metric_date DESC);

-- ============================================
-- INITIAL DATA
-- ============================================

-- Default pipeline stages
INSERT INTO pipeline_stages (name, order_index, description) VALUES
('Lead', 1, 'New leads that have been captured'),
('Contacted', 2, 'Leads that have been contacted'),
('Qualified', 3, 'Qualified prospects with confirmed interest'),
('Proposal', 4, 'Proposal sent, awaiting decision'),
('Negotiation', 5, 'Active negotiation phase'),
('Won', 6, 'Closed won deals'),
('Lost', 7, 'Closed lost deals');

-- Default appointment types
INSERT INTO appointment_types (name, description, duration_minutes, buffer_minutes, booking_url_slug) VALUES
('Discovery Call', 'Initial consultation to understand needs', 30, 15, 'discovery'),
('Strategy Session', 'Deep dive strategy planning', 60, 30, 'strategy'),
('Proposal Review', 'Review and discuss proposal details', 45, 15, 'proposal-review'),
('Kickoff Meeting', 'Project kickoff with client', 60, 30, 'kickoff');

-- Default follow-up sequences
INSERT INTO followup_sequences (name, sequence_type, description) VALUES
('New Lead Nurture', 'nurture', '7-day nurture sequence for new leads'),
('Appointment Reminder', 'reminder', 'Automated appointment reminders'),
('No-Show Follow-up', 'reengagement', 'Follow-up for missed appointments'),
('Proposal Follow-up', 'nurture', 'Follow-up sequence after proposal sent'),
('Lost Opportunity', 'reengagement', 'Re-engagement for lost opportunities'),
('Client Review Request', 'review_request', 'Google review request for completed clients');

-- Default onboarding template
INSERT INTO onboarding_templates (name, description, template_data) VALUES
('Standard Client Onboarding', 'Default onboarding process for new clients', 
'{
  "steps": [
    {"name": "Welcome Email", "type": "task", "order": 1},
    {"name": "Onboarding Form", "type": "form", "order": 2},
    {"name": "Kickoff Meeting", "type": "meeting", "order": 3},
    {"name": "Access Setup", "type": "task", "order": 4},
    {"name": "Initial Strategy Doc", "type": "document", "order": 5}
  ]
}');
