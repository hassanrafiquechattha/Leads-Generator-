"""
API Routes for Interaction Management
"""
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from ..utils.database import get_db_session
from ..models.database import Interaction


router = APIRouter()


class InteractionResponse(BaseModel):
    id: int
    contact_id: int
    interaction_type: str
    channel: str
    direction: str
    subject: Optional[str]
    summary: Optional[str]
    created_at: str
    
    class Config:
        from_attributes = True


@router.get("/contact/{contact_id}", response_model=List[InteractionResponse])
def get_contact_interactions(contact_id: int, db: Session = Depends(get_db_session)):
    """Get all interactions for a contact."""
    interactions = db.query(Interaction).filter(
        Interaction.contact_id == contact_id
    ).order_by(Interaction.created_at.desc()).all()
    
    return interactions


@router.get("/{interaction_id}")
def get_interaction(interaction_id: int, db: Session = Depends(get_db_session)):
    """Get specific interaction details."""
    interaction = db.query(Interaction).filter(Interaction.id == interaction_id).first()
    if not interaction:
        raise HTTPException(status_code=404, detail="Interaction not found")
    return interaction
