"""
API Routes for AI Chat Assistant
"""
from typing import List, Optional, Dict, Any
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
import uuid

from ..utils.database import get_db_session
from ..services.ai_service import ai_service
from ..models.database import ChatSession, Contact


router = APIRouter()


class ChatMessage(BaseModel):
    message: str
    session_id: Optional[str] = None
    visitor_name: Optional[str] = None
    visitor_email: Optional[str] = None
    page_url: Optional[str] = None


class ChatResponse(BaseModel):
    response: str
    session_id: str
    suggested_actions: List[str]
    should_transfer_to_human: bool


@router.post("/message", response_model=ChatResponse)
async def send_chat_message(chat: ChatMessage, db: Session = Depends(get_db_session)):
    """
    Send a message to the AI chat assistant.
    """
    # Get or create session
    session_id = chat.session_id or str(uuid.uuid4())
    
    session = db.query(ChatSession).filter(ChatSession.session_id == session_id).first()
    
    if not session:
        session = ChatSession(
            session_id=session_id,
            visitor_name=chat.visitor_name,
            visitor_email=chat.visitor_email,
            page_url=chat.page_url,
            messages=[]
        )
        db.add(session)
    
    # Add user message to history
    if not session.messages:
        session.messages = []
    
    session.messages.append({
        "role": "user",
        "content": chat.message,
        "timestamp": datetime.utcnow().isoformat()
    })
    
    # Generate conversation history for AI
    conversation_history = [
        {"role": msg["role"], "content": msg["content"]}
        for msg in session.messages[-10:]
    ]
    
    # Get AI response
    ai_result = ai_service.generate_chat_response(
        message=chat.message,
        conversation_history=conversation_history
    )
    
    # Add AI response to history
    session.messages.append({
        "role": "assistant",
        "content": ai_result["response"],
        "timestamp": datetime.utcnow().isoformat()
    })
    
    # Update visitor info if provided
    if chat.visitor_email and not session.visitor_email:
        session.visitor_email = chat.visitor_email
    
    db.commit()
    db.refresh(session)
    
    return ChatResponse(
        response=ai_result["response"],
        session_id=session_id,
        suggested_actions=ai_result["suggested_actions"],
        should_transfer_to_human=ai_result["should_transfer_to_human"]
    )


@router.get("/session/{session_id}")
def get_chat_session(session_id: str, db: Session = Depends(get_db_session)):
    """Get chat session history."""
    session = db.query(ChatSession).filter(ChatSession.session_id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@router.post("/session/{session_id}/transfer")
def transfer_to_human(session_id: str, db: Session = Depends(get_db_session)):
    """Transfer chat session to human agent."""
    session = db.query(ChatSession).filter(ChatSession.session_id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    session.transferred_to_human = True
    session.status = "transferred"
    db.commit()
    
    # TODO: Notify team members
    
    return {"status": "transferred", "session_id": session_id}
