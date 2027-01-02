# Demand reports (for local sellers, through Pamphlet)

Owner, 22 Nov 2026: "120 people would like to finalize property within 100 days. Average budget: 1 crore.
Form: 3 BHK. Focus on these properties… We'll send this to the realtors in that area. Location is also
important." Code: `backend/demand.py`. Tests: `backend/unit_tests/test_demand.py`.

## What each plan carries

Every life plan has an `intent`: `code` from the intent list (`backend/intent_list.py`, e.g.
`home.buy.apartment`; list: `docs/PAMPHLET_INTENT_LIST.md`), `attrs` (fixed choices: bhk, car_body, fuel,
condition, scope…), `budget_inr` (full price in mind), a place from India Post's pincode directory
(`backend/places.py`: `pincode`, `area`, `city`, `district`, `state`; typed names that aren't found are
dropped), `list_version`, `source` (planner / person / guess). The older `category` (property, car,
two_wheeler, wedding, education, travel, gadget, renovation, business, health, child, other) and `form`
(3 BHK, SUV) are kept, worked out from the code. Plans saved before the list are moved onto it when read. The planner asks city, area, size/type and
budget for big purchases and passes them in `propose_plan`; otherwise Hymn guesses from the title and
checklist. The plan's `target_date` gives "when".

## The person (app)

| Route | What |
|---|---|
| `GET /api/demand/consent` | `{on, since, text, version}`; off until they switch it on |
| `PUT /api/demand/consent` `{on}` | switch on/off; each change is logged in `consent_log` |
| `GET /api/demand/options` | `list` (every code with label, verb, `shared`, attribute choices), `list_version`, `place_attribution`; also the older `categories` |
| `GET /api/demand/places?q=&city=` | pick a place: a pincode ("560066") or an area name ("Whitefield", "white field"; city optional, "Bangalore" works) → `[{pincode, area, city, district, state, lat, lng}]` |
| `PATCH /api/demand/plans/{plan_id}` | correct `code, attrs, category, form, budget_inr, city, area, pincode` (a code not on the list → 400) |
| `POST /api/life-plans` | also takes an optional `intent` with the same fields |

## Rules (each covered by a test that fails when the rule is broken)

- Sellers only count people who switched sharing on.
- Sellers only see groups of at least `demand_min_count` people (default 20; the admin page can't set it below 10).
  Areas are only named when that area alone reaches the minimum.
- `private.*` (health, child, other) and `finance.*` plans are never shared.
- Sellers' counts are rounded down to a multiple of 5 (22 → 20).
- Never names, emails, phone numbers, titles, notes, plan ids or single plans; each person is counted once.
- Only active plans with a date ahead (drafts, dropped and past plans don't count).
- Nothing goes out while the admin setting `demand_sharing_on` is off (default off; the owner switched it on on 2 Jan 2027).
- Pamphlet needs the Railway variable `HYMN_PARTNER_KEY`, sent as the `X-Hymn-Partner-Key` header; every
  pull is logged in `partner_requests` (filters and count only).

## Pamphlet (partner)

| Route | What |
|---|---|
| `GET /api/partner/demand?code=&city=&area=&pincode=&form=&within_days=` (or the older `category=`) | `people` (or `hidden: true`), `when` (within 100 days / 6 months / a year / later), `budget` {most_common_range} (only when 20+ gave a budget; no average, median or count: two close questions could give away one person's budget), `forms` [{form, share % to the nearest 10}], `areas`, and `text`: "25 people would like to buy a home in Whitefield, Bengaluru within 100 days. Most budgets are in the ₹50 L–₹1 Cr range. Most want 3 BHK (60%). Focus on 3 BHK around … to get the most from your time and effort." |
| `GET /api/partner/demand/areas?code=&city=&within_days=` | `zones` [{zone, name, people}] and `areas` [{city, area, pincode, people}] big enough for a report |
| `GET /api/partner/zones?city=` | the fixed neighbourhood zones (Bengaluru: 16, ids `blr-01`…), each a set of neighbouring pincodes |

`within_days` snaps up to 30, 100, 183 or 366 (so 60 and 61 give the same answer). `/api/partner/demand` also takes `zone=`. Free radius searches are not offered (overlapping searches could
be subtracted). When a group is hidden, `bigger` gives the next bigger place with 20+ people
(`{level: "zone"|"city", name, people}`), or null.

A group code covers everything under it (`home` counts flats, villas and rentals). Errors: 401 wrong or
missing key; 503 sharing switched off; 400 a code or category that isn't on the list or isn't shared.

## The owner (admin page → Demand)

`GET /api/admin/demand?category=&city=&area=&form=&within_days=`: every category with all people and those
who agreed (groups under 5 shown as "under 5"), top cities, the chosen group across all plans, what a seller
would get, a preview of the report text, how many people agreed, and the sharing switch and minimum.
`to_grow_the_list`: each group's `.other` (or bare group) with 50+ people, with the words at least 10 of them
used in their plan titles (e.g. "tractor" ×30), so the owner can add an item in the next list version.

## Later

Individual leads (a person asking a seller to contact them) are a separate feature with its own per-plan
consent, and need the legal review first.
