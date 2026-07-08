"""
Database models for the AI Sales System
"""
from datetime import datetime
from enum import Enum
from sqlalchemy import Column, Integer, String, DateTime, Float, Boolean, Text, ForeignKey, JSON, Enum as SQLEnum
from sqlalchemy.orm import relationship, declarative_base

Base = declarative_base()


class LeadStatus(str, Enum):
    NEW = "new"
    CONTACTED = "contacted"
    QUALIFIED = "qualified"
    UNQUALIFIED = "unqualified"
    CONVERTED = "converted"
    LOST = "lost"


class PipelineStage(str, Enum):
    LEAD = "lead"
    CONTACTED = "contacted"
    QUALIFICATION = "qualification"
    PROPOSAL = "proposal"
    NEGOTIATION = "negotiation"
    WON = "won"
    LOST = "lost"


class ContactSource(str, Enum):
    WEBSITE_FORM = "website_form"
    CHAT_WIDGET = "chat_widget"
    FACEBOOK = "facebook"
    INSTAGRAM = "instagram"
    PHONE_CALL = "phone_call"
    REFERRAL = "referral"
    OTHER = "other"


class Contact(Base):
    """CRM Contact/Lead model."""
    __tablename__ = "contacts"
    
    id = Column(Integer, primary_key=True, index=True)
    first_name = Column(String(100), nullable=False)
    last_name = Column(String(100), nullable=False)
    email = Column(String(255), unique=True, index=True)
    phone = Column(String(20))
    
    # Company info
    company_name = Column(String(255))
    job_title = Column(String(100))
    
    # Lead qualification data
    budget = Column(Float)
    budget_currency = Column(String(10), default="USD")
    timeline = Column(String(100))  # e.g., "ASAP", "1-3 months", "6+ months"
    goals = Column(Text)
    needs = Column(Text)
    
    # Status tracking
    status = Column(SQLEnum(LeadStatus), default=LeadStatus.NEW)
    pipeline_stage = Column(SQLEnum(PipelineStage), default=PipelineStage.LEAD)
    lead_score = Column(Integer, default=0)  # AI-calculated score 0-100
    source = Column(SQLEnum(ContactSource), default=ContactSource.WEBSITE_FORM)
    
    # AI qualification results
    qualification_data = Column(JSON)  # Stores AI analysis results
    notes = Column(Text)
    
    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    last_contacted_at = Column(DateTime)
    
    # Relationships
    interactions = relationship("Interaction", back_populates="contact", cascade="all, delete-orphan")
    appointments = relationship("Appointment", back_populates="contact", cascade="all, delete-orphan")
    tasks = relationship("Task", back_populates="contact", cascade="all, delete-orphan")


class Interaction(Base):
    """Records all interactions with a contact (calls, chats, emails, SMS)."""
    __tablename__ = "interactions"
    
    id = Column(Integer, primary_key=True, index=True)
    contact_id = Column(Integer, ForeignKey("contacts.id"), nullable=False)
    
    interaction_type = Column(String(50), nullable=False)  # call, chat, email, sms, meeting
    direction = Column(String(20))  # inbound, outbound
    channel = Column(String(50))  # phone, website_chat, facebook, instagram, email
    
    # Content
    subject = Column(String(255))
    content = Column(Text)  # Transcript, message body, etc.
    summary = Column(Text)  # AI-generated summary
    
    # Call-specific fields
    call_duration = Column(Integer)  # seconds
    call_recording_url = Column(String(500))
    transcription = Column(Text)
    
    # Additional data
    extra_data = Column(JSON)
    
    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)
    
    # Relationships
    contact = relationship("Contact", back_populates="interactions")


class Appointment(Base):
    """Scheduled appointments/meetings."""
    __tablename__ = "appointments"
    
    id = Column(Integer, primary_key=True, index=True)
    contact_id = Column(Integer, ForeignKey("contacts.id"), nullable=False)
    
    title = Column(String(255), nullable=False)
    description = Column(Text)
    
    # Scheduling
    start_time = Column(DateTime, nullable=False)
    end_time = Column(DateTime, nullable=False)
    timezone = Column(String(50), default="UTC")
    
    # Status
    status = Column(String(50), default="scheduled")  # scheduled, confirmed, completed, cancelled, no_show
    appointment_type = Column(String(50))  # consultation, follow_up, kickoff, demo
    
    # Location
    location_type = Column(String(20))  # phone, video, in_person
    location_details = Column(String(500))  # phone number, Zoom link, address
    
    # External calendar reference
    external_calendar_id = Column(String(255))
    calendar_event_id = Column(String(255))
    
    # Reminders
    reminder_sent = Column(Boolean, default=False)
    confirmation_sent = Column(Boolean, default=False)
    
    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    contact = relationship("Contact", back_populates="appointments")


class Task(Base):
    """Tasks assigned to team members."""
    __tablename__ = "tasks"
    
    id = Column(Integer, primary_key=True, index=True)
    contact_id = Column(Integer, ForeignKey("contacts.id"))
    
    title = Column(String(255), nullable=False)
    description = Column(Text)
    task_type = Column(String(50))  # follow_up, proposal, call, email, meeting
    
    # Assignment
    assigned_to = Column(String(100))  # User ID or email
    priority = Column(String(20), default="medium")  # low, medium, high, urgent
    
    # Status
    status = Column(String(20), default="pending")  # pending, in_progress, completed, cancelled
    due_date = Column(DateTime)
    completed_at = Column(DateTime)
    
    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    contact = relationship("Contact", back_populates="tasks")


