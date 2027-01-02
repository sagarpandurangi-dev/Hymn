# Brief for legal review — Hymn data sharing (2 Jan 2027)

From Sagar Pandurangi. Please review under the Digital Personal Data Protection Act, 2023 and the DPDP
Rules, 2025. Hymn is a personal life-management app (money, health, family, learning, work) in a
small tester beta. Two sister products are planned: **Pamphlet** (local sellers) and **Laurl** (a
strategy-execution tool for companies). Each has its own database; they exchange data only through
defined, logged connections.

## The three flows to review

| # | Flow | What leaves Hymn | Status |
|---|---|---|---|
| 1 | **Seller demand counts** (Hymn → Pamphlet → local sellers) | Counts only: "20 people would like to buy a 3 BHK flat in the JP Nagar zone within 100 days; average budget ₹1 Cr". Groups of 20 or more, rounded down to 5; never names, contacts, exact budgets or dates, or what people wrote | Built and switched on; only people who turned on "Help local sellers" are counted |
| 2 | **"Find me a slot"** (Hymn → Pamphlet → one seller) | One request the person chooses to send with a tap: what they need (e.g. a haircut), when, their area, and the contact they pick | Designed, not built |
| 3 | **Work record** (Hymn → Laurl → the person's employer) | Items of the person's own work history they choose to share, one at a time, marked self-reported | Designed, not built |

Health, pregnancy/family-planning, loans and insurance are never included in any flow.

## Questions

1. **Flow 1:** are groups of 20+, rounded counts with fixed neighbourhood zones (no free radius
   searches) anonymous enough to fall outside the Act? If not, is the opt-in consent enough?
2. **Flow 1:** the consent wording (below). Does it need to name Pamphlet? A second language?
3. **Pamphlet's status:** if Pamphlet is a separate company, what agreement is needed between Hymn
   and Pamphlet even for counts? What must Pamphlet's seller terms say (no re-identification, no
   resale, 90-day retention, audit, access revoked on breach — our draft)?
4. **Flow 2:** Hymn as the app that collects consent and Pamphlet/the seller as receivers — who is the
   data fiduciary for the request once sent, and what must the tap screen say?
5. **Flow 3:** a person shares their own work items with their employer. When they withdraw, the
   employer deletes the content but keeps a "withdrawn" marker (an endorsement may depend on it). Is
   keeping that marker allowed?
6. **Flow 2:** Hymn learns common phrases ("haircut" → salon) from many users, storing only the
   cleaned phrase, never who wrote it, and only once 5+ people used it. Any issue?
7. **General:** the privacy policy draft (separate document) — anything missing for these flows?

## Consent wording today (flow 1)

> "Help local sellers understand what people are planning. Hymn counts your plans anonymously — what
> it is, its size, budget range, area and when — in reports to sellers near you, only in groups of
> many people. Never your name, number or anything else. You can turn this off any time."

Every switch on/off is recorded with the wording's version.

## Attached

- Privacy policy draft (Sellers section covers flow 1).
- Seller sharing design: what is shared, safeguards, points for review.
- "Find me a slot" design (flow 2).
- Work record agreement with Laurl (flow 3).
