# ClaimRunner Voice Bridge

Real Twilio + Deepgram Voice Agent bridge for outbound insurance carrier calls.

## Architecture

```
ClaimRunner (Next.js / Vercel)
  └── calls voice-bridge REST API
        │
Voice Bridge (Express / Railway)
  ├── POST /calls/start        → initiates Twilio outbound call
  ├── POST /outbound-twiml     → returns TwiML with Media Streams
  ├── POST /call-status        → Twilio status callbacks
  ├── WS  /stream              → Twilio Media Streams WebSocket
  └── POST → ClaimRunner        → call completion callback
```

## Env Variables

| Variable | Required | Description |
|---|---|---|
| `TWILIO_ACCOUNT_SID` | Yes | Twilio account SID |
| `TWILIO_AUTH_TOKEN` | Yes | Twilio auth token |
| `TWILIO_PHONE_NUMBER` | Yes | Twilio outbound phone number |
| `TWILIO_WEBHOOK_BASE` | Yes | Public URL for Twilio webhooks |
| `DEEPGRAM_API_KEY` | Yes | Deepgram API key |
| `GEMINI_API_KEY` | Yes | Google Gemini API key |
| `CLAIMRUNNER_API_URL` | Yes | ClaimRunner base URL |
| `CLAIMRUNNER_VOICE_BRIDGE_SECRET` | Yes | Shared secret for callbacks |
| `LIVE_DEMO_MODE` | No | Enable live demo mode (default: false) |
| `ALLOW_REAL_THIRD_PARTY_CALLS` | No | Allow calls to non-allowlisted numbers (default: false) |
| `TWILIO_TEST_OUTBOUND_NUMBER` | No | Allowlisted test number |
| `PORT` | No | HTTP port (default: 8080) |

## API

### GET /health
Returns configured providers and their status.

### POST /calls/start
Start an outbound call.

**Body:**
```json
{
  "caseId": "...",
  "taskId": "...",
  "agentType": "INSURANCE_CARRIER",
  "to": "+1...",
  "clientName": "Maria Rodriguez",
  "firmName": "Davis Law Firm",
  "attorneyName": "Davis Law Firm",
  "accidentDate": "April 3, 2026",
  "insuranceCarrier": "State Farm",
  "policyNumber": "CAL-8847291",
  "opposingParty": "James Wilson"
}
```

## Safety

- Outbound calls restricted to `TWILIO_TEST_OUTBOUND_NUMBER` by default
- Set `ALLOW_REAL_THIRD_PARTY_CALLS=true` to remove restriction
- Twilio signature validation on webhooks in LIVE_DEMO_MODE
- Legal-safe prompt: no fault/liability/settlement/medical discussion
