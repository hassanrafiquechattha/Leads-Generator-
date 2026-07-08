"""
API Routes for Webhooks (Website, Facebook, Instagram Integration)
"""
import hmac
import hashlib
import json
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Request, Header
from sqlalchemy.orm import Session

from ..utils.database import get_db_session
from ..services.crm_service import CRMService, get_crm_service
from ..config.settings import settings


router = APIRouter()


def verify_webhook_signature(payload: str, signature: str, secret: str) -> bool:
    """Verify webhook signature for security."""
    expected_signature = hmac.new(
        secret.encode(),
        payload.encode(),
        hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(signature, expected_signature)


@router.post("/website/lead")
async def website_lead_webhook(
    request: Request,
    x_webhook_signature: Optional[str] = Header(None),
    db: Session = Depends(get_db_session)
):
    """
    Webhook endpoint for lead capture from custom website forms.
    
    Your website should POST to this endpoint when a form is submitted.
    """
    body = await request.body()
    payload = body.decode()
    
    # Verify signature if provided
    if x_webhook_signature and settings.WEBHOOK_SECRET:
        if not verify_webhook_signature(payload, x_webhook_signature, settings.WEBHOOK_SECRET):
            raise HTTPException(status_code=401, detail="Invalid signature")
    
    data = json.loads(payload)
    
    crm = get_crm_service(db)
    
    # Map website form data to contact format
    contact_data = {
        "first_name": data.get("firstName", data.get("first_name", "")),
        "last_name": data.get("lastName", data.get("last_name", "")),
        "email": data.get("email"),
        "phone": data.get("phone", data.get("phoneNumber", "")),
        "company_name": data.get("company", data.get("companyName", "")),
        "job_title": data.get("jobTitle", data.get("title", "")),
        "budget": data.get("budget"),
        "timeline": data.get("timeline"),
        "goals": data.get("goals", data.get("message", "")),
        "needs": data.get("needs", ""),
        "source": "website_form"
    }
    
    contact = crm.create_contact(contact_data)
    
    return {
        "status": "success",
        "contact_id": contact.id,
        "message": "Lead captured successfully"
    }


@router.post("/facebook/lead")
async def facebook_lead_webhook(request: Request, db: Session = Depends(get_db_session)):
    """
    Webhook for Facebook Lead Ads.
    
    Configure this URL in your Facebook App's Webhooks settings.
    """
    # Facebook sends a verification challenge first
    params = request.query_params
    
    if params.get("hub.mode") == "subscribe":
        # Verify the subscription
        hub_verify_token = params.get("hub.verify_token")
        hub_challenge = params.get("hub.challenge")
        
        if hub_verify_token == settings.FACEBOOK_APP_SECRET:
            return int(hub_challenge) if hub_challenge.isdigit() else hub_challenge
        else:
            raise HTTPException(status_code=403, detail="Verification failed")
    
    # Process lead data
    body = await request.body()
    data = json.loads(body.decode())
    
    # Extract lead information from Facebook format
    entry = data.get("entry", [{}])[0]
    changes = entry.get("changes", [{}])[0]
    value = changes.get("value", {})
    lead_data = value.get("leadgen_data", {})
    forms = lead_data.get("form_id")
    
    # Parse field data
    fields = {}
    for field in lead_data.get("field_data", []):
        name = field.get("name")
        values = field.get("values", [])
        if values:
            fields[name] = values[0]
    
    crm = get_crm_service(db)
    
    contact_data = {
        "first_name": fields.get("full_name", "").split()[0] if fields.get("full_name") else "",
        "last_name": fields.get("full_name", "").split()[-1] if fields.get("full_name") and len(fields.get("full_name", "").split()) > 1 else "",
        "email": fields.get("email"),
        "phone": fields.get("phone"),
        "source": "facebook"
    }
    
    contact = crm.create_contact(contact_data)
    
    return {"status": "success", "contact_id": contact.id}


@router.post("/instagram/lead")
async def instagram_lead_webhook(request: Request, db: Session = Depends(get_db_session)):
    """
    Webhook for Instagram lead generation.
    """
    body = await request.body()
    data = json.loads(body.decode())
    
    # Similar processing to Facebook (both use Meta's infrastructure)
    # Implementation depends on your specific Instagram integration
    
    return {"status": "received"}


@router.post("/chat/capture")
async def chat_lead_capture(request: Request, db: Session = Depends(get_db_session)):
    """
    Capture lead information from chat widget.
    """
    body = await request.body()
    data = json.loads(body.decode())
    
    crm = get_crm_service(db)
    
    contact_data = {
        "first_name": data.get("name", ""),
        "email": data.get("email"),
        "phone": data.get("phone"),
        "source": "chat_widget"
    }
    
    contact = crm.create_contact(contact_data)
    
    return {"status": "success", "contact_id": contact.id}


@router.get("/facebook/verify")
async def verify_facebook_webhook(
    hub_mode: str,
    hub_verify_token: str,
    hub_challenge: str
):
    """
    Facebook webhook verification endpoint.
    """
    if hub_mode == "subscribe" and hub_verify_token == settings.FACEBOOK_APP_SECRET:
        return int(hub_challenge) if hub_challenge.isdigit() else hub_challenge
    raise HTTPException(status_code=403, detail="Verification failed")
