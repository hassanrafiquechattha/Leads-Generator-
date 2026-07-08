# AI-Powered Sales & Operations System

A complete AI automation system for lead management, appointment booking, customer communication, CRM workflows, and client onboarding.

## Project Structure

```
ai-sales-system/
├── src/
│   ├── api/              # REST API endpoints
│   ├── services/         # Core business logic services
│   ├── workflows/        # Automation workflow definitions
│   ├── integrations/     # Third-party integrations (CRM, Social Media, etc.)
│   ├── models/           # Data models and schemas
│   ├── utils/            # Utility functions
│   └── dashboard/        # Reporting dashboard components
├── config/               # Configuration files
├── docs/                 # Documentation
├── scripts/              # Deployment and utility scripts
└── tests/                # Test suites
```

## Features

### 1. AI Lead Capture & Qualification
- Website form integration via API/webhooks
- Chat widget lead capture
- Facebook & Instagram lead sync
- Automatic CRM contact creation
- AI-powered lead qualification
- Customer data collection (budget, goals, timeline)

### 2. AI Voice Appointment Setter
- Automated outbound calling
- Inbound call handling
- Prospect qualification via voice AI
- Calendar integration for booking
- Appointment confirmations & reminders
- Rescheduling capabilities
- Missed call SMS follow-up
- Live agent transfer

### 3. AI Website Chat Assistant
- Service information Q&A
- Service recommendations
- Lead capture during chat
- Consultation scheduling
- Human handoff support

### 4. CRM & Sales Pipeline Automation
- Automatic contact creation
- Pipeline stage management
- Follow-up task assignment
- Team notifications
- Appointment & proposal tracking
- Win/loss tracking
- Complete customer history

### 5. Automated Follow-Up System
- Lead nurturing sequences
- Appointment reminders
- Missed appointment follow-ups
- Proposal follow-ups
- No-response re-engagement
- Lost opportunity campaigns
- Google review requests

### 6. Client Onboarding Automation
- Welcome email sequences
- Onboarding form distribution
- Information collection
- Kickoff meeting scheduling
- Internal task creation
- CRM status updates

### 7. Reporting Dashboard
- Lead volume metrics
- Appointment booking stats
- Conversion rates
- Sales pipeline visualization
- Response time analytics
- Marketing performance
- Monthly KPIs

## Tech Stack

- **Backend**: Node.js with Express / Python FastAPI
- **Database**: PostgreSQL with Redis cache
- **AI Services**: OpenAI GPT-4, Anthropic Claude, or custom LLM
- **Voice AI**: Twilio, Vapi, or Retell AI
- **CRM Integration**: HubSpot, Salesforce, or custom API
- **Calendar**: Google Calendar, Calendly API
- **Messaging**: Twilio (SMS), SendGrid/Mailgun (Email)
- **Social Media**: Facebook Graph API, Instagram Basic Display
- **Dashboard**: React with Recharts/D3, or Streamlit for Python

## Getting Started

### Prerequisites
- Node.js 18+ or Python 3.9+
- PostgreSQL 14+
- Redis 6+
- API keys for required services

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install  # or pip install -r requirements.txt
   ```
3. Configure environment variables (see `.env.example`)
4. Run database migrations
5. Start the server

### Configuration

Copy `.env.example` to `.env` and configure:
- Database connection strings
- API keys for AI services
- CRM credentials
- Twilio/Vapi credentials
- Email service credentials
- Social media API tokens

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                      Frontend (Website)                      │
│         Forms, Chat Widget, Embedded Scripts                 │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                       API Gateway                            │
│              (Express/FastAPI + Webhooks)                    │
└─────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        ▼                     ▼                     ▼
┌──────────────┐    ┌──────────────────┐    ┌──────────────┐
│ Lead Service │    │ Voice Service    │    │ Chat Service │
└──────────────┘    └──────────────────┘    └──────────────┘
        │                     │                     │
        └─────────────────────┼─────────────────────┘
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Workflow Engine                           │
│           (Bull/Agenda/Celery for Job Queues)               │
└─────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        ▼                     ▼                     ▼
┌──────────────┐    ┌──────────────────┐    ┌──────────────┐
│   CRM Sync   │    │ Notification     │    │  Analytics   │
│   Service    │    │ Service          │    │  Service     │
└──────────────┘    └──────────────────┘    └──────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                   External Integrations                      │
│   CRM │ Calendar │ Twilio │ Email │ Social Media │ AI APIs  │
└─────────────────────────────────────────────────────────────┘
```

## License

MIT
