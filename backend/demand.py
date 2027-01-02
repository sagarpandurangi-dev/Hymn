"""What people are planning, counted anonymously, for local sellers (through Pamphlet).

Every plan gets an ``intent``: what it is (property, car, wedding…), its form
(3 BHK, SUV…), budget, where (city, area, pincode) and when (the plan's target
date). The planner fills it while talking; ``classify`` fills what it can from
the title and template for the rest; the person can correct it.

Two audiences:
- **The owner (admin page)**: counts across all plans. Groups under 5 show as
  "fewer than 5".
- **Sellers (Pamphlet)**: only people who switched on "Help local sellers
  understand what people are planning" (off by default), only groups of at
  least ``demand_min_count`` (20), never names, contact details, notes or
  single plans, never health or family-planning plans, and only while the owner's
  ``demand_sharing_on`` switch is on (off until a lawyer has reviewed it). Every
  pull is logged.

Individual leads (a person asking to be contacted by a seller) are a separate,
later feature with its own per-plan consent.
"""
from __future__ import annotations

import hmac
import os
import re
import statistics
from collections import Counter
from datetime import date as date_type, datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field

import display
import intent_list
import metering
import places
from admin import require_admin
from deps import get_current_user, get_db

demand_router = APIRouter(prefix="/demand", tags=["demand"])
demand_admin_router = APIRouter(prefix="/admin/demand", tags=["admin"])
partner_router = APIRouter(prefix="/partner", tags=["partner"])

CONSENT_VERSION = "2026-11-22"
CONSENT_TEXT = ("Help local sellers understand what people are planning. Hymn counts your plans anonymously — "
                "what it is, its size, budget range, area and when — in reports to sellers near you, only in "
                "groups of many people. Never your name, number or anything else. You can turn this off any time.")

CATEGORIES = {
    "property": {"label": "a home", "verb": "buy", "forms": ["1 BHK", "2 BHK", "3 BHK", "4 BHK+", "Villa", "Plot",
                                                          "Commercial"]},
    "car": {"label": "a car", "verb": "buy", "forms": ["Hatchback", "Sedan", "SUV", "Electric", "Used"]},
    "two_wheeler": {"label": "a two-wheeler", "verb": "buy", "forms": ["Scooter", "Motorcycle", "Electric"]},
    "wedding": {"label": "a wedding", "verb": "plan", "forms": []},
    "education": {"label": "a course", "verb": "join", "forms": []},
    "travel": {"label": "a trip", "verb": "take", "forms": ["Domestic", "International"]},
    "gadget": {"label": "a gadget", "verb": "buy", "forms": ["Phone", "Laptop", "TV", "Appliance"]},
    "renovation": {"label": "a home renovation", "verb": "do", "forms": ["Interiors", "Kitchen", "Repairs"]},
    "business": {"label": "a business", "verb": "start", "forms": []},
    "health": {"label": "a health goal", "verb": "reach", "forms": []},
    "child": {"label": "a child", "verb": "plan for", "forms": []},
    "other": {"label": "something else", "verb": "do", "forms": []},
}
NEVER_SHARED = {"health", "child", "other"}       # sensitive or meaningless to sellers
ADMIN_MIN = 5
# Sellers see counts rounded down to a multiple of this, so overlapping questions can't single anyone out.
SELLER_ROUND = 5
# The list grows from numbers: a group's ".other" (or a bare group) with this many people is shown to the
# owner with the words many of them used, to add a new item in the next version of the list.
GROW_AT = 50
WORD_MIN_PEOPLE = 10
_TEMPLATE_CODE = {"house": "home.buy", "wedding": "events.wedding", "first_child": "private.child"}
_AMOUNT = re.compile(r"(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(cr|crore|crores|l|lakh|lakhs|lac|k)\b", re.I)


def _amount_in(text: str) -> Optional[int]:
    m = _AMOUNT.search(text or "")
    if not m:
        return None
    n, unit = float(m.group(1)), m.group(2).lower()
    mult = 10_000_000 if unit.startswith("cr") else 1_000 if unit == "k" else 100_000
    return int(n * mult)


