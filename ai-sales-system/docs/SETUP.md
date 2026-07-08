# AI Sales System - Setup Guide

## Prerequisites

- Python 3.11+
- PostgreSQL 15+
- Redis 7+
- Docker & Docker Compose (optional, for containerized deployment)

## Quick Start with Docker

1. **Clone and configure environment:**
   ```bash
   cd ai-sales-system
   cp .env.example .env
   ```

2. **Edit `.env` file** with your API keys:
   - OpenAI API key
   - Twilio credentials
   - SendGrid API key
   - Other service credentials

3. **Start all services:**
   ```bash
   docker-compose up -d
   ```

4. **Access the API:**
   - API: http://localhost:8000
   - API Docs: http://localhost:8000/docs

## Manual Installation

### 1. Install Dependencies

```bash
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Set Up Database

```bash
# Create database
createdb ai_sales_db

# Or using psql
psql -U postgres
CREATE DATABASE ai_sales_db;
\q
```

### 3. Configure Environment

```bash
cp .env.example .env
# Edit .env with your settings
```

### 4. Initialize Database

The database tables will be created automatically on first run.

### 5. Run the Application

```bash
# Start the API server
uvicorn src.api.main:app --reload --host 0.0.0.0 --port 8000

# In separate terminals, start Celery workers
celery -A src.tasks.celery_app worker --loglevel=info
celery -A src.tasks.celery_app beat --loglevel=info
```

## Configuration

### Required Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `OPENAI_API_KEY` | OpenAI API key for AI features | `sk-...` |
| `TWILIO_ACCOUNT_SID` | Twilio Account SID | `AC...` |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token | `...` |
| `TWILIO_PHONE_NUMBER` | Twilio phone number | `+1234567890` |
| `SENDGRID_API_KEY` | SendGrid API key | `SG...` |

### Optional Environment Variables

- `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` - For Facebook lead sync
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` - For Google Calendar
- `SENTRY_DSN` - For error monitoring

## Website Integration

### Form Integration

Add this to your custom website forms:

```javascript
async function submitLead(formData) {
  const response = await fetch('https://your-api.com/api/v1/webhooks/website/lead', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Webhook-Signature': generateSignature(formData)
    },
    body: JSON.stringify(formData)
  });
  return response.json();
}
```

### Chat Widget Integration

Embed the chat widget script on your website:

```html
<script>
  window.AIChatConfig = {
    apiUrl: 'https://your-api.com/api/v1/chat',
    theme: 'light',
    position: 'bottom-right'
  };
</script>
<script src="https://your-cdn.com/chat-widget.js"></script>
```

## API Documentation

Once running, access interactive API docs at:
- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc

## Testing

```bash
# Run tests
pytest tests/

# Run with coverage
pytest --cov=src tests/
```

## Production Deployment

1. Set `ENVIRONMENT=production`
2. Use strong `SECRET_KEY`
3. Configure HTTPS/TLS
4. Set up proper logging and monitoring
5. Configure backup strategy for database

## Troubleshooting

### Database Connection Issues
```bash
# Check PostgreSQL is running
pg_isready -h localhost -p 5432

# Verify database exists
psql -U postgres -l
```

### Redis Connection Issues
```bash
# Check Redis is running
redis-cli ping
# Should return: PONG
```

### API Not Starting
```bash
# Check Python version
python --version  # Should be 3.11+

# Verify dependencies
pip check
```

## Support

For issues or questions, check the main README.md or contact support.
