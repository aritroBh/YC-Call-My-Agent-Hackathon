# ClaimRunner Live Demo Runbook

## One-sentence pitch

> One intake call. Agent swarm. Demand packet.

## 30-second pitch

Personal injury firms do not lose time because they lack AI summaries. They lose time because someone sits on hold. ClaimRunner turns one intake call into an agent swarm that opens the insurance claim, requests records, updates the client, and builds an attorney-reviewed demand packet.

## Live setup checklist

- [ ] Vercel deployment URL known
- [ ] `DATABASE_URL` set
- [ ] `AGENTPHONE_API_KEY` set
- [ ] `AGENTPHONE_BASE_URL` set
- [ ] `AGENTPHONE_INBOUND_NUMBER` configured
- [ ] `AGENTPHONE_TEST_OUTBOUND_NUMBER` set to teammate/test phone
- [ ] AgentPhone webhook URL set to:
  - `https://YOUR_DOMAIN/api/intake/webhook`
  - `https://YOUR_DOMAIN/api/calls/webhook`
- [ ] `AGENTMAIL_API_KEY` set (or `AGENTMAIL_ALLOW_MOCK=true`)
- [ ] `GEMINI_API_KEY` set
- [ ] `LIVE_DEMO_MODE=true`
- [ ] `DEMO_MODE=false`
- [ ] `USE_MOCK_CARRIERS=false`
- [ ] `AGENTPHONE_ALLOW_MOCK=false`
- [ ] `AGENTMAIL_ALLOW_MOCK=false`
- [ ] `/api/readiness` returns `ok=true`

## Test recipient script

When the outbound insurance call arrives, the test recipient should say:

> "Yes, I can open that claim. The claim number is CLM-48291. The adjuster is Dana Roberts. Her direct line is 916-555-0847. Coverage was active on April 3, 2026."

## Demo flow

1. Open `/live-test`.
2. Show provider readiness — every badge visible.
3. Open `/dashboard`.
4. Place inbound call to AgentPhone number, or click "Simulate intake".
5. Watch case appear in the case list.
6. Show AgentTask running.
7. Click "Place test outbound call" or trigger insurance agent.
8. Test recipient answers with the script above.
9. Wait for webhook (polling every 5s).
10. Show transcript stored in the case file.
11. Show Gemini extraction with claim number.
12. Show claim number on dashboard.
13. Show case file with adjuster details.
14. Show transcript search (search for "CLM-48291").
15. Show attorney review gate before demand output.

## What to say

> "This is not a fake animation. The phone call produced a webhook, the webhook created a task, the transcript was extracted, and the dashboard updated from the database."

## What not to say

- Do **not** say we called State Farm unless we actually did and had authorization.
- Do **not** say this gives legal advice.
- Do **not** say records were obtained if only ETA was confirmed.
- Do **not** say demand was sent automatically.

## Failure fallback

| Failure | Fallback |
|---------|----------|
| Inbound call fails | Use `/api/live-test/agentphone/outbound` |
| Outbound call fails | Use stored webhook fixture; clearly say "fixture fallback" |
| Gemini fails | Show transcript + deterministic extraction fallback |
| SSE fails | Show polling fallback (every 5s) |
| AgentMail fails | Show stored comm row and provider error |

## Final judge moment

Show:
- Claim number **CLM-48291**
- Adjuster **Dana Roberts**
- Direct line **(916) 555-0847**
- Transcript source
- Records ETAs
- Client update log
- Attorney review gate

## Pre-demo commands

```bash
npm run verify-live-demo
npm run build
curl https://YOUR_DOMAIN/api/health
curl https://YOUR_DOMAIN/api/readiness
```