def form_of(code: str, attrs: dict) -> str:
    """The short size/type words older screens show ("3 BHK", "SUV", "Villa", "Electric")."""
    if attrs.get("bhk"):
        return f"{attrs['bhk']} BHK"
    if code in ("home.buy.villa", "home.buy.plot"):
        return code.rsplit(".", 1)[1].capitalize()
    body = attrs.get("car_body") or attrs.get("two_wheeler_body")
    if body:
        return body.upper() if body in ("suv", "muv") else body.capitalize()
    if attrs.get("fuel") == "electric":
        return "Electric"
    if attrs.get("condition") == "used":
        return "Used"
    if attrs.get("scope"):
        return attrs["scope"].capitalize()
    return ""


def classify(plan: dict) -> dict:
    """Best guess from the plan itself (used when the planner or the person gave nothing)."""
    text = f"{plan.get('title', '')} {plan.get('for_what', '')}"
    code, attrs = intent_list.guess(text)
    template = _TEMPLATE_CODE.get(plan.get("template") or "")
    if template and not intent_list.within(code, template):
        code, attrs = template, intent_list.clean_attrs(template, attrs)
    return {"code": code, "attrs": attrs, "category": intent_list.old_category(code), "form": form_of(code, attrs),
            "budget_inr": _amount_in(text), "source": "guess"}


def clean_intent(plan: dict, given: Optional[dict]) -> dict:
    """The intent to store: a code from the intent list with its fixed attributes, a budget, and a place
    from the pincode directory. What the planner / person said wins; the plan's words fill the rest;
    anything not on the list (a code, an attribute, a place) is dropped, never stored as typed."""
    guess = classify(plan)
    g = given or {}
    code = intent_list.valid(g.get("code"))
    attrs: dict = {}
    if code:
        attrs = dict(g.get("attrs") or {})
    elif g.get("category") in CATEGORIES:
        code, attrs = intent_list.from_old(g["category"], g.get("form"))
    if code and intent_list.within(guess["code"], code) and guess["code"] != code:
        code = guess["code"]                                   # "property" + "Buy a 2 BHK" → a flat
    if not code:
        code = guess["code"]
    # Size/type words: the given form, then the plan's own words; only fixed values survive.
    from_form = intent_list.guess(f"{g.get('form') or ''} {code.replace('_', ' ')}")[1] if g.get("form") else {}
    attrs = intent_list.clean_attrs(code, {**(guess["attrs"] if code == guess["code"] or intent_list.within(
        guess["code"], code) else {}), **from_form, **attrs})
    try:
        budget = int(float(g["budget_inr"])) if g.get("budget_inr") not in (None, "") else guess["budget_inr"]
    except (TypeError, ValueError):
        budget = guess["budget_inr"]
    place = places.resolve(g.get("pincode"), g.get("city"), g.get("area"))
    return {"code": code, "attrs": attrs, "category": intent_list.old_category(code), "form": form_of(code, attrs),
            "budget_inr": budget if budget and budget > 0 else None,
            "pincode": place["pincode"], "area": place["area"], "city": place["city"],
            "district": place["district"], "state": place["state"], "zone": place["zone"],
            "list_version": intent_list.LIST_VERSION, "source": "planner" if given else "guess"}


def intent_of(plan: dict) -> dict:
    """The plan's intent, moved onto the intent list if it was stored before the list existed."""
    it = plan.get("intent")
    if not it:
        return clean_intent(plan, None)
    if not it.get("code"):
        return {**clean_intent(plan, it), "source": it.get("source", "planner")}
    return it


# ---------------------------------------------------------------------------
# Counting
# ---------------------------------------------------------------------------

def _days_until(target: Optional[str], today: date_type) -> Optional[int]:
    try:
        return (date_type.fromisoformat(str(target)[:10]) - today).days
    except (TypeError, ValueError):
        return None


BUDGET_BANDS = [(0, 500_000), (500_000, 1_000_000), (1_000_000, 2_500_000), (2_500_000, 5_000_000),
                (5_000_000, 10_000_000), (10_000_000, 20_000_000), (20_000_000, None)]


