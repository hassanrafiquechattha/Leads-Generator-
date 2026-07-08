"""
Celery tasks for background processing
"""
from celery import Celery
from datetime import datetime, timedelta

from .config.settings import settings
from .utils.database import get_db_session
from .services.crm_service import CRMService
from .services.communication_service import email_service, sms_service
from .services.ai_service import ai_service


# Create Celery app
celery_app = Celery(
    'ai_sales_tasks',
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND
)

celery_app.conf.update(
    task_serializer='json',
    accept_content=['json'],
    result_serializer='json',
    timezone='UTC',
    enable_utc=True,
)


@celery_app.task
def qualify_new_lead(contact_id: int):
    """Qualify a new lead using AI."""
    db = next(get_db_session())
    try:
        crm = CRMService(db)
        result = crm.qualify_contact(contact_id)
        return {"contact_id": contact_id, "qualification": result}
    finally:
        db.close()


@celery_app.task
def send_follow_up_email(contact_id: int, template_type: str = "general"):
    """Send follow-up email to a contact."""
    db = next(get_db_session())
    try:
        from .models.database import Contact
        
        contact = db.query(Contact).filter(Contact.id == contact_id).first()
        if not contact or not contact.email:
            return {"status": "skipped", "reason": "no_email"}
        
        # Get last interaction for context
        last_interaction = ""
        if contact.interactions:
            last_interaction = contact.interactions[-1].summary or ""
        
        # Generate personalized message
        message_data = ai_service.generate_follow_up_message(
            contact_data={
                "first_name": contact.first_name,
                "last_name": contact.last_name,
                "company_name": contact.company_name
            },
            last_interaction=last_interaction,
            follow_up_type=template_type
        )
        
        # Send email
        result = email_service.send_email(
            to_email=contact.email,
            subject=message_data.get("email_subject", "Following up"),
            html_content=message_data.get("email_body", "")
        )
        
        return {"status": "sent", "contact_id": contact_id, "result": result}
    finally:
        db.close()


@celery_app.task
def send_follow_up_sms(contact_id: int, message: str):
    """Send follow-up SMS to a contact."""
    db = next(get_db_session())
    try:
        from .models.database import Contact
        
        contact = db.query(Contact).filter(Contact.id == contact_id).first()
        if not contact or not contact.phone:
            return {"status": "skipped", "reason": "no_phone"}
        
        result = sms_service.send_follow_up_sms(
            to_number=contact.phone,
            contact_name=contact.first_name,
            message_content=message
        )
        
        return {"status": "sent", "contact_id": contact_id, "result": result}
    finally:
        db.close()


@celery_app.task
def send_appointment_reminder(appointment_id: int):
    """Send appointment reminder SMS."""
    db = next(get_db_session())
    try:
        from .models.database import Appointment, Contact
        
        appt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
        if not appt:
            return {"status": "not_found"}
        
        contact = db.query(Contact).filter(Contact.id == appt.contact_id).first()
        if not contact or not contact.phone:
            return {"status": "skipped", "reason": "no_phone"}
        
        result = sms_service.send_appointment_reminder(
            to_number=contact.phone,
            contact_name=contact.first_name,
            appointment_time=appt.start_time,
            appointment_type=appt.appointment_type
        )
        
        appt.reminder_sent = True
        db.commit()
        
        return {"status": "sent", "appointment_id": appointment_id}
    finally:
        db.close()


@celery_app.task
def process_missed_call(contact_id: int, call_sid: str):
    """Handle missed call with SMS follow-up."""
    db = next(get_db_session())
    try:
        from .models.database import Contact, VoiceCall
        
        contact = db.query(Contact).filter(Contact.id == contact_id).first()
        if not contact or not contact.phone:
            return {"status": "skipped"}
        
        # Send SMS about missed call
        sms_service.send_sms(
            to_number=contact.phone,
            body=f"Hi {contact.first_name}, we missed your call! We'll try reaching you again soon. Or reply here to schedule a time that works better."
        )
        
        # Update call record
        call = db.query(VoiceCall).filter(VoiceCall.call_sid == call_sid).first()
        if call:
            call.transferred_to_human = True
            db.commit()
        
        return {"status": "sent"}
    finally:
        db.close()


@celery_app.task
def nurture_campaign_step(campaign_id: int):
    """Process one step of a nurture campaign."""
    db = next(get_db_session())
    try:
        from .models.database import Campaign, CampaignRecipient, Contact
        
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        if not campaign or not campaign.is_active:
            return {"status": "skipped"}
        
        # Get contacts matching filter
        filters = campaign.audience_filter or {}
        query = db.query(Contact)
        
        if filters.get("status"):
            query = query.filter(Contact.status == filters["status"])
        if filters.get("pipeline_stage"):
            query = query.filter(Contact.pipeline_stage == filters["pipeline_stage"])
        
        contacts = query.all()
        
        sent_count = 0
        for contact in contacts:
            # Check if already received
            existing = db.query(CampaignRecipient).filter(
                CampaignRecipient.campaign_id == campaign_id,
                CampaignRecipient.contact_id == contact.id
            ).first()
            
            if existing and existing.status != "bounced":
                continue
            
            # Create recipient record
            recipient = CampaignRecipient(
                campaign_id=campaign_id,
                contact_id=contact.id,
                status="sent",
                sent_at=datetime.utcnow()
            )
            db.add(recipient)
            
            # Send based on type
            if campaign.campaign_type in ["email", "mixed"] and contact.email:
                template = campaign.templates.get("email", {})
                email_service.send_email(
                    to_email=contact.email,
                    subject=template.get("subject", ""),
                    html_content=template.get("body", "")
                )
            
            sent_count += 1
        
        campaign.sent_count += sent_count
        db.commit()
        
        return {"status": "completed", "sent": sent_count}
    finally:
        db.close()


# Scheduled tasks (Celery Beat)

@celery_app.task
def daily_reminder_check():
    """Check for appointments needing reminders (runs daily)."""
    db = next(get_db_session())
    try:
        from .models.database import Appointment
        
        tomorrow = datetime.utcnow() + timedelta(days=1)
        tomorrow_start = tomorrow.replace(hour=0, minute=0, second=0)
        tomorrow_end = tomorrow.replace(hour=23, minute=59, second=59)
        
        appts = db.query(Appointment).filter(
            Appointment.start_time >= tomorrow_start,
            Appointment.start_time <= tomorrow_end,
            Appointment.reminder_sent == False,
            Appointment.status == "scheduled"
        ).all()
        
        for appt in appts:
            send_appointment_reminder.delay(appt.id)
        
        return {"reminders_sent": len(appts)}
    finally:
        db.close()


@celery_app.task
def weekly_nurture_check():
    """Process nurture campaigns (runs weekly)."""
    db = next(get_db_session())
    try:
        from .models.database import Campaign
        
        campaigns = db.query(Campaign).filter(
            Campaign.is_active == True,
            Campaign.sequence_type == "nurture"
        ).all()
        
        for campaign in campaigns:
            nurture_campaign_step.delay(campaign.id)
        
        return {"campaigns_processed": len(campaigns)}
    finally:
        db.close()
