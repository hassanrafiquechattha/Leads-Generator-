"""
API Routes for Contact/Lead Management
"""
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr

from ..utils.database import get_db_session
from ..services.crm_service import CRMService, get_crm_service
from ..models.database import Contact, LeadStatus, PipelineStage, ContactSource


router = APIRouter()


# ========== Pydantic Schemas ==========

class ContactCreate(BaseModel):
    first_name: str
    last_name: str
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    company_name: Optional[str] = None
    job_title: Optional[str] = None
    budget: Optional[float] = None
    timeline: Optional[str] = None
    goals: Optional[str] = None
    needs: Optional[str] = None
    source: str = "website_form"


class ContactUpdate(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    phone: Optional[str] = None
    company_name: Optional[str] = None
    job_title: Optional[str] = None
    budget: Optional[float] = None
    timeline: Optional[str] = None
    goals: Optional[str] = None
    needs: Optional[str] = None
    status: Optional[str] = None
    pipeline_stage: Optional[str] = None
    notes: Optional[str] = None


class ContactResponse(BaseModel):
    id: int
    first_name: str
    last_name: str
    email: Optional[str]
    phone: Optional[str]
    company_name: Optional[str]
    job_title: Optional[str]
    status: str
    pipeline_stage: str
    lead_score: int
    source: str
    created_at: str
    
    class Config:
        from_attributes = True


# ========== Routes ==========

@router.post("/", response_model=ContactResponse)
def create_contact(contact: ContactCreate, db: Session = Depends(get_db_session)):
    """
    Create a new contact/lead.
    
    This endpoint is called when:
    - A website form is submitted
    - A chat captures lead info
    - Facebook/Instagram lead is synced
    """
    crm = get_crm_service(db)
    
    contact_data = contact.model_dump()
    new_contact = crm.create_contact(contact_data)
    
    return new_contact


@router.get("/", response_model=List[ContactResponse])
def search_contacts(
    q: Optional[str] = Query(None, description="Search query"),
    status: Optional[str] = Query(None),
    pipeline_stage: Optional[str] = Query(None),
    source: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db_session)
):
    """
    Search and filter contacts.
    """
    crm = get_crm_service(db)
    
    # Convert string enums if provided
    status_enum = LeadStatus(status) if status else None
    stage_enum = PipelineStage(pipeline_stage) if pipeline_stage else None
    source_enum = ContactSource(source) if source else None
    
    contacts = crm.search_contacts(
        query=q,
        status=status_enum,
        pipeline_stage=stage_enum,
        source=source_enum,
        limit=limit,
        offset=offset
    )
    
    return contacts


@router.get("/{contact_id}", response_model=ContactResponse)
def get_contact(contact_id: int, db: Session = Depends(get_db_session)):
    """
    Get a specific contact by ID.
    """
    crm = get_crm_service(db)
    contact = crm.get_contact(contact_id)
    
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    
    return contact


@router.put("/{contact_id}", response_model=ContactResponse)
def update_contact(
    contact_id: int,
    updates: ContactUpdate,
    db: Session = Depends(get_db_session)
):
    """
    Update contact information.
    """
    crm = get_crm_service(db)
    
    contact = crm.update_contact(contact_id, updates.model_dump(exclude_unset=True))
    
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    
    return contact


@router.post("/{contact_id}/qualify")
def qualify_contact(contact_id: int, db: Session = Depends(get_db_session)):
    """
    Run AI qualification on a contact.
    """
    crm = get_crm_service(db)
    
    contact = crm.get_contact(contact_id)
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    
    result = crm.qualify_contact(contact_id)
    
    return {
        "contact_id": contact_id,
        "qualification": result
    }


@router.put("/{contact_id}/pipeline")
def update_contact_pipeline(
    contact_id: int,
    stage: str,
    db: Session = Depends(get_db_session)
):
    """
    Move a contact to a new pipeline stage.
    """
    crm = get_crm_service(db)
    
    try:
        stage_enum = PipelineStage(stage)
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid stage. Must be one of: {[s.value for s in PipelineStage]}"
        )
    
    contact = crm.update_pipeline_stage(contact_id, stage_enum)
    
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    
    return contact


@router.get("/stats/pipeline")
def get_pipeline_stats(db: Session = Depends(get_db_session)):
    """
    Get current pipeline statistics.
    """
    crm = get_crm_service(db)
    return crm.get_pipeline_stats()
