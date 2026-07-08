"""
API Routes for Dashboard & Reporting
"""
from typing import Dict, Any, List
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func

from ..utils.database import get_db_session
from ..models.database import (
    Contact, Appointment, Interaction, VoiceCall,
    LeadStatus, PipelineStage, Task, Campaign
)


router = APIRouter()


@router.get("/overview")
def get_dashboard_overview(db: Session = Depends(get_db_session)):
    """Get overall dashboard metrics."""
    now = datetime.utcnow()
    week_ago = now - timedelta(days=7)
    month_ago = now - timedelta(days=30)
    
    # Total counts
    total_contacts = db.query(Contact).count()
    total_appointments = db.query(Appointment).count()
    total_calls = db.query(VoiceCall).count()
    
    # This week
    new_leads_week = db.query(Contact).filter(Contact.created_at >= week_ago).count()
    appointments_week = db.query(Appointment).filter(
        Appointment.start_time >= week_ago
    ).count()
    
    # This month
    new_leads_month = db.query(Contact).filter(Contact.created_at >= month_ago).count()
    converted_month = db.query(Contact).filter(
        Contact.status == LeadStatus.CONVERTED,
        Contact.updated_at >= month_ago
    ).count()
    
    # Pipeline distribution
    pipeline_dist = {}
    for stage in PipelineStage:
        count = db.query(Contact).filter(Contact.pipeline_stage == stage).count()
        pipeline_dist[stage.value] = count
    
    return {
        "totals": {
            "contacts": total_contacts,
            "appointments": total_appointments,
            "calls": total_calls
        },
        "this_week": {
            "new_leads": new_leads_week,
            "appointments": appointments_week
        },
        "this_month": {
            "new_leads": new_leads_month,
            "converted": converted_month
        },
        "pipeline": pipeline_dist
    }


@router.get("/leads/metrics")
def get_lead_metrics(
    days: int = Query(30, ge=1, le=365),
    db: Session = Depends(get_db_session)
):
    """Get lead generation metrics over time."""
    start_date = datetime.utcnow() - timedelta(days=days)
    
    # Leads by source
    leads_by_source = db.query(
        Contact.source, func.count(Contact.id)
    ).filter(
        Contact.created_at >= start_date
    ).group_by(Contact.source).all()
    
    # Conversion rate
    total_leads = db.query(Contact).filter(
        Contact.created_at >= start_date
    ).count()
    
    converted = db.query(Contact).filter(
        Contact.created_at >= start_date,
        Contact.status == LeadStatus.CONVERTED
    ).count()
    
    conversion_rate = (converted / total_leads * 100) if total_leads > 0 else 0
    
    # Average lead score
    avg_score = db.query(func.avg(Contact.lead_score)).filter(
        Contact.created_at >= start_date
    ).scalar() or 0
    
    return {
        "period_days": days,
        "total_leads": total_leads,
        "converted": converted,
        "conversion_rate": round(conversion_rate, 2),
        "average_lead_score": round(avg_score, 2),
        "by_source": {src.value: cnt for src, cnt in leads_by_source}
    }


@router.get("/appointments/metrics")
def get_appointment_metrics(
    days: int = Query(30, ge=1, le=365),
    db: Session = Depends(get_db_session)
):
    """Get appointment booking metrics."""
    start_date = datetime.utcnow() - timedelta(days=days)
    
    total_appointments = db.query(Appointment).filter(
        Appointment.start_time >= start_date
    ).count()
    
    # By status
    by_status = db.query(
        Appointment.status, func.count(Appointment.id)
    ).filter(
        Appointment.start_time >= start_date
    ).group_by(Appointment.status).all()
    
    # Show rate
    completed = sum(cnt for status, cnt in by_status if status == "completed")
    show_rate = (completed / total_appointments * 100) if total_appointments > 0 else 0
    
    return {
        "period_days": days,
        "total_appointments": total_appointments,
        "show_rate": round(show_rate, 2),
        "by_status": {status: cnt for status, cnt in by_status}
    }


@router.get("/calls/metrics")
def get_call_metrics(
    days: int = Query(30, ge=1, le=365),
    db: Session = Depends(get_db_session)
):
    """Get voice call metrics."""
    start_date = datetime.utcnow() - timedelta(days=days)
    
    total_calls = db.query(VoiceCall).filter(
        VoiceCall.started_at >= start_date
    ).count()
    
    # Completed calls
    completed = db.query(VoiceCall).filter(
        VoiceCall.started_at >= start_date,
        VoiceCall.status == "completed"
    ).count()
    
    # Appointments booked from calls
    appts_booked = db.query(VoiceCall).filter(
        VoiceCall.started_at >= start_date,
        VoiceCall.appointment_booked == True
    ).count()
    
    # Average duration
    avg_duration = db.query(func.avg(VoiceCall.duration)).filter(
        VoiceCall.started_at >= start_date
    ).scalar() or 0
    
    return {
        "period_days": days,
        "total_calls": total_calls,
        "completed_calls": completed,
        "appointments_booked": appts_booked,
        "avg_duration_seconds": round(avg_duration, 2) if avg_duration else 0
    }


@router.get("/campaigns/metrics")
def get_campaign_metrics(db: Session = Depends(get_db_session)):
    """Get campaign performance metrics."""
    campaigns = db.query(Campaign).all()
    
    total_sent = sum(c.sent_count for c in campaigns)
    total_opened = sum(c.opened_count for c in campaigns)
    total_replied = sum(c.replied_count for c in campaigns)
    
    open_rate = (total_opened / total_sent * 100) if total_sent > 0 else 0
    reply_rate = (total_replied / total_sent * 100) if total_sent > 0 else 0
    
    return {
        "total_campaigns": len(campaigns),
        "total_sent": total_sent,
        "open_rate": round(open_rate, 2),
        "reply_rate": round(reply_rate, 2)
    }


@router.get("/team/tasks")
def get_team_tasks(db: Session = Depends(get_db_session)):
    """Get team task overview."""
    pending = db.query(Task).filter(Task.status == "pending").count()
    overdue = db.query(Task).filter(
        Task.status == "pending",
        Task.due_date < datetime.utcnow()
    ).count()
    
    return {
        "pending_tasks": pending,
        "overdue_tasks": overdue
    }


@router.get("/kpis/monthly")
def get_monthly_kpis(db: Session = Depends(get_db_session)):
    """Get monthly KPI summary."""
    now = datetime.utcnow()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    
    # New leads this month
    new_leads = db.query(Contact).filter(
        Contact.created_at >= month_start
    ).count()
    
    # Conversions this month
    conversions = db.query(Contact).filter(
        Contact.status == LeadStatus.CONVERTED,
        Contact.updated_at >= month_start
    ).count()
    
    # Appointments this month
    appointments = db.query(Appointment).filter(
        Appointment.start_time >= month_start
    ).count()
    
    # Calls this month
    calls = db.query(VoiceCall).filter(
        VoiceCall.started_at >= month_start
    ).count()
    
    return {
        "month": month_start.strftime("%Y-%m"),
        "new_leads": new_leads,
        "conversions": conversions,
        "appointments": appointments,
        "calls": calls,
        "lead_to_conversion_rate": round((conversions/new_leads*100) if new_leads else 0, 2)
    }
