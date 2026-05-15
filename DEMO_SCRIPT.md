# ClaimRunner Demo Script

## 60-Second Pitch
Personal injury firms do not lose time because they lack AI summaries. They lose time because someone has to sit on hold. After retainer, ClaimRunner dispatches agents to open the insurance claim, request records, confirm ETAs, update the client, and build the attorney-reviewed demand packet. The first wedge is simple: get the claim number and adjuster for $75/case.

## Setup Checklist
1. Ensure `DEMO_MODE=true` is in `.env`.
2. Run `npm install` and `npm run dev`.
3. Open `http://localhost:3000/demo`.

## 2-Minute Demo Script
- **Step 1:** “Call inbound number or click Simulate Intake”
- **Step 2:** “Watch case appear” (Maria Rodriguez case is created)
- **Step 3:** “Agents dispatch” (Insurance, Records, Comms agents are dispatched)
- **Step 4:** “Insurance claim opens” (Insurance agent extracts CLM-48291 and Dana Roberts)
- **Step 5:** “Records ETAs logged” (UC Davis and Mercy ETAs are logged)
- **Step 6:** “Attorney review gate” (Case hits REVIEW_READY status and attorney approval appears)

## Fallbacks
- **AgentPhone fails:** Click "Simulate agent complete" to run the deterministic mock fallback which populates the claim number and ETA.
- **Payment fails:** The system natively mocks out payment in `DEMO_MODE=true`, proceeding to `RETAINER_SIGNED` automatically.

## Sample Intake Facts
- **Client:** Maria Rodriguez
- **Claim Number:** CLM-48291
- **Adjuster:** Dana Roberts
- **Phone:** (916) 555-0847

## What Just Happened Summary
- Claim opened
- Adjuster found
- Records requested
- Client updated
- Attorney review needed
