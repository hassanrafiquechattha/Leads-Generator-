"""
API Routes for Email/SMS Campaigns
"""
from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from ..utils.database import get_db_session
from ..services.communication_service import email_service, sms_service
from ..models.database import Campaign, CampaignRecipient, Contact


router = APIRouter()


class CampaignCreate(BaseModel):
    name: str
    campaign_type: str = "email"
    sequence_type: str = "nurture"
    templates: dict = {}
    audience_filter: dict = {}


@router.post("/", response_model=dict)
def create_campaign(campaign_data: CampaignCreate, db: Session = Depends(get_db_session)):
    """Create a new email/SMS campaign."""
    campaign = Campaign(
        name=campaign_data.name,
        campaign_type=campaign_data.campaign_type,
        sequence_type=campaign_data.sequence_type,
        templates=campaign_data.templates,
        audience_filter=campaign_data.audience_filter
    )
    
    db.add(campaign)
    db.commit()
    db.refresh(campaign)
    
    return {"status": "created", "campaign_id": campaign.id}


@router.get("/")
def list_campaigns(db: Session = Depends(get_db_session)):
    """List all campaigns."""
    campaigns = db.query(Campaign).all()
    return campaigns


@router.post("/{campaign_id}/send")
def send_campaign_step(campaign_id: int, db: Session = Depends(get_db_session)):
    """Send the next step of a campaign to recipients."""
    campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    
    # Get contacts matching audience filter
    query = db.query(Contact)
    filters = campaign.audience_filter or {}
    
    if filters.get("status"):
        query = query.filter(Contact.status == filters["status"])
    if filters.get("pipeline_stage"):
        query = query.filter(Contact.pipeline_stage == filters["pipeline_stage"])
    
    contacts = query.all()
    
    sent_count = 0
    for contact in contacts:
        # Check if already received this campaign
        existing = db.query(CampaignRecipient).filter(
            CampaignRecipient.campaign_id == campaign_id,
            CampaignRecipient.contact_id == contact.id
        ).first()
        
        if existing:
            continue
        
        # Create recipient record
        recipient = CampaignRecipient(
            campaign_id=campaign_id,
            contact_id=contact.id,
            status="sent",
            sent_at=datetime.utcnow()
        )
        db.add(recipient)
        
        # Send message based on campaign type
        if campaign.campaign_type in ["email", "mixed"]:
            template = campaign.templates.get("email", {})
            if contact.email:
                email_service.send_email(
                    to_email=contact.email,
                    subject=template.get("subject", ""),
                    html_content=template.get("body", "")
                )
        
        if campaign.campaign_type in ["sms", "mixed"]:
            template = campaign.templates.get("sms", {})
            if contact.phone:
                sms_service.send_sms(
                    to_number=contact.phone,
                    body=template.get("message", "")
                )
        
        sent_count += 1
    
    campaign.sent_count += sent_count
    db.commit()
    
    return {"status": "sent", "count": sent_count}


@router.post("/follow-up/auto")
def trigger_follow_up_campaigns(contact_id: int, db: Session = Depends(get_db_session)):
    """Trigger automated follow-up campaigns for a contact."""
    contact = db.query(Contact).filter(Contact.id == contact_id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    
    # Find active follow-up campaigns
    campaigns = db.query(Campaign).filter(
        Campaign.sequence_type == "follow_up",
        Campaign.is_active == True
    ).all()
    
    triggered = []
    for campaign in campaigns:
        # Check if contact matches criteria
        # Add logic here based on your follow-up rules
        pass
    
    return {"triggered": triggered}
