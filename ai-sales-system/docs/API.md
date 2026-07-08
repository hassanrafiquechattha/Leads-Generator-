# AI Sales Automation System - API Documentation

## Base URL
```
http://localhost:3000/api/v1
```

## Authentication
Currently, the system uses API key authentication. Include your API key in the header:
```
Authorization: Bearer YOUR_API_KEY
```

---

## Leads API

### Create Lead
**POST** `/leads`

Creates a new lead from website form or other source.

**Request Body:**
```json
{
  "source": "website_form",
  "first_name": "John",
  "last_name": "Doe",
  "email": "john@example.com",
  "phone": "+1234567890",
  "company": "Acme Inc",
  "job_title": "CEO",
  "budget_min": 5000,
  "budget_max": 10000,
  "timeline": "1-3 months",
  "goals": "Increase website traffic",
  "needs": "SEO, Content Marketing"
}
```

**Response (201):**
```json
{
  "success": true,
  "contact": {
    "id": "uuid",
    "source": "website_form",
    "status": "new",
    "first_name": "John",
    "last_name": "Doe",
    "email": "john@example.com",
    "lead_score": 85,
    "created_at": "2024-01-01T00:00:00Z"
  },
  "qualification": {
    "score": 85,
    "status": "qualified",
    "strengths": ["Clear budget", "Defined timeline"],
    "next_steps": ["Schedule discovery call"]
  }
}
```

### List Leads
**GET** `/leads`

**Query Parameters:**
- `status` - Filter by status (new, contacted, qualified, etc.)
- `source` - Filter by source
- `search` - Search name, email, company
- `page` - Page number (default: 1)
- `limit` - Items per page (default: 20)
- `sortBy` - Sort field (default: created_at)
- `sortOrder` - ASC or DESC

**Response:**
```json
{
  "contacts": [...],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 150,
    "totalPages": 8
  }
}
```

### Get Lead
**GET** `/leads/:id`

### Update Lead
**PUT** `/leads/:id`

### Qualify Lead
**POST** `/leads/:id/qualify`

Manually trigger AI qualification.

---

## Appointments API

### Create Appointment
**POST** `/appointments`

**Request Body:**
```json
{
  "contact_id": "uuid",
  "start_time": "2024-01-15T14:00:00Z",
  "end_time": "2024-01-15T14:30:00Z",
  "type_id": "uuid",
  "location_type": "phone",
  "location_details": "+1234567890",
  "notes": "Discovery call"
}
```

**Response (201):**
```json
{
  "success": true,
  "appointment": {
    "id": "uuid",
    "contact_id": "uuid",
    "start_time": "2024-01-15T14:00:00Z",
    "status": "scheduled",
    "booked_via": "manual"
  }
}
```

### List Appointments
**GET** `/appointments`

**Query Parameters:**
- `contact_id` - Filter by contact
- `status` - Filter by status
- `date_from` - Start date
- `date_to` - End date

### Get Upcoming
**GET** `/appointments/upcoming`

Returns appointments in the next 48 hours (configurable).

### Cancel Appointment
**POST** `/appointments/:id/cancel`

**Request Body:**
```json
{
  "reason": "Client requested cancellation"
}
```

### Reschedule Appointment
**POST** `/appointments/:id/reschedule`

**Request Body:**
```json
{
  "new_start_time": "2024-01-16T10:00:00Z",
  "new_end_time": "2024-01-16T10:30:00Z"
}
```

---

## Chat API

### Create Session
**POST** `/chat/session`

**Request Body:**
```json
{
  "contact_id": "uuid",
  "metadata": {
    "page": "/services",
    "referrer": "google"
  }
}
```

**Response (201):**
```json
{
  "success": true,
  "session": {
    "id": "uuid",
    "session_token": "token"
  }
}
```

### Send Message
**POST** `/chat/message`

**Request Body:**
```json
{
  "session_token": "token",
  "message": "What services do you offer?",
  "contact_info": {
    "email": "user@example.com",
    "first_name": "Jane"
  }
}
```

**Response:**
```json
{
  "success": true,
  "response": "We offer SEO, PPC, and social media marketing...",
  "shouldTransfer": false,
  "transcript_length": 2
}
```

### Schedule from Chat
**POST** `/chat/schedule`

**Request Body:**
```json
{
  "session_token": "token",
  "start_time": "2024-01-15T14:00:00Z",
  "type_id": "uuid"
}
```

---

## Dashboard API

### Get Metrics
**GET** `/dashboard/metrics`

**Response:**
```json
{
  "success": true,
  "metrics": {
    "totals": {
      "total_new_leads": 150,
      "total_qualified_leads": 85,
      "total_appointments_booked": 45,
      "total_revenue": 125000
    },
    "conversion_rates": {
      "lead_to_qualified": 56.7,
      "lead_to_won": 23.3
    }
  }
}
```

### Get Pipeline
**GET** `/dashboard/pipeline`

### Get KPIs
**GET** `/dashboard/kpis`

---

## Webhooks

### Facebook Leads
**POST** `/webhooks/facebook-leads`

Configure this URL in your Facebook Lead Ads settings.

### Twilio Call Status
**POST** `/webhooks/twilio-call`

Configure as status callback in Twilio.

### Twilio SMS
**POST** `/webhooks/twilio-sms`

Configure as webhook URL in Twilio.

---

## Onboarding API

### Start Onboarding
**POST** `/onboarding/start`

**Request Body:**
```json
{
  "contact_id": "uuid",
  "deal_id": "uuid",
  "template_id": "uuid"
}
```

### Get Onboarding
**GET** `/onboarding/:id`

### Submit Form
**POST** `/onboarding/:id/form`

**Request Body:**
```json
{
  "form_name": "Business Information",
  "form_data": {
    "company_size": "10-50",
    "industry": "Technology"
  }
}
```

### Schedule Kickoff
**POST** `/onboarding/:id/kickoff`

**Request Body:**
```json
{
  "appointment_id": "uuid"
}
```

---

## Error Responses

All errors follow this format:

**400 Bad Request:**
```json
{
  "error": "Validation Error",
  "message": "email is required"
}
```

**404 Not Found:**
```json
{
  "error": "Not Found",
  "message": "Contact not found"
}
```

**500 Internal Server Error:**
```json
{
  "error": "Internal Server Error",
  "message": "An unexpected error occurred"
}
```

---

## Rate Limiting

- 100 requests per 15 minutes per IP
- Exceeding returns 429 Too Many Requests

---

## Health Check

**GET** `/health`

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2024-01-01T00:00:00Z",
  "uptime": 3600
}
```