def _band(n: int) -> str:
    for lo, hi in BUDGET_BANDS:
        if n >= lo and (hi is None or n < hi):
            return f"{display.money(lo)}–{display.money(hi)}" if hi else f"{display.money(lo)}+"
    return ""


async def _rows(db, today: date_type, shareable_only: bool) -> List[dict]:
    consent = None
    if shareable_only:
        consent = {u["id"] async for u in db.users.find({"demand_sharing.on": True}, {"_id": 0, "id": 1})}
    out = []
    async for p in db.life_plans.find({"status": "active"}, {"_id": 0}):
        if consent is not None and p["user_id"] not in consent:
            continue
        it = intent_of(p)
        if shareable_only and (it["category"] in NEVER_SHARED or not intent_list.shareable(it["code"])):
            continue
        days = _days_until(p.get("target_date"), today)
        if days is None or days < 0:
            continue
        zone = places.zone_of(it.get("pincode"))
        row = {**it, "user_id": p["user_id"], "days": days, "zone": zone["id"] if zone else ""}
        if not shareable_only:
            row["_title"] = p.get("title") or ""          # only ever counted across many people (admin)
        out.append(row)
    return out


def _match(rows: List[dict], category: Optional[str], city: Optional[str], area: Optional[str],
           form: Optional[str], within_days: Optional[int], code: Optional[str] = None,
           pincode: Optional[str] = None, zone: Optional[str] = None) -> List[dict]:
    def eq(a, b):
        return not b or (a or "").lower() == b.strip().lower()
    want_city = places.city_name(city) or city if city else None
    return [r for r in rows if eq(r["category"], category) and eq(r["city"], want_city) and eq(r["area"], area)
            and eq(r["form"], form) and (within_days is None or r["days"] <= within_days)
            and (not code or intent_list.within(r["code"], code)) and eq(r.get("pincode"), pincode)
            and eq(r.get("zone"), zone)]


def _seller_count(n: int) -> int:
    return n - n % SELLER_ROUND


def summarise(rows: List[dict], min_count: int, within_days: Optional[int] = None) -> dict:
    """One group: how many people (each counted once), when, budget, forms, areas. Small groups are hidden."""
    people = {r["user_id"] for r in rows}
    n = len(people)
    if n < min_count:
        return {"people": None, "hidden": True, "note": f"fewer than {min_count}"}
    budgets = [r["budget_inr"] for r in rows if r.get("budget_inr")]
    forms = Counter(r["form"] for r in rows if r.get("form"))
    areas = Counter((r["area"] or r["city"]) for r in rows if r.get("area") or r.get("city"))
    when = Counter("within 100 days" if r["days"] <= 100 else "within 6 months" if r["days"] <= 183
                   else "within a year" if r["days"] <= 366 else "later" for r in rows)
    out = {"people": n, "hidden": False,
           "when": {k: when.get(k, 0) for k in ("within 100 days", "within 6 months", "within a year", "later")},
           "budget": None, "forms": [], "areas": []}
    if len(budgets) >= min(3, min_count):
        avg = sum(budgets) / len(budgets)
        out["budget"] = {"average_inr": int(avg), "average": display.money(avg), "median": display.money(statistics.median(budgets)),
                         "most_common_range": Counter(_band(b) for b in budgets).most_common(1)[0][0],
                         "with_budget": len(budgets)}
    total_forms = sum(forms.values())
    out["forms"] = [{"form": f, "share": round(100 * c / total_forms), "count": c} for f, c in forms.most_common(4)]
    # Areas only when that area alone is a big enough group.
    out["areas"] = [{"area": a, "people": c} for a, c in areas.most_common(10) if c >= min_count]
    return out


