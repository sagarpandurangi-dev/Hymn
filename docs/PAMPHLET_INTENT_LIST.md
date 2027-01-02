# Hymn ↔ Pamphlet intent list — draft v1 (2 Jan 2027)

One list both apps use. Hymn records what a person intends to buy or do with a **code from this
list**, never free text; Pamphlet's sellers pick the same codes for what they sell. Matching is code
to code, so "2bhk", "2 BHK flat" and "two bedroom" are all `home.buy.apartment` + `bhk: 2`.

Status: **v1 built in Hymn** (`backend/intent_list.py`: these 94 items plus the 21 group and in-between codes
they roll up to; places from India Post's pincode directory, `backend/places.py`). The owner can still add
items (a new list version). Seller sharing stays off until the legal review: `docs/PAMPHLET_SHARING.md`.

## How a record looks

| Field | What | Example |
|---|---|---|
| `code` | item from the list below | `vehicle.car` |
| attributes | fixed choices only (listed per item) | `body: suv`, `fuel: electric`, `condition: new` |
| `pincode` | the key for place (6 digits) | `560066` |
| `city` | from a fixed list with spellings mapped (Bangalore → Bengaluru) | `bengaluru` |
| `area` | fixed list per city, each area tied to its pincodes | `whitefield` |
| `budget_inr` | a number; shown to sellers only as a band | ₹10–25 L |
| `when` | a window, not a date | within 100 days / 6 months / a year / later |
| `list_version` | which version of this list | `1` |

Never in a record: name, phone, email, Hymn ID, health, anything about children, free text.

## Rules that keep the list clean without manual work

1. **Pick, never create.** The AI (or Hymn's own rules) must choose an existing code. It cannot invent one.
2. **Nothing fits → one level up.** Every group has an `.other` (e.g. `electronics.other`). The record is
   still usable at group level straight away.
3. **The list grows only from numbers.** Monthly, the admin page shows only `.other` buckets with 50+
   people, with the AI's proposed new item and the phrases behind it. One click adds it and moves the
   old records into it. Expected: a few a month, at any scale.
4. **Codes are permanent.** A code is never reused or renamed in meaning; a replaced code is retired
   and points to its successor, so sellers' saved searches keep working.
5. **Sensitive groups are never shared** (marked ✗ below), only used inside Hymn.

## Shared attribute choices

- `condition`: new · used · under_construction (home only)
- `fuel`: petrol · diesel · cng · electric · hybrid
- `bhk`: 1 · 2 · 3 · 4+ (4 or more)
- `scope`: domestic · international
- `level`: school · undergraduate · postgraduate · professional · hobby

## The list (14 groups, 94 items)

### 1. `home` — a place to live or work
| Code | Item | Attributes |
|---|---|---|
| `home.buy.apartment` | Buy a flat | bhk, condition |
| `home.buy.house` | Buy an independent house | bhk, condition |
| `home.buy.villa` | Buy a villa | bhk, condition |
| `home.buy.plot` | Buy a plot / land | — |
| `home.rent.apartment` | Rent a flat | bhk |
| `home.rent.house` | Rent a house | bhk |
| `home.rent.pg` | PG / hostel / co-living | — |
| `home.commercial.office` | Office space | buy or rent |
| `home.commercial.shop` | Shop space | buy or rent |
| `home.other` | Something else for the home | — |

### 2. `home_improvement` — make a home better
| Code | Item | Attributes |
|---|---|---|
| `home_improvement.interiors` | Full interiors | bhk |
| `home_improvement.kitchen` | Modular kitchen | — |
| `home_improvement.renovation` | Renovation / civil work | — |
| `home_improvement.painting` | Painting | — |
| `home_improvement.furniture` | Furniture | — |
| `home_improvement.solar` | Solar panels | — |
| `home_improvement.automation` | Home automation / security | — |
| `home_improvement.other` | Something else | — |

### 3. `vehicle`
| Code | Item | Attributes |
|---|---|---|
| `vehicle.car` | Car | body (hatchback · sedan · suv · muv), fuel, condition |
| `vehicle.two_wheeler` | Scooter / motorcycle | body (scooter · motorcycle), fuel, condition |
| `vehicle.commercial` | Commercial vehicle | condition |
| `vehicle.bicycle` | Bicycle / e-bike | — |
| `vehicle.other` | Something else | — |

### 4. `electronics` — gadgets and appliances
| Code | Item | Attributes |
|---|---|---|
| `electronics.phone` | Phone | condition |
| `electronics.laptop` | Laptop / computer | condition |
| `electronics.tablet` | Tablet | — |
| `electronics.tv` | TV | — |
| `electronics.refrigerator` | Refrigerator | — |
| `electronics.washing_machine` | Washing machine | — |
| `electronics.ac` | Air conditioner | — |
| `electronics.kitchen` | Kitchen appliances | — |
| `electronics.camera` | Camera | — |
| `electronics.wearable` | Watch / wearable | — |
| `electronics.other` | Something else | — |

### 5. `education` — learning something
| Code | Item | Attributes |
|---|---|---|
| `education.school_admission` | School admission | — |
| `education.degree` | College degree | level |
| `education.mba` | MBA | — |
| `education.exam_coaching` | Exam coaching (CA, CFA, UPSC, NEET…) | exam (fixed list) |
| `education.study_abroad` | Study abroad | — |
| `education.language` | A language | — |
| `education.skill_course` | Skill course (coding, design…) | — |
| `education.tuition` | Tuition for a child | — |
| `education.music_arts` | Music / dance / art classes | — |
| `education.driving` | Driving lessons | — |
| `education.other` | Something else | — |

### 6. `events` — celebrations
| Code | Item | Attributes |
|---|---|---|
| `events.wedding.venue` | Wedding venue | guests (band) |
| `events.wedding.catering` | Wedding catering | guests (band) |
| `events.wedding.photography` | Wedding photography | — |
| `events.wedding.decor` | Wedding decor | — |
| `events.wedding.planner` | Wedding planner | — |
| `events.party` | Birthday / party | guests (band) |
| `events.religious` | Pooja / religious ceremony | — |
| `events.other` | Something else | — |

### 7. `travel`
| Code | Item | Attributes |
|---|---|---|
| `travel.holiday` | Holiday | scope |
| `travel.honeymoon` | Honeymoon | scope |
| `travel.pilgrimage` | Pilgrimage | scope |
| `travel.visa` | Visa help | — |
| `travel.other` | Something else | scope |

### 8. `fashion_jewellery`
| Code | Item | Attributes |
|---|---|---|
| `fashion_jewellery.gold` | Gold jewellery | — |
| `fashion_jewellery.diamond` | Diamond jewellery | — |
| `fashion_jewellery.occasion_wear` | Occasion wear (wedding, festival) | — |
| `fashion_jewellery.other` | Something else | — |

### 9. `fitness` — active life (not health data)
| Code | Item | Attributes |
|---|---|---|
| `fitness.gym` | Gym membership | — |
| `fitness.yoga` | Yoga classes | — |
| `fitness.sport_coaching` | Sport coaching | — |
| `fitness.equipment` | Fitness equipment | — |
| `fitness.other` | Something else | — |

### 10. `home_services` — help at home
| Code | Item | Attributes |
|---|---|---|
| `home_services.movers` | Packers and movers | scope (within city · intercity) |
| `home_services.cleaning` | Deep cleaning | — |
| `home_services.pest_control` | Pest control | — |
| `home_services.repairs` | Repairs (plumbing, electrical) | — |
| `home_services.domestic_help` | Domestic help / cook | — |
| `home_services.other` | Something else | — |

### 11. `family_care` — looking after people and pets
| Code | Item | Attributes |
|---|---|---|
| `family_care.daycare` | Daycare / crèche | — |
| `family_care.elder_care` | Elder care | — |
| `family_care.pet` | Pet (adopt, care, grooming) | — |
| `family_care.other` | Something else | — |

### 12. `business` — starting or running one
| Code | Item | Attributes |
|---|---|---|
| `business.start.franchise` | Take a franchise | — |
| `business.start.shop` | Open a shop | — |
| `business.start.food` | Open a café / restaurant | — |
| `business.services.accounting` | Accountant / GST / tax filing | — |
| `business.services.legal` | Lawyer / registration | — |
| `business.services.marketing` | Marketing / website | — |
| `business.other` | Something else | — |

### 13. `finance` — ✗ not shared until the legal review (SEBI/IRDAI)
| Code | Item |
|---|---|
| `finance.home_loan` | Home loan |
| `finance.vehicle_loan` | Vehicle loan |
| `finance.education_loan` | Education loan |
| `finance.insurance.life` | Life insurance |
| `finance.insurance.health` | Health insurance |
| `finance.insurance.motor` | Motor insurance |
| `finance.other` | Something else |

### 14. Never shared (✗), used only inside Hymn
| Code | Item |
|---|---|
| `private.health` | A health goal |
| `private.child` | Planning for a child |
| `private.other` | Anything that fits nowhere above |

## Where it comes from in Hymn

- Life plans (today's `demand.py` intent, moved onto these codes; the 12 old categories map across).
- Later, with the person's "yes": brain dump and wishlist items that are purchases.

## Open for the owner

- Anything missing that Pamphlet's first sellers sell? (Add now: it's cheap before launch.)
- Cities for v1: Bengaluru only, or the top 10?


## Version 2 — everyday items (owner approved, 2 Jan 2027)

For spotting everyday needs in what people write and booking them through Pamphlet with a tap
(design: `troika-contracts/architecture/INFERENCE_AND_BOOKING.md`; the booking itself is not built).

| Group | Items |
|---|---|
| `personal_care` | `salon` (haircut, shave), `parlour` (facial, waxing), `bridal_makeup`, `other` |
| `vehicle_services` | `wash`, `repair` (service, puncture), `other` |
| `food` | `meal_plan` (tiffin, meal card), `catering_small`, `other` |
| `fashion` | `tailoring` (stitching, alterations), `other` |
| `daily_needs` | `grocery` (kirana), `accessories` (screen guard, phone cover), `other` |
| `religious` | `pooja` (archak, purohit, homa), `other` |

All shared (counted for sellers under the same rules). Home repairs and cleaning stay under
`home_services` (v1).
