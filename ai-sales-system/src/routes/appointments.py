"""
API Routes for Appointment Management
"""
from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from pydantic import BaseModel

from ..utils.database import get_db_session
from ..services.crm_service import CRMService, get_crm_service
from ..services.communication_service import sms_service, calendar_service
from ..models.database import Appointment


router = APIRouter()


class AppointmentCreate(BaseModel):
    contact_id: int
    title: str
    start_time: datetime
    end_time: datetime
    appointment_type: str = "consultation"
    location_type: str = "phone"
    location_details: Optional[str] = None
    timezone: str = "UTC"


class AppointmentResponse(BaseModel):
    id: int
    contact_id: int
    title: str
    start_time: datetime
    end_time: datetime
    status: str
    appointment_type: str
    location_type: str
    location_details: Optional[str]
    confirmation_sent: bool
    
    class Config:
        from_attributes = True


@router.post("/", response_model=AppointmentResponse)
def create_appointment(
    appointment: AppointmentCreate,
    db: Session = Depends(get_db_session)
):
    """
    Create a new appointment.
    """
    appt = Appointment(
        contact_id=appointment.contact_id,
        title=appointment.title,
        start_time=appointment.start_time,
        end_time=appointment.end_time,
        appointment_type=appointment.appointment_type,
        location_type=appointment.location_type,
        location_details=appointment.location_details,
        timezone=appointment.timezone,
    )
    
    db.add(appt)
    db.commit()
    db.refresh(appt)
    
    return appt


@router.get("/{appt_id}", response_model=AppointmentResponse)
def get_appointment(appt_id: int, db: Session = Depends(get_db_session)):
    """Get appointment by ID."""
    appt = db.query(Appointment).filter(Appointment.id == appt_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    return appt


@router.post("/{appt_id}/confirm")
def confirm_appointment(appt_id: int, db: Session = Depends(get_db_session)):
    """Confirm an appointment and send confirmation SMS."""
    appt = db.query(Appointment).filter(Appointment.id == appt_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    
    appt.status = "confirmed"
    appt.confirmation_sent = True
    
    # Send SMS confirmation
    contact = db.query(Contact).filter(Contact.id == appt.contact_id).first()
    if contact and contact.phone:
        sms_service.send_appointment_reminder(
            to_number=contact.phone,
            contact_name=contact.first_name,
            appointment_time=appt.start_time,
            appointment_type=appt.appointment_type
        )
    
    db.commit()
    return {"status": "confirmed", "appointment_id": appt_id}


@router.post("/{appt_id}/reminder")
def send_reminder(appt_id: int, db: Session = Depends(get_db_session)):
    """Send appointment reminder."""
    appt = db.query(Appointment).filter(Appointment.id == appt_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    
    contact = db.query(Contact).filter(Contact.id == appt.contact_id).first()
    if contact and contact.phone:
        result = sms_service.send_appointment_reminder(
            to_number=contact.phone,
            contact_name=contact.first_name,
            appointment_time=appt.start_time,
            appointment_type=appt.appointment_type
        )
        appt.reminder_sent = True
        db.commit()
        return result
    
    return {"status": "no_phone"}
