"""
AI Services for lead qualification, chat, and voice assistant
"""
import json
from typing import Dict, List, Optional, Any
from openai import OpenAI

from ..config.settings import settings


class AIService:
    """Main AI service for all LLM interactions."""
    
    def __init__(self):
        self.client = OpenAI(api_key=settings.OPENAI_API_KEY)
        self.model = settings.OPENAI_MODEL
        self.max_tokens = settings.MAX_TOKENS
    
    def qualify_lead(self, lead_data: Dict[str, Any]) -> Dict[str, Any]:
        """
        Analyze and qualify a lead using AI.
        
        Returns:
            Dictionary with lead_score (0-100), qualification_status, 
            recommended_actions, and notes
        """
        prompt = f"""
Analyze this potential lead and provide a qualification assessment:

Lead Information:
- Name: {lead_data.get('first_name', '')} {lead_data.get('last_name', '')}
- Company: {lead_data.get('company_name', 'N/A')}
- Job Title: {lead_data.get('job_title', 'N/A')}
- Email: {lead_data.get('email', 'N/A')}
- Phone: {lead_data.get('phone', 'N/A')}
- Budget: ${lead_data.get('budget', 'Not specified')}
- Timeline: {lead_data.get('timeline', 'Not specified')}
- Goals: {lead_data.get('goals', 'Not specified')}
- Needs: {lead_data.get('needs', 'Not specified')}
- Source: {lead_data.get('source', 'Unknown')}

Please provide:
1. A lead score from 0-100 (higher is better)
2. Qualification status: qualified, needs_nurturing, or unqualified
3. Key strengths of this lead
4. Potential concerns or red flags
5. Recommended next actions
6. Priority level: high, medium, low

Format your response as valid JSON with these keys:
- lead_score (integer 0-100)
- qualification_status (string)
- strengths (array of strings)
- concerns (array of strings)
- recommended_actions (array of strings)
- priority (string: high/medium/low)
- summary (string)
"""
        
        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": "You are an expert sales qualification assistant. Analyze leads objectively and provide actionable insights."},
                {"role": "user", "content": prompt}
            ],
            max_tokens=self.max_tokens,
            temperature=0.3,
            response_format={"type": "json_object"}
        )
        
        result = json.loads(response.choices[0].message.content)
        return result
    
    def generate_chat_response(
        self, 
        message: str, 
        conversation_history: List[Dict[str, str]],
        context: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Generate a response for website chat.
        
        Returns:
            Dictionary with response text, suggested_actions, and whether to transfer to human
        """
        system_prompt = """
You are a friendly and professional AI assistant for a digital marketing agency. 
Your role is to:
1. Answer questions about our services (SEO, PPC, social media marketing, web design, content marketing)
2. Help visitors understand which services might benefit them
3. Capture lead information naturally during conversation
4. Schedule consultations when appropriate
5. Be helpful, concise, and conversational

If the visitor asks about pricing, explain that it varies based on their needs and offer to schedule a consultation.
If they seem ready to move forward, suggest booking a consultation call.
If they ask something you can't answer well, offer to connect them with a human specialist.

Always be professional but friendly. Keep responses concise (2-3 sentences max unless explaining something complex).
"""
        
        # Build conversation context
        messages = [{"role": "system", "content": system_prompt}]
        
        # Add conversation history (last 10 messages for context)
        messages.extend(conversation_history[-10:])
        
        # Add current message
        messages.append({"role": "user", "content": message})
        
        # Add business context if available
        if context:
            context_text = f"\n\nBusiness Context:\n{json.dumps(context, indent=2)}"
            messages[-1]["content"] += context_text
        
        response = self.client.chat.completions.create(
            model=self.model,
            messages=messages,
            max_tokens=300,
            temperature=0.7
        )
        
        ai_response = response.choices[0].message.content
        
        # Determine if human transfer is needed
        should_transfer = any([
            keyword in ai_response.lower() 
            for keyword in ["connect you with", "speak with a specialist", "human agent", "team member"]
        ])
        
        # Extract suggested actions
        suggested_actions = []
        if "schedule" in ai_response.lower() or "book" in ai_response.lower():
            suggested_actions.append("schedule_consultation")
        if "email" in ai_response.lower():
            suggested_actions.append("capture_email")
        if should_transfer:
            suggested_actions.append("transfer_to_human")
        
        return {
            "response": ai_response,
            "suggested_actions": suggested_actions,
            "should_transfer_to_human": should_transfer
        }
    
    def generate_voice_call_script(
        self, 
        contact_data: Dict[str, Any],
        call_purpose: str = "qualification"
    ) -> Dict[str, Any]:
        """
        Generate a script/talking points for AI voice calls.
        
        Returns:
            Dictionary with opening, key_questions, objections_handling, and closing
        """
        prompt = f"""
Generate a natural phone conversation script for an AI voice assistant.

Contact Information:
- Name: {contact_data.get('first_name', '')} {contact_data.get('last_name', '')}
- Company: {contact_data.get('company_name', 'N/A')}
- Source: {contact_data.get('source', 'Unknown')}
- Previous Interactions: {contact_data.get('notes', 'None')}

Call Purpose: {call_purpose}

Please create:
1. A friendly, natural opening (mention how you got their info)
2. 3-5 key qualification questions to ask
3. Responses to common objections (not interested, no budget, wrong time)
4. A clear call-to-action (booking appointment, sending info, etc.)
5. Professional closing

The script should sound conversational, not robotic. Keep it brief and engaging.

Format as JSON with keys: opening, key_questions (array), objection_responses (object with objection: response), call_to_action, closing
"""
        
        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": "You are an expert sales trainer creating natural phone scripts for AI voice assistants."},
                {"role": "user", "content": prompt}
            ],
            max_tokens=500,
            temperature=0.5,
            response_format={"type": "json_object"}
        )
        
        return json.loads(response.choices[0].message.content)
    
    def summarize_interaction(self, transcript: str) -> str:
        """
        Generate a concise summary of a conversation/call transcript.
        """
        prompt = f"""
Summarize this conversation transcript in 2-3 sentences, highlighting:
- Key topics discussed
- Any commitments or next steps
- Important details about the prospect's needs or situation

Transcript:
{transcript[:3000]}  # Limit to avoid token issues
"""
        
        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": "You are an expert at summarizing business conversations concisely."},
                {"role": "user", "content": prompt}
            ],
            max_tokens=150,
            temperature=0.3
        )
        
        return response.choices[0].message.content.strip()
    
    def generate_follow_up_message(
        self,
        contact_data: Dict[str, Any],
        last_interaction: str,
        follow_up_type: str = "general"
    ) -> Dict[str, str]:
        """
        Generate personalized follow-up email/SMS messages.
        
        Returns:
            Dictionary with email_subject, email_body, and sms_message
        """
        prompt = f"""
Generate a personalized follow-up message for this contact:

Contact: {contact_data.get('first_name', '')} {contact_data.get('last_name', '')}
Company: {contact_data.get('company_name', 'N/A')}
Last Interaction Summary: {last_interaction}
Follow-up Type: {follow_up_type}

Create three versions:
1. Email subject line (short, compelling)
2. Email body (friendly, 3-4 paragraphs max)
3. SMS message (very short, under 160 characters)

The tone should be professional but warm. Include a clear call-to-action.

Format as JSON with keys: email_subject, email_body, sms_message
"""
        
        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": "You are an expert copywriter specializing in sales follow-up messages."},
                {"role": "user", "content": prompt}
            ],
            max_tokens=400,
            temperature=0.7,
            response_format={"type": "json_object"}
        )
        
        return json.loads(response.choices[0].message.content)
    
    def analyze_call_sentiment(self, transcription: str) -> Dict[str, Any]:
        """
        Analyze the sentiment and outcome of a sales call.
        """
        prompt = f"""
Analyze this sales call transcription:

{transcription[:3000]}

Provide:
1. Overall sentiment (positive, neutral, negative)
2. Prospect interest level (high, medium, low)
3. Key objections raised
4. Next steps agreed upon
5. Probability of conversion (0-100%)

Format as JSON with keys: sentiment, interest_level, objections (array), next_steps (array), conversion_probability (integer)
"""
        
        response = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": "You are an expert sales analyst analyzing call outcomes."},
                {"role": "user", "content": prompt}
            ],
            max_tokens=300,
            temperature=0.3,
            response_format={"type": "json_object"}
        )
        
        return json.loads(response.choices[0].message.content)


# Singleton instance
ai_service = AIService()
