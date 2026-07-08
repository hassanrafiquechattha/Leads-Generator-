# AI Sales & Operations Automation System - Setup Guide

## Prerequisites

Before setting up the system, ensure you have the following installed:

- **Node.js** v18 or higher
- **PostgreSQL** v14 or higher
- **Redis** v6 or higher
- **npm** or **yarn** package manager

## Installation Steps

### 1. Clone and Install Dependencies

```bash
cd ai-sales-system
npm install
```

### 2. Environment Configuration

Copy the example environment file and configure your settings:

```bash
cp config/.env.example .env
```

Edit `.env` with your actual credentials. At minimum, configure:

```env
# Database
DATABASE_URL=postgresql://user:password@localhost:5432/ai_sales_db

# Redis
REDIS_URL=redis://localhost:6379

# AI Provider (choose one)
LLM_PROVIDER=openai
OPENAI_API_KEY=your_openai_api_key

# OR
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=your_anthropic_api_key

# Communication
TWILIO_ACCOUNT_SID=your_twilio_sid
TWILIO_AUTH_TOKEN=your_twilio_token
TWILIO_PHONE_NUMBER=+1234567890

# Email
SENDGRID_API_KEY=your_sendgrid_key
SENDGRID_FROM_EMAIL=noreply@yourdomain.com

# CRM (optional)
CRM_PROVIDER=hubspot
HUBSPOT_ACCESS_TOKEN=your_hubspot_token
```

### 3. Database Setup

Create the database and run migrations:

```bash
# Create database
createdb ai_sales_db

# Run schema
psql -d ai_sales_db -f config/database/schema.sql
```

Or using psql directly:
```bash
psql postgres
CREATE DATABASE ai_sales_db;
\c ai_sales_db
\i config/database/schema.sql
```

### 4. Start Redis

```bash
# Using Homebrew (macOS)
brew services start redis

# Using Docker
docker run -d -p 6379:6379 redis:latest

# Or download from https://redis.io/download
```

### 5. Start the Application

#### Development Mode

```bash
# Start main API server
npm run dev

# In another terminal, start the worker process
npm run worker
```

#### Production Mode

```bash
npm start
```

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    Your Website                              │
│    (Forms, Chat Widget, Embedded Scripts)                   │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    API Server (Port 3000)                    │
│              Express.js + REST API                          │
└─────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        ▼                     ▼                     ▼
┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│   Contact    │    │ Appointment  │    │     Chat     │
│   Service    │    │   Service    │    │    Service   │
└──────────────┘    └──────────────┘    └──────────────┘
        │                   │                   │
        └───────────────────┼───────────────────┘
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                  Job Queue (Bull + Redis)                    │
│         Lead Qualification | Follow-ups | Reminders         │
└─────────────────────────────────────────────────────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        ▼                   ▼                   ▼
┌──────────────┐  ┌──────────────┐  ┌──────────────┐
│     AI       │  │   Email      │  │     SMS      │
│  Service     │  │  (SendGrid)  │  │   (Twilio)   │
│ (OpenAI/Claude)│              │  │              │
└──────────────┘  └──────────────┘  └──────────────┘
```

## API Endpoints

### Leads
- `POST /api/v1/leads` - Create new lead
- `GET /api/v1/leads` - List leads
- `GET /api/v1/leads/:id` - Get lead details
- `PUT /api/v1/leads/:id` - Update lead
- `POST /api/v1/leads/:id/qualify` - Trigger AI qualification

### Appointments
- `POST /api/v1/appointments` - Book appointment
- `GET /api/v1/appointments` - List appointments
- `GET /api/v1/appointments/upcoming` - Get upcoming appointments
- `POST /api/v1/appointments/:id/cancel` - Cancel appointment
- `POST /api/v1/appointments/:id/reschedule` - Reschedule

### Chat
- `POST /api/v1/chat/session` - Create chat session
- `POST /api/v1/chat/message` - Send message
- `POST /api/v1/chat/schedule` - Schedule from chat

### Dashboard
- `GET /api/v1/dashboard/metrics` - Overall metrics
- `GET /api/v1/dashboard/pipeline` - Pipeline data
- `GET /api/v1/dashboard/kpis` - KPI tracking

### Webhooks
- `POST /api/v1/webhooks/facebook-leads` - Facebook leads
- `POST /api/v1/webhooks/twilio-call` - Call callbacks
- `POST /api/v1/webhooks/twilio-sms` - SMS callbacks

## Website Integration

### Form Integration

Add this to your website form:

```javascript
async function submitLead(formData) {
  const response = await fetch('https://your-api.com/api/v1/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: 'website_form',
      ...formData
    })
  });
  return response.json();
}
```

### Chat Widget Integration

```html
<!-- Add to your website -->
<script>
  (function() {
    const chatWidget = document.createElement('div');
    chatWidget.id = 'ai-chat-widget';
    // Implement chat widget UI
    document.body.appendChild(chatWidget);
    
    // Initialize chat session
    async function initChat() {
      const response = await fetch('/api/v1/chat/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const { session_token } = await response.json();
      // Store token for messages
    }
  })();
</script>
```

## Automated Workflows

The system includes these automated workflows:

1. **Lead Qualification**: Automatically qualifies new leads using AI
2. **Follow-up Sequences**: Sends nurture emails/SMS based on lead status
3. **Appointment Reminders**: Sends reminders 24h before appointments
4. **CRM Sync**: Keeps contacts synced with external CRM
5. **Daily Metrics**: Aggregates daily performance metrics

## Monitoring & Logging

Logs are stored in the `logs/` directory:
- `error.log` - Error logs only
- `combined.log` - All logs

Check application health:
```bash
curl http://localhost:3000/health
```

## Troubleshooting

### Database Connection Issues
```bash
# Check PostgreSQL is running
pg_isready

# Test connection
psql -h localhost -U user -d ai_sales_db
```

### Redis Connection Issues
```bash
# Check Redis is running
redis-cli ping
# Should return: PONG
```

### Check Logs
```bash
tail -f logs/error.log
tail -f logs/combined.log
```

## Security Considerations

1. **Never commit `.env`** - It's in `.gitignore`
2. **Use HTTPS** in production
3. **Rotate API keys** regularly
4. **Enable rate limiting** (already configured)
5. **Validate webhooks** with signatures

## Scaling Recommendations

For high-volume deployments:

1. Use managed PostgreSQL (AWS RDS, Google Cloud SQL)
2. Use managed Redis (Redis Cloud, AWS ElastiCache)
3. Deploy workers on separate servers
4. Use a load balancer for API servers
5. Implement proper monitoring (DataDog, New Relic)

## Support

For issues or questions:
- Check the logs first
- Review API error responses
- Ensure all services (PostgreSQL, Redis) are running
