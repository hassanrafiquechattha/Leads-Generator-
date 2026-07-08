"""
Services package for AI Sales System
"""
from .ai_service import AIService, ai_service
from .crm_service import CRMService, get_crm_service
from .communication_service import (
    EmailService,
    SMSService,
    VoiceService,
    CalendarService,
    email_service,
    sms_service,
    voice_service,
    calendar_service,
)

__all__ = [
    "AIService",
    "ai_service",
    "CRMService",
    "get_crm_service",
    "EmailService",
    "SMSService",
    "VoiceService",
    "CalendarService",
    "email_service",
    "sms_service",
    "voice_service",
    "calendar_service",
]