def report_text(category: str, where: str, within_days: Optional[int], s: dict, code: Optional[str] = None) -> str:
    """'120 people would like to buy a home in Whitefield, Bengaluru within 100 days. Average budget ₹1 Cr. …'"""
    if s.get("hidden"):
        return ""
    if code and code in intent_list.LIST:
        c = {"verb": intent_list.LIST[code]["verb"], "label": intent_list.describe(code)}
    else:
        c = CATEGORIES.get(category, CATEGORIES["other"])
    when = f" within {within_days} days" if within_days else ""
    place = f" in {where}" if where else ""
    lines = [f"{s['people']} people would like to {c['verb']} {c['label']}{place}{when}."]
    if s.get("budget") and s["budget"].get("average"):
        lines.append(f"Average budget: {s['budget']['average']}; most are in the {s['budget']['most_common_range']} range.")
    elif s.get("budget"):
        lines.append(f"Most budgets are in the {s['budget']['most_common_range']} range.")
    if s.get("forms"):
        top = s["forms"][0]
        lines.append(f"Most want {top['form']} ({top['share']}%).")
        focus = top["form"] + (f" around {s['budget']['most_common_range']}" if s.get("budget") else "")
        lines.append(f"Focus on {focus} to get the most from your time and effort.")
    return " ".join(lines)


# ---------------------------------------------------------------------------
# The person's side: consent and correcting a plan's details
# ---------------------------------------------------------------------------

class Consent(BaseModel):
    on: bool


class IntentIn(BaseModel):
    code: Optional[str] = Field(default=None, max_length=80)          # from the intent list
    attrs: Optional[Dict[str, str]] = None
    category: Optional[str] = None
    form: Optional[str] = Field(default=None, max_length=30)
    budget_inr: Optional[float] = Field(default=None, ge=0, le=10_000_000_000)
    city: Optional[str] = Field(default=None, max_length=60)
    area: Optional[str] = Field(default=None, max_length=60)
    pincode: Optional[str] = Field(default=None, max_length=10)


@demand_router.get("/consent")
async def get_consent(current_user: dict = Depends(get_current_user)):
    c = current_user.get("demand_sharing") or {}
    return {"on": bool(c.get("on")), "since": c.get("at"), "text": CONSENT_TEXT, "version": CONSENT_VERSION}


@demand_router.put("/consent")
async def set_consent(body: Consent, current_user: dict = Depends(get_current_user)):
    db = get_db()
    now = datetime.now(timezone.utc).isoformat()
    await db.users.update_one({"id": current_user["id"]}, {"$set": {"demand_sharing": {
        "on": body.on, "at": now, "version": CONSENT_VERSION}}})
    await db.consent_log.insert_one({"user_id": current_user["id"], "kind": "demand_sharing", "on": body.on,
                                     "consent_text_version": CONSENT_VERSION, "created_at": now})
    return {"on": body.on, "since": now, "text": CONSENT_TEXT, "version": CONSENT_VERSION}


@demand_router.get("/options")
async def options():
    return {"categories": [{"key": k, "label": v["label"], "forms": v["forms"]} for k, v in CATEGORIES.items()],
            "list": intent_list.options(), "list_version": intent_list.LIST_VERSION,
            "place_attribution": places.ATTRIBUTION}


@demand_router.get("/places")
async def find_places(q: str = Query(..., min_length=2, max_length=60), city: Optional[str] = None):
    """Pick a place: a pincode ("560066") or an area name ("Whitefield", with an optional city)."""
    if re.fullmatch(r"\s*\d{6}\s*", q):
        hit = places.lookup(q)
        return {"places": [hit] if hit else []}
    return {"places": places.find(q, city)}


