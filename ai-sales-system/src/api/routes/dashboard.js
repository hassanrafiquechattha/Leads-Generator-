import express from 'express';
import pool from '../services/database.js';

const router = express.Router();

/**
 * GET /api/v1/dashboard/metrics
 * Get overall dashboard metrics
 */
router.get('/metrics', async (req, res, next) => {
  try {
    const { date_from, date_to } = req.query;
    
    const dateFilter = date_from && date_to 
      ? `WHERE metric_date BETWEEN '${date_from}' AND '${date_to}'`
      : `WHERE metric_date >= CURRENT_DATE - INTERVAL '30 days'`;

    // Aggregate metrics
    const metricsQuery = `
      SELECT 
        SUM(new_leads) as total_new_leads,
        SUM(qualified_leads) as total_qualified_leads,
        SUM(appointments_booked) as total_appointments_booked,
        SUM(appointments_completed) as total_appointments_completed,
        SUM(deals_created) as total_deals_created,
        SUM(deals_won) as total_deals_won,
        SUM(deals_lost) as total_deals_lost,
        SUM(total_revenue) as total_revenue,
        AVG(avg_response_time) as avg_response_time
      FROM daily_metrics
      ${dateFilter}
    `;

    const metricsResult = await pool.query(metricsQuery);
    const metrics = metricsResult.rows[0];

    // Current pipeline stats
    const pipelineQuery = `
      SELECT 
        ps.name as stage_name,
        COUNT(d.id) as deal_count,
        SUM(d.value) as total_value
      FROM deals d
      JOIN pipeline_stages ps ON d.stage_id = ps.id
      WHERE d.is_won = false AND d.is_lost = false
      GROUP BY ps.id, ps.name, ps.order_index
      ORDER BY ps.order_index
    `;

    const pipelineResult = await pool.query(pipelineQuery);

    // Conversion rates
    const conversionQuery = `
      SELECT 
        COUNT(CASE WHEN status = 'new' THEN 1 END) as new_count,
        COUNT(CASE WHEN status = 'qualified' THEN 1 END) as qualified_count,
        COUNT(CASE WHEN status = 'won' THEN 1 END) as won_count,
        COUNT(*) as total_count
      FROM contacts
      WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
    `;

    const conversionResult = await pool.query(conversionQuery);
    const conversion = conversionResult.rows[0];

    res.json({
      success: true,
      metrics: {
        totals: metrics,
        pipeline: pipelineResult.rows,
        conversion_rates: {
          lead_to_qualified: conversion.qualified_count / (conversion.total_count || 1) * 100,
          lead_to_won: conversion.won_count / (conversion.total_count || 1) * 100,
          qualified_to_won: conversion.won_count / (conversion.qualified_count || 1) * 100
        }
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/dashboard/pipeline
 * Get sales pipeline visualization data
 */
router.get('/pipeline', async (req, res, next) => {
  try {
    const query = `
      SELECT 
        ps.id as stage_id,
        ps.name as stage_name,
        ps.order_index,
        COUNT(d.id) as deal_count,
        COALESCE(SUM(d.value), 0) as total_value,
        COALESCE(AVG(d.value), 0) as avg_deal_value,
        COALESCE(AVG(d.probability), 0) as avg_probability
      FROM pipeline_stages ps
      LEFT JOIN deals d ON ps.id = d.stage_id AND d.is_won = false AND d.is_lost = false
      WHERE ps.is_active = true
      GROUP BY ps.id, ps.name, ps.order_index
      ORDER BY ps.order_index
    `;

    const result = await pool.query(query);

    res.json({
      success: true,
      stages: result.rows
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/dashboard/leads
 * Get lead analytics
 */
router.get('/leads', async (req, res, next) => {
  try {
    const { date_from, date_to } = req.query;
    
    const dateFilter = date_from && date_to
      ? `AND created_at BETWEEN '${date_from}' AND '${date_to}'`
      : `AND created_at >= CURRENT_DATE - INTERVAL '30 days'`;

    // Leads by source
    const sourceQuery = `
      SELECT 
        source,
        COUNT(*) as count,
        COUNT(CASE WHEN status = 'qualified' THEN 1 END) as qualified_count,
        COUNT(CASE WHEN status = 'won' THEN 1 END) as won_count,
        AVG(lead_score) as avg_score
      FROM contacts
      WHERE 1=1 ${dateFilter}
      GROUP BY source
      ORDER BY count DESC
    `;

    const sourceResult = await pool.query(sourceQuery);

    // Leads trend (daily)
    const trendQuery = `
      SELECT 
        DATE(created_at) as date,
        COUNT(*) as count
      FROM contacts
      WHERE created_at >= CURRENT_DATE - INTERVAL '30 days' ${dateFilter}
      GROUP BY DATE(created_at)
      ORDER BY date
    `;

    const trendResult = await pool.query(trendQuery);

    res.json({
      success: true,
      by_source: sourceResult.rows,
      trend: trendResult.rows
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/dashboard/appointments
 * Get appointment analytics
 */
router.get('/appointments', async (req, res, next) => {
  try {
    const { date_from, date_to } = req.query;
    
    const dateFilter = date_from && date_to
      ? `AND start_time BETWEEN '${date_from}' AND '${date_to}'`
      : `AND start_time >= CURRENT_DATE - INTERVAL '30 days'`;

    // Appointment stats by status
    const statusQuery = `
      SELECT 
        status,
        COUNT(*) as count
      FROM appointments
      WHERE 1=1 ${dateFilter}
      GROUP BY status
    `;

    const statusResult = await pool.query(statusQuery);

    // No-show rate
    const noShowQuery = `
      SELECT 
        COUNT(CASE WHEN status = 'no_show' THEN 1 END) as no_show_count,
        COUNT(CASE WHEN status IN ('completed', 'no_show') THEN 1 END) as total_held,
        COUNT(*) as total_booked
      FROM appointments
      WHERE start_time < NOW() ${dateFilter}
    `;

    const noShowResult = await pool.query(noShowQuery);
    const noShowData = noShowResult.rows[0];

    // Booking trend
    const bookingTrendQuery = `
      SELECT 
        DATE(start_time) as date,
        COUNT(*) as booked,
        COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed,
        COUNT(CASE WHEN status = 'no_show' THEN 1 END) as no_shows
      FROM appointments
      WHERE start_time >= CURRENT_DATE - INTERVAL '30 days' ${dateFilter}
      GROUP BY DATE(start_time)
      ORDER BY date
    `;

    const bookingTrendResult = await pool.query(bookingTrendQuery);

    res.json({
      success: true,
      by_status: statusResult.rows,
      no_show_rate: noShowData.no_show_count / (noShowData.total_held || 1) * 100,
      booking_trend: bookingTrendResult.rows
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/dashboard/team-performance
 * Get team member performance metrics
 */
router.get('/team-performance', async (req, res, next) => {
  try {
    const query = `
      SELECT 
        u.id as user_id,
        u.first_name,
        u.last_name,
        COUNT(DISTINCT d.id) as deals_handled,
        COUNT(DISTINCT CASE WHEN d.is_won THEN d.id END) as deals_won,
        COALESCE(SUM(CASE WHEN d.is_won THEN d.value ELSE 0 END), 0) as total_revenue,
        COUNT(DISTINCT a.id) as appointments_held,
        COUNT(DISTINCT c.id) as contacts_assigned,
        COUNT(DISTINCT CASE WHEN c.status = 'qualified' THEN c.id END) as qualified_leads
      FROM users u
      LEFT JOIN deals d ON u.id = d.assigned_to
      LEFT JOIN contacts c ON u.id = c.assigned_to
      LEFT JOIN appointments a ON u.id = a.scheduled_with AND a.status = 'completed'
      WHERE u.is_active = true
      GROUP BY u.id, u.first_name, u.last_name
      ORDER BY total_revenue DESC
    `;

    const result = await pool.query(query);

    res.json({
      success: true,
      team: result.rows
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/dashboard/kpis
 * Get KPI tracking data
 */
router.get('/kpis', async (req, res, next) => {
  try {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    // Get targets
    const targetsQuery = `
      SELECT * FROM monthly_kpi_targets
      WHERE year = $1 AND month = $2
    `;

    const targetsResult = await pool.query(targetsQuery, [currentYear, currentMonth]);
    const targets = targetsResult.rows[0] || {};

    // Get actuals for current month
    const actualsQuery = `
      SELECT 
        SUM(new_leads) as actual_new_leads,
        SUM(qualified_leads) as actual_qualified_leads,
        SUM(appointments_booked) as actual_appointments,
        SUM(deals_won) as actual_deals_won,
        SUM(total_revenue) as actual_revenue
      FROM daily_metrics
      WHERE EXTRACT(MONTH FROM metric_date) = $1
        AND EXTRACT(YEAR FROM metric_date) = $2
    `;

    const actualsResult = await pool.query(actualsQuery, [currentMonth, currentYear]);
    const actuals = actualsResult.rows[0] || {};

    // Calculate progress percentages
    const kpis = [
      { name: 'New Leads', target: targets.target_new_leads, actual: actuals.actual_new_leads || 0 },
      { name: 'Qualified Leads', target: targets.target_qualified_leads, actual: actuals.actual_qualified_leads || 0 },
      { name: 'Appointments', target: targets.target_appointments, actual: actuals.actual_appointments || 0 },
      { name: 'Deals Won', target: targets.target_deals_won, actual: actuals.actual_deals_won || 0 },
      { name: 'Revenue', target: targets.target_revenue, actual: actuals.actual_revenue || 0 }
    ].map(kpi => ({
      ...kpi,
      progress: kpi.target ? (kpi.actual / kpi.target * 100).toFixed(1) : 0
    }));

    res.json({
      success: true,
      kpis,
      period: { month: currentMonth, year: currentYear }
    });
  } catch (error) {
    next(error);
  }
});

export default router;
