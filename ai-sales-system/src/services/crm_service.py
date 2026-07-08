"""
CRM Service for contact and pipeline management
"""
from typing import List, Optional, Dict, Any
from datetime import datetime
from sqlalchemy.orm import Session

from ..models.database import (
    Contact,
    Interaction,
    Appointment,
    Task,
    LeadStatus,
    PipelineStage,
    ContactSource,
)
from .ai_service import ai_service


class CRMService:
    """Service for managing CRM contacts, interactions, and pipeline."""
    
    def __init__(self, db: Session):
        self.db = db
    
    # ========== Contact Management ==========
    
    def create_contact(self, contact_data: Dict[str, Any]) -> Contact:
        """Create a new contact/lead in the CRM."""
        
        # Check for existing contact by email
        if contact_data.get('email'):
            existing = self.db.query(Contact).filter(
                Contact.email == contact_data['email']
            ).first()
            if existing:
                return existing  # Return existing contact
        
        # Create new contact
        contact = Contact(
            first_name=contact_data.get('first_name', ''),
            last_name=contact_data.get('last_name', ''),
            email=contact_data.get('email'),
            phone=contact_data.get('phone'),
            company_name=contact_data.get('company_name'),
            job_title=contact_data.get('job_title'),
            budget=contact_data.get('budget'),
            timeline=contact_data.get('timeline'),
            goals=contact_data.get('goals'),
            needs=contact_data.get('needs'),
            source=ContactSource(contact_data.get('source', 'website_form')),
        )
        
        self.db.add(contact)
        self.db.commit()
        self.db.refresh(contact)
        
        # Run AI qualification
        self.qualify_contact(contact.id)
        
        # Create initial interaction record
        self.log_interaction(
            contact_id=contact.id,
            interaction_type='lead_capture',
            channel=contact.source.value,
            content=f"New lead captured from {contact.source.value}",
            direction='inbound'
        )
        
        return contact
    
    def get_contact(self, contact_id: int) -> Optional[Contact]:
        """Get a contact by ID."""
        return self.db.query(Contact).filter(Contact.id == contact_id).first()
    
    def update_contact(self, contact_id: int, updates: Dict[str, Any]) -> Optional[Contact]:
        """Update contact information."""
        contact = self.get_contact(contact_id)
        if not contact:
            return None
        
        for key, value in updates.items():
            if hasattr(contact, key):
                setattr(contact, key, value)
        
        self.db.commit()
        self.db.refresh(contact)
        return contact
    
    def search_contacts(
        self,
        query: Optional[str] = None,
        status: Optional[LeadStatus] = None,
        pipeline_stage: Optional[PipelineStage] = None,
        source: Optional[ContactSource] = None,
        limit: int = 50,
        offset: int = 0
    ) -> List[Contact]:
        """Search contacts with filters."""
        results = self.db.query(Contact)
        
        if query:
            results = results.filter(
                (Contact.first_name.ilike(f"%{query}%")) |
                (Contact.last_name.ilike(f"%{query}%")) |
                (Contact.email.ilike(f"%{query}%")) |
                (Contact.company_name.ilike(f"%{query}%"))
            )
        
        if status:
            results = results.filter(Contact.status == status)
        
        if pipeline_stage:
            results = results.filter(Contact.pipeline_stage == pipeline_stage)
        
        if source:
            results = results.filter(Contact.source == source)
        
        return results.order_by(Contact.created_at.desc()).offset(offset).limit(limit).all()
    
    # ========== AI Qualification ==========
    
    def qualify_contact(self, contact_id: int) -> Dict[str, Any]:
        """Run AI qualification on a contact."""
        contact = self.get_contact(contact_id)
        if not contact:
            raise ValueError(f"Contact {contact_id} not found")
        
        # Prepare lead data for AI
        lead_data = {
            'first_name': contact.first_name,
            'last_name': contact.last_name,
            'company_name': contact.company_name,
            'job_title': contact.job_title,
            'email': contact.email,
            'phone': contact.phone,
            'budget': contact.budget,
            'timeline': contact.timeline,
            'goals': contact.goals,
            'needs': contact.needs,
            'source': contact.source.value,
        }
        
        # Get AI analysis
        qualification_result = ai_service.qualify_lead(lead_data)
        
        # Update contact with AI results
        contact.lead_score = qualification_result.get('lead_score', 0)
        contact.qualification_data = qualification_result
        
        # Update status based on qualification
        qual_status = qualification_result.get('qualification_status', 'needs_nurturing')
        if qual_status == 'qualified':
            contact.status = LeadStatus.QUALIFIED
            contact.pipeline_stage = PipelineStage.QUALIFICATION
        elif qual_status == 'unqualified':
            contact.status = LeadStatus.UNQUALIFIED
        else:
            contact.status = LeadStatus.CONTACTED
        
        self.db.commit()
        
        return qualification_result
    
    # ========== Interaction Logging ==========
    
    def log_interaction(
        self,
        contact_id: int,
        interaction_type: str,
        content: str,
        channel: str = 'phone',
        direction: str = 'inbound',
        subject: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> Interaction:
        """Log an interaction with a contact."""
        
        # Generate AI summary if content is long
        summary = None
        if len(content) > 500:
            summary = ai_service.summarize_interaction(content)
        
        interaction = Interaction(
            contact_id=contact_id,
            interaction_type=interaction_type,
            channel=channel,
            direction=direction,
            subject=subject,
            content=content,
            summary=summary,
            metadata=metadata or {}
        )
        
        self.db.add(interaction)
        
        # Update last contacted timestamp
        contact = self.get_contact(contact_id)
        if contact:
            contact.last_contacted_at = datetime.utcnow()
        
        self.db.commit()
        self.db.refresh(interaction)
        
        return interaction
    
    # ========== Pipeline Management ==========
    
    def update_pipeline_stage(self, contact_id: int, stage: PipelineStage) -> Optional[Contact]:
        """Move a contact to a new pipeline stage."""
        contact = self.get_contact(contact_id)
        if not contact:
            return None
        
        contact.pipeline_stage = stage
        
        # Update status based on stage
        if stage == PipelineStage.WON:
            contact.status = LeadStatus.CONVERTED
        elif stage == PipelineStage.LOST:
            contact.status = LeadStatus.LOST
        
        self.db.commit()
        self.db.refresh(contact)
        
        return contact
    
    def get_pipeline_stats(self) -> Dict[str, Any]:
        """Get current pipeline statistics."""
        stats = {
            'total_contacts': self.db.query(Contact).count(),
            'by_stage': {},
            'by_status': {},
            'new_this_week': 0,
            'converted_this_month': 0,
        }
        
        # Count by stage
        for stage in PipelineStage:
            count = self.db.query(Contact).filter(Contact.pipeline_stage == stage).count()
            stats['by_stage'][stage.value] = count
        
        # Count by status
        for status in LeadStatus:
            count = self.db.query(Contact).filter(Contact.status == status).count()
            stats['by_status'][status.value] = count
        
        # New contacts this week
        from datetime import timedelta
        week_ago = datetime.utcnow() - timedelta(days=7)
        stats['new_this_week'] = self.db.query(Contact).filter(
            Contact.created_at >= week_ago
        ).count()
        
        # Converted this month
        month_ago = datetime.utcnow() - timedelta(days=30)
        stats['converted_this_month'] = self.db.query(Contact).filter(
            Contact.status == LeadStatus.CONVERTED,
            Contact.updated_at >= month_ago
        ).count()
        
        return stats
    
    # ========== Task Management ==========
    
    def create_task(
        self,
        contact_id: int,
        title: str,
        task_type: str,
        assigned_to: str,
        due_date: Optional[datetime] = None,
        priority: str = 'medium',
        description: Optional[str] = None
    ) -> Task:
        """Create a follow-up task."""
        
        task = Task(
            contact_id=contact_id,
            title=title,
            task_type=task_type,
            assigned_to=assigned_to,
            due_date=due_date,
            priority=priority,
            description=description
        )
        
        self.db.add(task)
        self.db.commit()
        self.db.refresh(task)
        
        return task
    
    def get_pending_tasks(self, assigned_to: Optional[str] = None) -> List[Task]:
        """Get pending tasks, optionally filtered by assignee."""
        query = self.db.query(Task).filter(Task.status == 'pending')
        
        if assigned_to:
            query = query.filter(Task.assigned_to == assigned_to)
        
        return query.order_by(Task.due_date.asc()).all()
    
    def complete_task(self, task_id: int) -> Optional[Task]:
        """Mark a task as completed."""
        task = self.db.query(Task).filter(Task.id == task_id).first()
        if task:
            task.status = 'completed'
            task.completed_at = datetime.utcnow()
            self.db.commit()
            self.db.refresh(task)
        return task


# Helper function to get CRM service instance
def get_crm_service(db: Session) -> CRMService:
    """Factory function to get CRM service instance."""
    return CRMService(db)
