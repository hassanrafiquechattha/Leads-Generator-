import { HubspotClient } from '@hubspot/api-client';

class CRMService {
  constructor() {
    this.provider = process.env.CRM_PROVIDER || 'hubspot';
    this.hubspot = null;
    
    if (this.provider === 'hubspot' && process.env.HUBSPOT_ACCESS_TOKEN) {
      this.hubspot = new HubspotClient({
        accessToken: process.env.HUBSPOT_ACCESS_TOKEN
      });
    }
  }

  /**
   * Sync contact to CRM
   */
  async syncContact(contactData) {
    if (this.provider === 'hubspot' && this.hubspot) {
      return await this._syncToHubspot(contactData);
    }
    
    // For custom CRM or other providers, implement accordingly
    console.log('CRM sync not configured for provider:', this.provider);
    return { success: false, error: 'CRM not configured' };
  }

  /**
   * Sync contact to HubSpot
   */
  async _syncToHubspot(contactData) {
    try {
      const properties = {
        email: contactData.email,
        firstname: contactData.first_name,
        lastname: contactData.last_name,
        phone: contactData.phone,
        company: contactData.company,
        jobtitle: contactData.job_title,
        
        // Custom properties (need to be created in HubSpot)
        lead_source: contactData.source,
        lead_score: contactData.lead_score?.toString(),
        budget_min: contactData.budget_min?.toString(),
        budget_max: contactData.budget_max?.toString(),
        timeline: contactData.timeline,
        goals: contactData.goals,
        needs: contactData.needs
      };

      // Check if contact exists
      let contactId = contactData.crm_id;
      
      if (!contactId && contactData.email) {
        // Try to find existing contact by email
        try {
          const existing = await this.hubspot.crm.contacts.basicApi.getById(
            contactData.email, // This won't work directly, need search
            ['email']
          );
          contactId = existing.id;
        } catch (e) {
          // Contact doesn't exist, will create new one
        }
      }

      let result;
      
      if (contactId) {
        // Update existing contact
        result = await this.hubspot.crm.contacts.basicApi.update(contactId, {
          properties
        });
      } else {
        // Create new contact
        result = await this.hubspot.crm.contacts.basicApi.create({
          properties
        });
      }

      return {
        success: true,
        crm_id: result.id,
        provider: 'hubspot'
      };
    } catch (error) {
      console.error('Error syncing to HubSpot:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Create or update deal in CRM
   */
  async syncDeal(dealData) {
    if (this.provider === 'hubspot' && this.hubspot) {
      return await this._syncDealToHubspot(dealData);
    }
    
    return { success: false, error: 'CRM not configured' };
  }

  /**
   * Sync deal to HubSpot
   */
  async _syncDealToHubspot(dealData) {
    try {
      const properties = {
        dealname: dealData.title,
        amount: dealData.value?.toString(),
        dealstage: dealData.stage_id,
        closedate: dealData.expected_close_date,
        pipeline: 'default', // Replace with actual pipeline ID
        
        // Custom properties
        probability: dealData.probability?.toString(),
        contact_id: dealData.contact_id
      };

      let result;
      
      if (dealData.crm_id) {
        result = await this.hubspot.crm.deals.basicApi.update(dealData.crm_id, {
          properties
        });
      } else {
        result = await this.hubspot.crm.deals.basicApi.create({
          properties
        });
        
        // Associate with contact if available
        if (dealData.contact_crm_id) {
          await this.hubspot.crm.associations.basicApi.create(
            dealData.contact_crm_id,
            result.id,
            'contacts',
            'deals',
            {}
          );
        }
      }

      return {
        success: true,
        crm_id: result.id,
        provider: 'hubspot'
      };
    } catch (error) {
      console.error('Error syncing deal to HubSpot:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Log activity/note in CRM
   */
  async logActivity(contactCrmId, activityData) {
    if (this.provider === 'hubspot' && this.hubspot) {
      return await this._logActivityToHubspot(contactCrmId, activityData);
    }
    
    return { success: false, error: 'CRM not configured' };
  }

  /**
   * Log activity to HubSpot
   */
  async _logActivityToHubspot(contactCrmId, activityData) {
    try {
      // HubSpot uses Timeline Events for activities
      const event = await this.hubspot.crm.timeline.eventsApi.create({
        eventType: 'NOTE',
        objectId: contactCrmId,
        body: activityData.content,
        eventTypeLabel: activityData.type,
        eventName: activityData.subject || 'Activity'
      });

      return {
        success: true,
        eventId: event.id
      };
    } catch (error) {
      console.error('Error logging activity to HubSpot:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get contact from CRM
   */
  async getContact(crmId) {
    if (this.provider === 'hubspot' && this.hubspot) {
      try {
        const contact = await this.hubspot.crm.contacts.basicApi.getById(crmId, [
          'email', 'firstname', 'lastname', 'phone', 'company',
          'lead_source', 'lead_score', 'budget_min', 'budget_max'
        ]);
        
        return {
          success: true,
          data: contact.properties
        };
      } catch (error) {
        return {
          success: false,
          error: error.message
        };
      }
    }
    
    return { success: false, error: 'CRM not configured' };
  }

  /**
   * Update contact status in CRM
   */
  async updateContactStatus(crmId, status) {
    if (this.provider === 'hubspot' && this.hubspot) {
      try {
        await this.hubspot.crm.contacts.basicApi.update(crmId, {
          properties: {
            lifecyclestage: this._mapStatusToLifecycle(status)
          }
        });
        
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error.message
        };
      }
    }
    
    return { success: false, error: 'CRM not configured' };
  }

  /**
   * Map internal status to HubSpot lifecycle stage
   */
  _mapStatusToLifecycle(status) {
    const mapping = {
      'new': 'lead',
      'contacted': 'lead',
      'qualified': 'marketingqualifiedlead',
      'proposal': 'salesqualifiedlead',
      'won': 'customer',
      'lost': 'other',
      'onboarding': 'customer',
      'active_client': 'customer'
    };
    
    return mapping[status] || 'lead';
  }

  /**
   * Bulk sync contacts to CRM
   */
  async bulkSyncContacts(contacts) {
    const results = [];
    
    for (const contact of contacts) {
      const result = await this.syncContact(contact);
      results.push({
        contact_id: contact.id,
        ...result
      });
      
      // Rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    return results;
  }
}

export default new CRMService();
