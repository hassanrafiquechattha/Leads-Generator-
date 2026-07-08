"""
API Routes for AI Voice Assistant (Twilio Integration)
"""
from typing import Optional, Dict, Any
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Request, Form
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from ..utils.database import get_db_session
from ..services.ai_service import ai_service
from ..services.communication_service import voice_service, sms_service
from ..models.database import VoiceCall, Contact, Appointment


router = APIRouter()


@router.post("/call/initiate")
def initiate_outbound_call(
    contact_id: int,
    purpose: str = "qualification",
    db: Session = Depends(get_db_session)
):
    """
    Initiate an outbound call to a contact.
    """
    contact = db.query(Contact).filter(Contact.id == contact_id).first()
    if not contact or not contact.phone:
        raise HTTPException(status_code=404, detail="Contact not found or no phone number")
    
    # Generate call script using AI
    contact_data = {
        "first_name": contact.first_name,
        "last_name": contact.last_name,
        "company_name": contact.company_name,
        "source": contact.source.value,
        "notes": contact.notes or ""
    }
    
    script = ai_service.generate_voice_call_script(contact_data, purpose)
    
    # Store script in session/cache for use during call
    # For now, we'll pass it via TwiML
    
    # Make the call
    result = voice_service.make_outbound_call(
        to_number=contact.phone,
        twiml_url=None  # Will use default webhook
    )
    
    # Log the call
    call_record = VoiceCall(
        call_sid=result.get("call_sid", ""),
        contact_id=contact_id,
        direction="outbound",
        from_number=voice_service.from_number,
        to_number=contact.phone,
        status="queued",
        call_purpose=purpose
    )
    
    db.add(call_record)
    db.commit()
    
    return {
        "status": "call_initiated",
        "call_sid": result.get("call_sid"),
        "contact_id": contact_id
    }


@router.post("/twiml", response_class=PlainTextResponse)
async def handle_twiml(request: Request, db: Session = Depends(get_db_session)):
    """
    Handle Twilio webhook for call control (TwiML).
    """
    form_data = await request.form()
    call_sid = form_data.get("CallSid")
    call_status = form_data.get("CallStatus")
    digits = form_data.get("Digits")
    
    # Get or create call record
    call_record = db.query(VoiceCall).filter(VoiceCall.call_sid == call_sid).first()
    
    # Generate AI response based on conversation state
    # This is simplified - real implementation would maintain conversation state
    
    greeting = "Hello! Thank you for your interest in our services. I'm calling to learn more about your needs and see how we can help."
    
    twiml = voice_service.generate_twiml_response(
        message=greeting,
        gather_input=True
    )
    
    return twiml


@router.post("/status")
async def handle_call_status(request: Request, db: Session = Depends(get_db_session)):
    """
    Handle Twilio call status callbacks.
    """
    form_data = await request.form()
    call_sid = form_data.get("CallSid")
    call_status = form_data.get("CallStatus")
    duration = form_data.get("CallDuration", "0")
    recording_url = form_data.get("RecordingUrl")
    
    # Update call record
    call_record = db.query(VoiceCall).filter(VoiceCall.call_sid == call_sid).first()
    
    if call_record:
        call_record.status = call_status
        call_record.duration = int(duration) if duration else 0
        if recording_url:
            call_record.recording_url = recording_url
        
        if call_status == "completed":
            call_record.completed_at = datetime.utcnow()
        
        db.commit()
    
    return {"status": "ok"}


@router.post("/{call_sid}/transfer")
def transfer_call_to_human(call_sid: str, db: Session = Depends(get_db_session)):
    """
    Transfer an active call to a human representative.
    """
    call_record = db.query(VoiceCall).filter(VoiceCall.call_sid == call_sid).first()
    if not call_record:
        raise HTTPException(status_code=404, detail="Call not found")
    
    call_record.transferred_to_human = True
    db.commit()
    
    # In production, this would use Twilio's transfer functionality
    # to connect the caller to a human agent
    
    return {"status": "transfer_initiated", "call_sid": call_sid}


@router.get("/{call_sid}")
def get_call_details(call_sid: str, db: Session = Depends(get_db_session)):
    """Get details of a specific call."""
    call_record = db.query(VoiceCall).filter(VoiceCall.call_sid == call_sid).first()
    if not call_record:
        raise HTTPException(status_code=404, detail="Call not found")
    return call_record