class Campaign(Base):
    """Email/SMS marketing campaigns."""
    __tablename__ = "campaigns"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    campaign_type = Column(String(50))  # email, sms, mixed
    sequence_type = Column(String(50))  # nurture, follow_up, re_engagement, review_request
    
    # Content
    templates = Column(JSON)  # Email/SMS templates in sequence
    
    # Targeting
    audience_filter = Column(JSON)  # Criteria for contacts to include
    
    # Status
    status = Column(String(20), default="draft")  # draft, active, paused, completed
    is_active = Column(Boolean, default=False)
    
    # Statistics
    sent_count = Column(Integer, default=0)
    opened_count = Column(Integer, default=0)
    clicked_count = Column(Integer, default=0)
    replied_count = Column(Integer, default=0)
    
    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)
    started_at = Column(DateTime)
    completed_at = Column(DateTime)


class CampaignRecipient(Base):
    """Tracks campaign recipients and their engagement."""
    __tablename__ = "campaign_recipients"
    
    id = Column(Integer, primary_key=True, index=True)
    campaign_id = Column(Integer, ForeignKey("campaigns.id"), nullable=False)
    contact_id = Column(Integer, ForeignKey("contacts.id"), nullable=False)
    
    # Tracking
    step_number = Column(Integer, default=1)
    status = Column(String(20), default="pending")  # pending, sent, opened, clicked, replied, bounced
    
    # Engagement
    sent_at = Column(DateTime)
    opened_at = Column(DateTime)
    clicked_at = Column(DateTime)
    replied_at = Column(DateTime)
    
    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)


class ChatSession(Base):
    """Website chat sessions."""
    __tablename__ = "chat_sessions"
    
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(100), unique=True, nullable=False)
    
    # Visitor info
    visitor_name = Column(String(255))
    visitor_email = Column(String(255))
    visitor_phone = Column(String(20))
    
    # Session data
    messages = Column(JSON)  # Full conversation history
    captured_lead_id = Column(Integer, ForeignKey("contacts.id"))
    
    # Status
    status = Column(String(20), default="active")  # active, transferred, closed
    transferred_to_human = Column(Boolean, default=False)
    human_agent_id = Column(String(100))
    
    # Page context
    page_url = Column(String(500))
    user_agent = Column(String(500))
    ip_address = Column(String(45))
    
    # Timestamps
    started_at = Column(DateTime, default=datetime.utcnow)
    ended_at = Column(DateTime)


class VoiceCall(Base):
    """Voice call records."""
    __tablename__ = "voice_calls"
    
    id = Column(Integer, primary_key=True, index=True)
    call_sid = Column(String(100), unique=True, nullable=False)  # Twilio Call SID
    
    contact_id = Column(Integer, ForeignKey("contacts.id"))
    
    # Call details
    direction = Column(String(20))  # inbound, outbound
    from_number = Column(String(20))
    to_number = Column(String(20))
    
    # Status
    status = Column(String(20))  # queued, ringing, in-progress, completed, failed, busy
    duration = Column(Integer)  # seconds
    
    # Recording & transcription
    recording_url = Column(String(500))
    transcription = Column(Text)
    transcription_status = Column(String(20))  # in_progress, completed, failed
    
    # AI call data
    call_purpose = Column(String(100))  # qualification, appointment, follow_up
    ai_notes = Column(Text)
    appointment_booked = Column(Boolean, default=False)
    booked_appointment_id = Column(Integer, ForeignKey("appointments.id"))
    
    # Transfer info
    transferred_to_human = Column(Boolean, default=False)
    transfer_reason = Column(Text)
    
    # Timestamps
    started_at = Column(DateTime)
    completed_at = Column(DateTime)
    created_at = Column(DateTime, default=datetime.utcnow)


class TeamMember(Base):
    """Internal team members."""
    __tablename__ = "team_members"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String(100), unique=True, nullable=False)
    email = Column(String(255), unique=True, nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(String(50))  # admin, sales, support, manager
    
    # Preferences
    notification_preferences = Column(JSON)
    working_hours = Column(JSON)
    timezone = Column(String(50), default="UTC")
    
    # Status
    is_active = Column(Boolean, default=True)
    
    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)


class DashboardMetric(Base):
    """Cached dashboard metrics for performance."""
    __tablename__ = "dashboard_metrics"
    
    id = Column(Integer, primary_key=True, index=True)
    metric_name = Column(String(100), nullable=False)
    metric_value = Column(Float, nullable=False)
    
    # Dimensions
    date = Column(DateTime, nullable=False)
    period = Column(String(20))  # daily, weekly, monthly
    
    # Additional dimensions
    dimensions = Column(JSON)
    
    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)
    
    __table_args__ = (
        # Unique constraint for metric aggregation
        {"sqlite_autoincrement": True}  # Will be overridden for PostgreSQL
    )
