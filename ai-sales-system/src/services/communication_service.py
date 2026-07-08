"""
Communication services for Email, SMS, and Voice calls
"""
import os
from typing import List, Optional, Dict, Any
from datetime import datetime

from ..config.settings import settings


class EmailService:
    """Service for sending emails via SendGrid."""
    
    def __init__(self):
        self.api_key = settings.SENDGRID_API_KEY
        self.from_email = settings.SENDGRID_FROM_EMAIL
        self._initialized = bool(self.api_key)
        
        if self._initialized:
            try:
                import sendgrid
                self.sg = sendgrid.SendGridAPIClient(api_key=self.api_key)
            except ImportError:
                self._initialized = False
    
    def send_email(
        self,
        to_email: str,
        subject: str,
        html_content: str,
        text_content: Optional[str] = None,
        from_email: Optional[str] = None
    ) -> Dict[str, Any]:
        """Send an email."""
        if not self._initialized:
            return {"status": "mock", "message": "Email service not configured"}
        
        from sendgrid.helpers.mail import Mail
        
        message = Mail(
            from_email=from_email or self.from_email,
            to_emails=to_email,
            subject=subject,
            plain_text_content=text_content or html_content,
            html_content=html_content
        )
        
        try:
            response = self.sg.send(message)
            return {
                "status": "sent",
                "message_id": response.headers.get('X-Message-Id'),
                "status_code": response.status_code
            }
        except Exception as e:
            return {"status": "failed", "error": str(e)}
    
    def send_template_email(
        self,
        to_email: str,
        template_id: str,
        template_data: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Send email using a SendGrid template."""
        if not self._initialized:
            return {"status": "mock", "message": "Email service not configured"}
        
        from sendgrid.helpers.mail import Mail
        
        message = Mail(
            from_email=self.from_email,
            to_emails=to_email,
        )
        message.template_id = template_id
        message.dynamic_template_data = template_data
        
        try:
            response = self.sg.send(message)
            return {
                "status": "sent",
                "message_id": response.headers.get('X-Message-Id')
            }
        except Exception as e:
            return {"status": "failed", "error": str(e)}


class SMSService:
    """Service for sending SMS via Twilio."""
    
    def __init__(self):
        self.account_sid = settings.TWILIO_ACCOUNT_SID
        self.auth_token = settings.TWILIO_AUTH_TOKEN
        self.from_number = settings.TWILIO_PHONE_NUMBER
        self._initialized = bool(self.account_sid and self.auth_token and self.from_number)
        
        if self._initialized:
            from twilio.rest import Client
            self.client = Client(self.account_sid, self.auth_token)
    
    def send_sms(
        self,
        to_number: str,
        body: str,
        from_number: Optional[str] = None
    ) -> Dict[str, Any]:
        """Send an SMS message."""
        if not self._initialized:
            return {
                "status": "mock",
                "message": f"SMS would be sent to {to_number}: {body[:50]}..."
            }
        
        try:
            message = self.client.messages.create(
                body=body,
                from_=from_number or self.from_number,
                to=to_number
            )
            return {
                "status": "sent",
                "message_sid": message.sid,
                "to": to_number,
                "from": from_number or self.from_number
            }
        except Exception as e:
            return {"status": "failed", "error": str(e)}
    
    def send_appointment_reminder(
        self,
        to_number: str,
        contact_name: str,
        appointment_time: datetime,
        appointment_type: str = "consultation"
    ) -> Dict[str, Any]:
        """Send an appointment reminder SMS."""
        formatted_time = appointment_time.strftime("%A, %B %d at %I:%M %p")
        
        body = (
            f"Hi {contact_name}! This is a reminder about your {appointment_type} "
            f"scheduled for {formatted_time}. Reply CONFIRM to confirm or RESCHEDULE to change. "
            f"See you soon!"
        )
        
        return self.send_sms(to_number, body)
    
    def send_follow_up_sms(
        self,
        to_number: str,
        contact_name: str,
        message_content: str
    ) -> Dict[str, Any]:
        """Send a follow-up SMS."""
        body = f"Hi {contact_name}, {message_content}"
        return self.send_sms(to_number, body)


class VoiceService:
    """Service for voice calls via Twilio."""
    
    def __init__(self):
        self.account_sid = settings.TWILIO_ACCOUNT_SID
        self.auth_token = settings.TWILIO_AUTH_TOKEN
        self.from_number = settings.TWILIO_PHONE_NUMBER
        self.webhook_base_url = settings.TWILIO_WEBHOOK_BASE_URL
        self._initialized = bool(self.account_sid and self.auth_token and self.from_number)
        
        if self._initialized:
            from twilio.rest import Client
            self.client = Client(self.account_sid, self.auth_token)
    
    def make_outbound_call(
        self,
        to_number: str,
        twiml_url: Optional[str] = None
    ) -> Dict[str, Any]:
        """Make an outbound call."""
        if not self._initialized:
            return {
                "status": "mock",
                "message": f"Call would be placed to {to_number}"
            }
        
        call_url = twiml_url or f"{self.webhook_base_url}/api/v1/voice/twiml"
        
        try:
            call = self.client.calls.create(
                twiml=call_url,
                to=to_number,
                from_=self.from_number,
                status_callback=f"{self.webhook_base_url}/api/v1/voice/status",
                status_callback_event=['completed', 'busy', 'failed', 'no-answer']
            )
            return {
                "status": "initiated",
                "call_sid": call.sid,
                "to": to_number,
                "from": self.from_number
            }
        except Exception as e:
            return {"status": "failed", "error": str(e)}
    
    def generate_twiml_response(
        self,
        message: str,
        gather_input: bool = True,
        action_url: Optional[str] = None
    ) -> str:
        """Generate TwiML for voice responses."""
        twiml = '<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n'
        
        if message:
            twiml += f'  <Say voice="alice">{message}</Say>\n'
        
        if gather_input:
            action = action_url or f"{self.webhook_base_url}/api/v1/voice/gather"
            twiml += f'  <Gather action="{action}" method="POST" timeout="10" numDigits="1">\n'
            twiml += '    <Say>If you would like to speak with a representative, press 1.</Say>\n'
            twiml += '  </Gather>\n'
        
        twiml += '</Response>'
        return twiml
    
    def get_call_status(self, call_sid: str) -> Dict[str, Any]:
        """Get the status of a call."""
        if not self._initialized:
            return {"status": "mock", "call_sid": call_sid}
        
        try:
            call = self.client.calls(call_sid).fetch()
            return {
                "call_sid": call.sid,
                "status": call.status,
                "duration": call.duration,
                "start_time": str(call.start_time) if call.start_time else None,
                "end_time": str(call.end_time) if call.end_time else None
            }
        except Exception as e:
            return {"status": "error", "error": str(e)}
    
    def record_call(self, call_sid: str) -> Dict[str, Any]:
        """Start recording a call."""
        if not self._initialized:
            return {"status": "mock", "call_sid": call_sid}
        
        try:
            recording = self.client.calls(call_sid).recordings.create()
            return {
                "status": "recording",
                "recording_sid": recording.sid
            }
        except Exception as e:
            return {"status": "failed", "error": str(e)}


class CalendarService:
    """Service for calendar integration (Google Calendar)."""
    
    def __init__(self):
        self.calendar_id = settings.GOOGLE_CALENDAR_ID
        self._initialized = False
        
        # Google Calendar setup would go here
        # Requires OAuth2 credentials
        # For now, we'll mock the functionality
    
    def create_event(
        self,
        title: str,
        start_time: datetime,
        end_time: datetime,
        attendees: Optional[List[str]] = None,
        description: Optional[str] = None,
        location: Optional[str] = None
    ) -> Dict[str, Any]:
        """Create a calendar event."""
        # Mock implementation - real implementation would use Google Calendar API
        return {
            "status": "mock",
            "event_id": f"evt_{datetime.utcnow().timestamp()}",
            "title": title,
            "start": start_time.isoformat(),
            "end": end_time.isoformat(),
            "attendees": attendees or []
        }
    
    def delete_event(self, event_id: str) -> Dict[str, Any]:
        """Delete a calendar event."""
        return {"status": "mock", "event_id": event_id, "deleted": True}
    
    def get_availability(
        self,
        start_date: datetime,
        end_date: datetime,
        duration_minutes: int = 30
    ) -> List[Dict[str, Any]]:
        """Get available time slots."""
        # Mock implementation
        return [
            {
                "start": start_date.isoformat(),
                "end": start_date.isoformat()
            }
        ]


# Singleton instances
email_service = EmailService()
sms_service = SMSService()
voice_service = VoiceService()
calendar_service = CalendarService()
