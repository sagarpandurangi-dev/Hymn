# Purpose (Life section)

Owner's launch scope, 29 Nov 2026: help people find local groups already doing work they care about, and turn
interest into a Hymn task. Joining happens outside Hymn. Groups can only ask for time, never money.
Code: `backend/purpose.py`, curated rows `backend/purpose_seed.py`. Tests: `backend/unit_tests/test_purpose.py`.
Screens: Emergent prompt **T** in `docs/EMERGENT_PROMPTS.md`.

## The person

| Route | What |
|---|---|
| `GET /api/purpose/causes` | `causes` (chips), `commitments` [{key, label}], `report_reasons` [{key, label}] |
| `GET /api/purpose/profile` | `{causes, city, set_up, question, choices, max: 3}`; `city` defaults to Bengaluru |
| `PUT /api/purpose/profile` `{causes (≤3), city}` | saves `users.purpose_causes` / `users.purpose_city` |
| `GET /api/purpose/groups?cause=A&cause=B` | live groups in the person's city for their causes (or the chips picked); `empty` {text, action: "add"} when none |
| `GET /api/purpose/groups/mine` | the person's own groups with `status` and `status_note` |
| `POST /api/purpose/groups` | `{name, cause_tag, area, city?, commitment, description (≤280), join_link, sensitive}` |
| `PATCH` / `DELETE /api/purpose/groups/{id}` | the creator only |
| `POST /api/purpose/groups/{id}/task` | creates an ordinary task "Reach out to <name> about volunteering" through the usual task creation |
| `POST /api/purpose/groups/{id}/report` `{reason}` | fake / asking_for_money / inappropriate / doesnt_exist |

A group card: `id, name, cause_tag, area, city, commitment, commitment_label, description, join_link, badge`
("Verified by Hymn" / "Community listed"), `source, status, sensitive, mine, status_note`.

## Rules (each covered by a test that fails when the rule is broken)

- Only `live` groups show in Near you, only for the chosen causes and the person's city.
- People's groups go live at once, except Kids & Education, Elderly, or any group ticked "works with children or
  vulnerable people": those wait (`pending`) for the owner. Editing a sensitive group sends it back to waiting.
- Payment and donation links (UPI, Razorpay, Paytm, GPay, PhonePe, Instamojo, PayPal, Ketto, Milaap, "donate",
  "/pay"…) and UPI ids or "donate / payment / UPI" wording in the name or description are refused:
  "Groups on Hymn can only ask for time, not money."
- Links must be http(s) web links.
- One report per person per group; nobody reports their own; 3 reports hide a group. Editing never unhides it.
- Only the creator edits or deletes their group. Deleting an account deletes the groups it listed.

## The owner (admin page → Purpose)

`GET /api/admin/purpose?status=` (default: waiting + hidden, with report reasons and counts), `PATCH
/api/admin/purpose/{id}` `{status: live|hidden}` (approving clears old reports), `POST /api/admin/purpose/seed`
(adds or refreshes the curated groups in `purpose_seed.py`; keeps a status set on the admin page). Every change is
in the admin log. There are no curated groups for now (owner, 2 Jan 2027: no made-up groups): groups come from
people. The old placeholder rows are deleted at startup. Add a row to `purpose_seed.py` only for a real group
the owner has checked.

Not built, by decision: chat, member lists, RSVPs, events, calendars, donations, AI matching, maps, more cities
than a city field, organisers claiming a group.