@demand_router.patch("/plans/{plan_id}")
async def set_plan_intent(plan_id: str, body: IntentIn, current_user: dict = Depends(get_current_user)):
    """Correct what a plan is, its size, budget and where (e.g. 3 BHK, ₹1 Cr, Whitefield, Bengaluru)."""
    db = get_db()
    plan = await db.life_plans.find_one({"id": plan_id, "user_id": current_user["id"]}, {"_id": 0})
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    if body.category and body.category not in CATEGORIES:
        raise HTTPException(status_code=400, detail=f"category must be one of {sorted(CATEGORIES)}")
    if body.code and not intent_list.valid(body.code):
        raise HTTPException(status_code=400, detail="code must be on the intent list (GET /api/demand/options)")
    change = body.model_dump(exclude_none=True)
    merged = {**intent_of(plan), **change}
    if "category" in change and "code" not in change:
        merged.pop("code", None)                              # a new old-style category replaces the code
    if ("code" in change or "category" in change) and "attrs" not in change:
        merged.pop("attrs", None)
    if ("pincode" in change or "area" in change) and "pincode" not in change:
        merged.pop("pincode", None)                           # a new area without a pincode: look it up again
    if "form" in change and "attrs" not in change:
        merged.pop("attrs", None)
    intent = {**clean_intent(plan, merged), "source": "person"}
    await db.life_plans.update_one({"id": plan_id}, {"$set": {"intent": intent}})
    return {"plan_id": plan_id, "intent": intent}


# ---------------------------------------------------------------------------
# The owner's view
# ---------------------------------------------------------------------------

_STOP = set("a an the to for in of on and or my our we i buy get new plan plans want some with from at by "
            "this that next year month".split())


def grow_buckets(rows: List[dict]) -> List[dict]:
    """Where the list needs a new item: a group's ".other" or a bare group code with at least GROW_AT
    people, with the words at least WORD_MIN_PEOPLE different people used (never anyone's own words)."""
    out = []
    for code in intent_list.LIST:
        leafless = code.endswith(".other") or "." not in code
        if not leafless:
            continue
        mine = [r for r in rows if r["code"] == code]
        people = {r["user_id"] for r in mine}
        if len(people) < GROW_AT:
            continue
        by_word: Dict[str, set] = {}
        for r in mine:
            for w in set(re.findall(r"[a-z][a-z0-9]{2,}", (r.get("_title") or "").lower())) - _STOP:
                by_word.setdefault(w, set()).add(r["user_id"])
        words = sorted(((w, len(u)) for w, u in by_word.items() if len(u) >= WORD_MIN_PEOPLE), key=lambda x: -x[1])
        out.append({"code": code, "people": len(people),
                    "common_words": [{"word": w, "people": n} for w, n in words[:10]]})
    return sorted(out, key=lambda x: -x["people"])


@demand_admin_router.get("")
async def admin_demand(category: Optional[str] = None, city: Optional[str] = None, area: Optional[str] = None,
                       form: Optional[str] = None, within_days: Optional[int] = Query(None, ge=1, le=3650),
                       admin: dict = Depends(require_admin)):
    db = get_db()
    today = date_type.today()
    s = await metering.get_settings(db)
    vendor_min = int(s["demand_min_count"])
    everyone = await _rows(db, today, shareable_only=False)
    sharable = await _rows(db, today, shareable_only=True)
    by_cat = []
    for key in CATEGORIES:
        all_n = len({r["user_id"] for r in everyone if r["category"] == key})
        share_n = len({r["user_id"] for r in sharable if r["category"] == key})
        if all_n:
            by_cat.append({"category": key, "label": CATEGORIES[key]["label"],
                           "people": all_n if all_n >= ADMIN_MIN else None, "shareable_people": share_n
                           if share_n >= ADMIN_MIN else None, "never_shared": key in NEVER_SHARED})
    cities = Counter()
    for r in everyone:
        if r["city"] and (not category or r["category"] == category):
            cities[r["city"]] += 1
    picked = _match(everyone, category, city, area, form, within_days)
    picked_share = _match(sharable, category, city, area, form, within_days)
    where = ", ".join(x for x in (area, city) if x)
    vendor = summarise(picked_share, vendor_min, within_days)
    consenting = await db.users.count_documents({"demand_sharing.on": True})
    return {
        "to_grow_the_list": grow_buckets(everyone),
        "categories": sorted(by_cat, key=lambda x: -(x["people"] or 0)),
        "cities": [{"city": c, "plans": n} for c, n in cities.most_common(15) if n >= ADMIN_MIN],
        "selection": {"category": category, "city": city, "area": area, "form": form, "within_days": within_days},
        "all_plans": summarise(picked, ADMIN_MIN, within_days),
        "for_sellers": vendor,
        "report_preview": report_text(category or "other", where, within_days, vendor) if category else "",
        "people_sharing": consenting,
        "sharing_on": bool(s["demand_sharing_on"]), "vendor_min": vendor_min,
        "categories_never_shared": sorted(NEVER_SHARED),
    }


