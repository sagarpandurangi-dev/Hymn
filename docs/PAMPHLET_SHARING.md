# How Hymn shares plans with sellers (through Pamphlet)

Draft for the legal review (DPDP Act 2023 and Rules 2025). The owner has switched sharing **on** (admin
switch `demand_sharing_on`, 2 Jan 2027); sellers get reports once the partner key is issued. Code: `backend/demand.py`,
`backend/intent_list.py`, `backend/places.py`; list: `docs/PAMPHLET_INTENT_LIST.md`; API: `docs/DEMAND_API.md`.

## In one line

Sellers get **counts of people in groups of 20 or more**, never people. Example of everything a seller can
receive: "20 people would like to buy a 3 BHK flat in Whitefield, Bengaluru within 100 days. Most budgets
are in the ₹50 L–₹1 Cr range." No averages or exact budgets: comparing two close questions could give away
one person's budget (security review, 2 Jan 2027). Time windows are fixed (30, 100, 183, 366 days).

## What leaves Hymn, and what never does

| Leaves (only as a count over a group) | Never leaves |
|---|---|
| what: a code from the intent list (e.g. `home.buy.apartment`) and its fixed choices (3 BHK, SUV, electric) | name, email, phone, Pamphlet ID, account or plan ids |
| where: city, area, pincode (from India Post's directory, never as typed) | the plan's title, notes, "for what", conversations with the planner |
| when: within 100 days / 6 months / a year / later | exact dates |
| budget: average, median and a range (₹50 L–₹1 Cr) | any one person's budget |
| | health, family planning (child) and "something else" plans; loans and insurance (until SEBI/IRDAI advice) |
| | anything about money, work, people, learning or Health in Hymn |

## Safeguards built in (each has a test that fails if it's removed)

1. **Opt-in, off by default.** "Help local sellers understand what people are planning" in the app; every
   switch on/off is logged with the wording's version (`consent_log`). Switching off removes the person from
   the next report.
2. **Groups of 20 or more** (`demand_min_count`; the admin page can't go below 10). Smaller groups come back
   as hidden. An area or pincode is named only if that area alone has 20.
3. **Counts rounded down to 5** (22 → 20) so comparing two overlapping questions can't reveal one person.
4. **Fixed questions only.** Sellers filter by list code, city, area/pincode, size/type and time window —
   nothing free-form, no per-person rows, no lists of people.
5. **Sensitive groups never shared:** `private.*` (health, child, other) and `finance.*`.
6. **Partner key** (`HYMN_PARTNER_KEY`) and **every pull logged** (`partner_requests`: filters and the
   count only).
7. **Clean data:** codes from one list, places from India Post's directory; anything typed that isn't on the
   list is dropped, so nothing personal slips in through a free-text field.

## What the law is likely to say (points for the lawyer)

- **Is it personal data?** Groups of 20+, rounded, with no identifiers, are meant to be anonymous; the
  lawyer should confirm they fall outside the DPDP Act. We still treat it as if it were personal data
  (consent first), because the inputs are personal.
- **Consent:** specific (this one purpose), informed (the wording says what is counted), free (Hymn works the
  same with it off), and withdrawable as easily as given. Wording in `demand.CONSENT_TEXT`; the lawyer may
  want "through Pamphlet" named.
- **Purpose limitation:** used only for demand reports; not for ads inside Hymn, not sold as lists.
- **Children:** Hymn is 18+; family-planning plans are never shared.
- **Sellers' contract (Pamphlet terms), to write before switching on:** no attempt to re-identify anyone; no
  combining with other data to single out people; no resale; reports kept no longer than needed (suggest 90
  days); Hymn can audit and stop access; breach = key revoked.
- **Pamphlet is a separate company?** If so, Hymn → Pamphlet is a data-sharing arrangement even for counts;
  the agreement should say Pamphlet receives only aggregates and passes only aggregates to sellers.

## Later: a person asking a seller to contact them ("Let Hymn assist")

Not built. This would share personal data (name, contact, exact need) with one seller, so it needs:
separate consent per plan, naming the seller and what is shared; Hymn as data fiduciary and the seller as a
fiduciary with its own duties; withdrawal that tells the seller to stop; records of each share. Loans,
insurance and investments need SEBI/IRDAI advice first.

## For the privacy policy (Sellers section, plain words)

> **Helping local sellers (off unless you switch it on).** If you switch on "Help local sellers understand
> what people are planning", Hymn counts your active plans — what it is (from a fixed list, e.g. "3 BHK
> flat"), the area, a budget range and roughly when — together with at least 19 other people's, and shares
> only those counts with sellers through Pamphlet, our partner. Sellers never see your name, contact
> details, your exact budget or dates, or anything you wrote. Health, family-planning, loan and insurance
> plans are never counted. Sellers agree not to try to identify anyone. Switch it off any time in Settings;
> you're left out of the next report.

Place names: "Contains data from India Post's All India Pincode Directory (data.gov.in), used under the
Government Open Data License – India." (shown in `GET /api/demand/options` as `place_attribution`; add to
the app's About screen).
