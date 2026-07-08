import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';

class AIService {
  constructor() {
    this.provider = process.env.LLM_PROVIDER || 'openai';
    
    if (this.provider === 'openai') {
      this.openai = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
      });
      this.model = 'gpt-4-turbo-preview';
    } else if (this.provider === 'anthropic') {
      this.anthropic = new Anthropic({
        apiKey: process.env.ANTHROPIC_API_KEY,
      });
      this.model = 'claude-3-opus-20240229';
    }
  }

  /**
   * Qualify a lead based on collected information
   */
  async qualifyLead(contactData) {
    const prompt = `You are an expert sales qualification assistant. Analyze the following lead information and provide:
1. A lead score from 0-100
2. Qualification status (qualified, needs_followup, not_qualified)
3. Key strengths and concerns
4. Recommended next steps
5. Estimated deal value range
6. Buying timeline assessment

Lead Information:
- Name: ${contactData.first_name} ${contactData.last_name}
- Company: ${contactData.company}
- Email: ${contactData.email}
- Phone: ${contactData.phone}
- Budget: $${contactData.budget_min} - $${contactData.budget_max}
- Timeline: ${contactData.timeline}
- Goals: ${contactData.goals}
- Needs: ${contactData.needs}

Provide your response in valid JSON format with these fields:
{
  "score": number,
  "status": string,
  "strengths": string[],
  "concerns": string[],
  "next_steps": string[],
  "estimated_value": {"min": number, "max": number},
  "timeline_assessment": string,
  "notes": string
}`;

    try {
      if (this.provider === 'openai') {
        const response = await this.openai.chat.completions.create({
          model: this.model,
          messages: [
            { role: 'system', content: 'You are an expert B2B sales qualification assistant. Always respond with valid JSON.' },
            { role: 'user', content: prompt }
          ],
          temperature: 0.3,
          response_format: { type: 'json_object' }
        });
        
        return JSON.parse(response.choices[0].message.content);
      } else {
        const response = await this.anthropic.messages.create({
          model: this.model,
          max_tokens: 1024,
          system: 'You are an expert B2B sales qualification assistant. Always respond with valid JSON.',
          messages: [
            { role: 'user', content: prompt }
          ]
        });
        
        const content = response.content[0].text;
        // Extract JSON from the response
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        return JSON.parse(jsonMatch ? jsonMatch[0] : content);
      }
    } catch (error) {
      console.error('Error qualifying lead:', error);
      throw error;
    }
  }

  /**
   * Generate personalized follow-up message
   */
  async generateFollowUp(contactData, context = {}) {
    const prompt = `Generate a personalized follow-up ${context.type || 'email'} for a sales prospect.

Prospect Information:
- Name: ${contactData.first_name}
- Company: ${contactData.company}
- Previous interaction: ${context.previousInteraction || 'Initial inquiry'}
- Interest areas: ${contactData.needs}
- Budget range: $${contactData.budget_min} - $${contactData.budget_max}
- Timeline: ${contactData.timeline}

${context.specificPoints ? `Key points to address:\n${context.specificPoints}\n` : ''}

Generate a ${context.tone || 'professional but friendly'} message that:
1. References their specific situation
2. Provides value
3. Includes a clear call-to-action
4. Is concise and scannable

Return the response as JSON:
{
  "subject": string,
  "body": string,
  "cta": string
}`;

    try {
      if (this.provider === 'openai') {
        const response = await this.openai.chat.completions.create({
          model: this.model,
          messages: [
            { role: 'system', content: 'You are an expert sales copywriter. Always respond with valid JSON.' },
            { role: 'user', content: prompt }
          ],
          temperature: 0.7,
          response_format: { type: 'json_object' }
        });
        
        return JSON.parse(response.choices[0].message.content);
      } else {
        const response = await this.anthropic.messages.create({
          model: this.model,
          max_tokens: 1024,
          messages: [{ role: 'user', content: prompt }]
        });
        
        const content = response.content[0].text;
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        return JSON.parse(jsonMatch ? jsonMatch[0] : content);
      }
    } catch (error) {
      console.error('Error generating follow-up:', error);
      throw error;
    }
  }

  /**
   * Chatbot response generator
   */
  async generateChatResponse(message, conversationHistory, context = {}) {
    const systemPrompt = `You are a helpful AI assistant for a digital marketing agency. Your role is to:
1. Answer questions about our services (SEO, PPC, Social Media Marketing, Web Development, Content Marketing)
2. Qualify potential leads by understanding their needs
3. Book consultations when appropriate
4. Be friendly, professional, and helpful

Services we offer:
- Search Engine Optimization (SEO)
- Pay-Per-Click Advertising (PPC)
- Social Media Marketing
- Web Design & Development
- Content Marketing
- Email Marketing
- Analytics & Reporting

When discussing pricing, mention that it varies based on scope and we'd need to discuss their specific needs.
Always try to move qualified prospects toward booking a consultation.`;

    const historyContext = conversationHistory.map(msg => 
      `${msg.sender}: ${msg.content}`
    ).join('\n');

    const fullPrompt = `Conversation History:
${historyContext}

New Message: ${message}

Context: ${JSON.stringify(context)}

Respond helpfully and naturally. If the user seems like a qualified lead, suggest booking a consultation.`;

    try {
      if (this.provider === 'openai') {
        const response = await this.openai.chat.completions.create({
          model: this.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: fullPrompt }
          ],
          temperature: 0.7,
          max_tokens: 500
        });
        
        return {
          content: response.choices[0].message.content,
          shouldTransfer: this._shouldTransferToHuman(response.choices[0].message.content, context)
        };
      } else {
        const response = await this.anthropic.messages.create({
          model: this.model,
          max_tokens: 500,
          system: systemPrompt,
          messages: [{ role: 'user', content: fullPrompt }]
        });
        
        return {
          content: response.content[0].text,
          shouldTransfer: this._shouldTransferToHuman(response.content[0].text, context)
        };
      }
    } catch (error) {
      console.error('Error generating chat response:', error);
      throw error;
    }
  }

  /**
   * Voice AI call script generator
   */
  async generateCallScript(contactData, callPurpose) {
    const prompt = `Generate a natural phone call script for an AI voice assistant.

Call Purpose: ${callPurpose}

Prospect Information:
- Name: ${contactData.first_name} ${contactData.last_name}
- Company: ${contactData.company}
- Source: ${contactData.source}
- Previous interactions: ${contactData.last_contacted_at ? 'Yes' : 'None'}

The script should include:
1. A friendly introduction
2. Reason for the call
3. Key questions to ask (if qualifying)
4. Handling common objections
5. Call-to-action (book appointment, send info, etc.)
6. Professional closing

Format as JSON:
{
  "opening": string,
  "purpose": string,
  "questions": string[],
  "objectionHandlers": {"objection": "response"}[],
  "closing": string,
  "appointmentPitch": string
}`;

    try {
      if (this.provider === 'openai') {
        const response = await this.openai.chat.completions.create({
          model: this.model,
          messages: [
            { role: 'system', content: 'You are an expert sales trainer. Create natural, conversational phone scripts. Respond with valid JSON.' },
            { role: 'user', content: prompt }
          ],
          temperature: 0.5,
          response_format: { type: 'json_object' }
        });
        
        return JSON.parse(response.choices[0].message.content);
      } else {
        const response = await this.anthropic.messages.create({
          model: this.model,
          max_tokens: 1024,
          messages: [{ role: 'user', content: prompt }]
        });
        
        const content = response.content[0].text;
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        return JSON.parse(jsonMatch ? jsonMatch[0] : content);
      }
    } catch (error) {
      console.error('Error generating call script:', error);
      throw error;
    }
  }

  /**
   * Analyze call transcript
   */
  async analyzeCallTranscript(transcript) {
    const prompt = `Analyze this sales call transcript and extract key information:

TRANSCRIPT:
${transcript}

Extract and return as JSON:
{
  "interest_level": "high" | "medium" | "low",
  "budget_mentioned": number | null,
  "timeline_mentioned": string | null,
  "pain_points": string[],
  "objections_raised": string[],
  "next_steps_agreed": string[],
  "appointment_booked": boolean,
  "follow_up_required": boolean,
  "summary": string,
  "sentiment": "positive" | "neutral" | "negative"
}`;

    try {
      if (this.provider === 'openai') {
        const response = await this.openai.chat.completions.create({
          model: this.model,
          messages: [
            { role: 'system', content: 'You are an expert sales analyst. Extract information accurately. Respond with valid JSON.' },
            { role: 'user', content: prompt }
          ],
          temperature: 0.3,
          response_format: { type: 'json_object' }
        });
        
        return JSON.parse(response.choices[0].message.content);
      } else {
        const response = await this.anthropic.messages.create({
          model: this.model,
          max_tokens: 1024,
          messages: [{ role: 'user', content: prompt }]
        });
        
        const content = response.content[0].text;
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        return JSON.parse(jsonMatch ? jsonMatch[0] : content);
      }
    } catch (error) {
      console.error('Error analyzing call transcript:', error);
      throw error;
    }
  }

  /**
   * Determine if chat should be transferred to human
   */
  _shouldTransferToHuman(response, context) {
    const transferKeywords = [
      'speak to someone', 'talk to a person', 'human agent',
      'representative', 'not helpful', 'complaint', 'escalate'
    ];
    
    const lowerResponse = response.toLowerCase();
    const hasTransferRequest = transferKeywords.some(keyword => 
      lowerResponse.includes(keyword)
    );
    
    // Also transfer if user explicitly requested
    if (context.userRequestedHuman) {
      return true;
    }
    
    return hasTransferRequest;
  }
}

export default new AIService();