# ---------------------------------------------------------------------------
# Pamphlet's side
# ---------------------------------------------------------------------------

async def _partner_ok(db, key: Optional[str]) -> dict:
    expected = os.environ.get("HYMN_PARTNER_KEY", "")
    if not expected or not key or not hmac.compare_digest(key.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Not a Hymn partner")
    s = await metering.get_settings(db)
    if not s["demand_sharing_on"]:
        raise HTTPException(status_code=503, detail="Demand reports are switched off")
    return s


def _shared_code_or_category(code: Optional[str], category: Optional[str]) -> Optional[str]:
    if code:
        c = intent_list.valid(code)
        if not c or c != code.strip().lower() or not intent_list.shareable(c):
            raise HTTPException(status_code=400, detail="That code isn't on the list or isn't shared")
        return c
    if not category:
        raise HTTPException(status_code=400, detail="Give a code from the intent list (or an old category)")
    if category not in CATEGORIES or category in NEVER_SHARED:
        raise HTTPException(status_code=400, detail="That category isn't shared")
    return None


def _for_seller(summary: dict, vmin: int) -> dict:
    """Counts rounded down to a multiple of SELLER_ROUND (so comparing two questions can't single anyone out)."""
    if summary.get("hidden"):
        return summary
    out = {**summary, "people": _seller_count(summary["people"]),
           "areas": [{**a, "people": _seller_count(a["people"])} for a in summary.get("areas", [])]}
    if out.get("when"):
        out["when"] = {k: _seller_count(v) for k, v in out["when"].items()}
    # No exact budget figures: an average and a count of budgets let two questions that differ by one plan
    # give away that person's exact budget (security review, 2 Jan 2027). Only the most common range, and
    # only when enough people gave one.
    b = summary.get("budget")
    out["budget"] = ({"most_common_range": b["most_common_range"]}
                     if b and b.get("with_budget", 0) >= vmin else None)
    out["forms"] = [{"form": f["form"], "share": int(round(f["share"] / 10.0) * 10)}
                    for f in summary.get("forms", []) if f.get("count", 0) >= SELLER_ROUND]
    return out


# Sellers ask "within how many days" from these windows only, so windows one day apart can't be compared.
SELLER_WINDOWS = (30, 100, 183, 366)


def _seller_window(days: Optional[int]) -> Optional[int]:
    if days is None:
        return None
    return next((w for w in SELLER_WINDOWS if days <= w), None)


def _bigger_area(rows: List[dict], category, code, form, within_days, pincode, area, zone, city,
                 vmin: int) -> Optional[dict]:
    """When a small place is hidden, the next bigger place that has enough people (zone, then city):
    {level, name, people}. Never a number under the minimum."""
    place = places.lookup(pincode) if pincode else None
    zid = (zone or {}).get("id") or (place or {}).get("zone") or ""
    if not zid and area:
        found = places.find(area, city, limit=1)
        zid = found[0]["zone"] if found else ""
    town = (zone or {}).get("city") or (place or {}).get("city") or places.city_name(city) or ""
    steps = []
    if zid and (pincode or area):
        steps.append(("zone", zid, places.zone(zid)["name"]))
    if town and (pincode or area or zone):
        steps.append(("city", town, town))
    for level, key, name in steps:
        picked = _match(rows, category, town if level == "city" else None, None, form, within_days, code=code,
                        zone=key if level == "zone" else None)
        n = len({r["user_id"] for r in picked})
        if n >= vmin:
            return {"level": level, "name": name, "people": _seller_count(n)}
    return None


@partner_router.get("/zones")
async def partner_zones(city: Optional[str] = None, x_hymn_partner_key: Optional[str] = Header(default=None)):
    """The fixed neighbourhood zones sellers can ask by (each a set of neighbouring pincodes)."""
    await _partner_ok(get_db(), x_hymn_partner_key)
    return {"zones": places.zones(city)}


@partner_router.get("/demand")
async def partner_demand(code: Optional[str] = None, category: Optional[str] = None, city: Optional[str] = None,
                         area: Optional[str] = None, pincode: Optional[str] = None, zone: Optional[str] = None,
                         form: Optional[str] = None, within_days: Optional[int] = Query(None, ge=1, le=3650),
                         x_hymn_partner_key: Optional[str] = Header(default=None)):
    """For Pamphlet: one anonymous demand report (only people who agreed, only big enough groups).
    Ask by ``code`` from the intent list (e.g. vehicle.car; a group code covers everything under it)."""
    db = get_db()
    s = await _partner_ok(db, x_hymn_partner_key)
    code = _shared_code_or_category(code, category)
    within_days = _seller_window(within_days)
    z = places.zone(zone) if zone else None
    if zone and not z:
        raise HTTPException(status_code=400, detail="Unknown zone (GET /api/partner/zones)")
    everyone = await _rows(db, date_type.today(), shareable_only=True)
    cat = category if not code else None
    rows = _match(everyone, cat, city, area, form, within_days, code=code, pincode=pincode,
                  zone=z["id"] if z else None)
    vmin = int(s["demand_min_count"])
    summary = _for_seller(summarise(rows, vmin, within_days), vmin)
    if summary.get("hidden"):
        summary["bigger"] = _bigger_area(everyone, cat, code, form, within_days, pincode, area, z, city, vmin)
    where = ", ".join(x for x in (area or (places.lookup(pincode) or {}).get("area") or (z or {}).get("name"),
                                  places.city_name(city) or city or (z or {}).get("city")) if x)
    await db.partner_requests.insert_one({"at": datetime.now(timezone.utc).isoformat(), "code": code,
                                          "category": category, "city": city, "area": area, "pincode": pincode,
                                          "zone": zone,
                                          "form": form, "within_days": within_days, "people": summary.get("people")})
    return {"code": code, "category": category, "city": city, "area": area, "pincode": pincode, "zone": zone,
            "form": form,
            "within_days": within_days, "list_version": intent_list.LIST_VERSION, **summary,
            "text": report_text(category or "other", where, within_days, summary, code=code)}


@partner_router.get("/demand/areas")
async def partner_areas(code: Optional[str] = None, category: Optional[str] = None, city: Optional[str] = None,
                        within_days: Optional[int] = Query(None, ge=1, le=3650),
                        x_hymn_partner_key: Optional[str] = Header(default=None)):
    """For Pamphlet: where there's enough demand to send a report (areas with at least the minimum)."""
    db = get_db()
    s = await _partner_ok(db, x_hymn_partner_key)
    code = _shared_code_or_category(code, category)
    within_days = _seller_window(within_days)
    rows = _match(await _rows(db, date_type.today(), shareable_only=True), category if not code else None, city,
                  None, None, within_days, code=code)
    groups: Dict[tuple, set] = {}
    for r in rows:
        if r["city"]:
            groups.setdefault((r["city"], r["area"], r.get("pincode") or ""), set()).add(r["user_id"])
    vmin = int(s["demand_min_count"])
    by_zone: Dict[str, set] = {}
    for r in rows:
        if r.get("zone"):
            by_zone.setdefault(r["zone"], set()).add(r["user_id"])
    zone_rows = sorted(({"zone": zid, "name": places.zone(zid)["name"], "people": _seller_count(len(u))}
                        for zid, u in by_zone.items() if len(u) >= vmin), key=lambda x: -x["people"])
    return {"code": code, "category": category, "zones": zone_rows, "areas": sorted(
        ({"city": c, "area": a, "pincode": p, "people": _seller_count(len(u))}
         for (c, a, p), u in groups.items() if len(u) >= vmin), key=lambda x: -x["people"])}
