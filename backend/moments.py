"""What needs you: the moments Today leads with.

Hymn shouldn't wait to be opened and read like a report. It should show up
when something matters, with one clear next step. This gathers those moments
from every area:

* money: a payment due within a week (or up to a week late), a yearly bill
  due this month, a loan EMI due within a week, expected money that should
  have arrived ("Did your salary arrive?");
* plans: an accepted plan that has slipped to short;
* people: a birthday or occasion within a week;
* learning: an exam within 30 days;
* work: an appraisal within 3 weeks, leave that expires within 30 days;
* health (only with consent): a check-up that's overdue or due within 2 weeks.

Each moment: ``key``, ``kind``, ``area``, ``title``, ``detail``, ``when``
(words), ``days`` (from today; negative = late), ``screen`` + ``params`` to
open, and ``action`` when one tap can settle it (``label``, ``method``,
``path``, ``body``), e.g. "Paid" marks a planned payment done. Late and
soonest first. Nothing is stored: a moment goes away once it's done.
"""
from __future__ import annotations

import logging
from datetime import date as date_type, datetime, timedelta
from decimal import Decimal
from typing import List, Optional

import display

log = logging.getLogger(__name__)

MONEY_AHEAD_DAYS = 7
MONEY_LATE_DAYS = 7
INCOME_LATE_DAYS = 5
PEOPLE_AHEAD_DAYS = 7
EXAM_AHEAD_DAYS = 30
APPRAISAL_AHEAD_DAYS = 21
LEAVE_AHEAD_DAYS = 30
CHECKUP_AHEAD_DAYS = 14
LIMIT = 5

# On the same day, what can be settled now comes first.
_AREA_ORDER = {"money": 0, "plans": 1, "family": 2, "work": 3, "learning": 4, "health": 5}


def _when(d: date_type, today: date_type) -> str:
    gap = (d - today).days
    if gap < -1:
        return f"{-gap} days late"
    if gap < 0:
        return "Yesterday"
    words = display.day(d, today)
    return words if gap < 7 else f"In {gap} days" if gap <= 31 else words


def _d(value) -> Optional[date_type]:
    try:
        return date_type.fromisoformat(str(value)[:10]) if value else None
    except ValueError:
        return None


def _money(amount, currency: str) -> str:
    return display.money(amount, currency or "INR")


async def _money_moments(db, user: dict, today: date_type) -> List[dict]:
    import planned_money

    out = []
    month = today.isoformat()[:7]
    for i in await planned_money.load_items(db, user["id"]):
        if i["status"] != "active" or i["certainty"] != "sure":
            continue
        left = max(i["amount"] - i["done_amount"], Decimal(0))
        native = i.get("source") == "planned"
        if i["direction"] == "out" and i["purpose"] not in ("saving", "investment"):
            if i["repeat"] == "once" and left > 0:
                due = _d(i.get("date"))
                if due and -MONEY_LATE_DAYS <= (due - today).days <= MONEY_AHEAD_DAYS:
                    out.append({
                        "key": f"pay:{i['id']}", "kind": "payment_due", "area": "money",
                        "title": i["title"] or "A payment", "detail": _money(left, i["currency"]),
                        "when": _when(due, today), "days": (due - today).days,
                        "screen": "finance/planned", "params": {"item_id": i["id"]},
                        "action": {"label": "Paid", "method": "PATCH", "path": f"/api/planned-money/{i['id']}",
                                   "body": {"status": "done", "done_amount": format(i["amount"], "f")}}
                        if native else None})
            elif i["repeat"] == "yearly" and (i.get("start_month") or "")[5:7] == month[5:7] \
                    and (i.get("start_month") or "") <= month and not (i.get("end_month") and i["end_month"] < month):
                out.append({
                    "key": f"yearly:{i['id']}:{month}", "kind": "yearly_due", "area": "money",
                    "title": i["title"] or "A yearly payment", "detail": f"{_money(i['amount'], i['currency'])} · yearly",
                    "when": "This month", "days": MONEY_AHEAD_DAYS,
                    "screen": "finance/planned", "params": {"item_id": i["id"]}, "action": None})
        elif i["direction"] == "in" and i["repeat"] == "once" and left > 0:
            due = _d(i.get("date"))
            if due and -INCOME_LATE_DAYS <= (due - today).days <= 0:
                path = (f"/api/planned-money/{i['id']}" if native else
                        f"/api/finance/expected-income/{i['id']}/received" if i.get("source") == "expected_income"
                        else None)
                out.append({
                    "key": f"income:{i['id']}", "kind": "income_expected", "area": "money",
                    "title": f"Did {i['title'] or 'the money'} arrive?", "detail": _money(left, i["currency"]),
                    "when": _when(due, today), "days": (due - today).days,
                    "screen": "finance/planned", "params": {"item_id": i["id"]},
                    "action": None if not path else {
                        "label": "Arrived", "method": "PATCH" if native else "POST", "path": path,
                        "body": {"status": "done", "done_amount": format(i["amount"], "f")} if native else {}}})
    return out


async def _emi_moments(db, user: dict, today: date_type) -> List[dict]:
    import life_objects

    out = []
    async for o in db.life_objects.find({"user_id": user["id"], "type": "liability", "ended_on": None}, {"_id": 0}):
        for row in life_objects.loan_schedule(o):
            due = _d(row["date"])
            if due and 0 <= (due - today).days <= MONEY_AHEAD_DAYS:
                out.append({
                    "key": f"emi:{o['id']}:{row['date'][:10]}", "kind": "emi_due", "area": "money",
                    "title": f"{o.get('name') or 'Loan'} EMI", "detail": _money(row["emi"], o.get("currency")),
                    "when": _when(due, today), "days": (due - today).days,
                    "screen": "life-objects", "params": {"id": o["id"]}, "action": None})
                break
    return out


async def _plan_moments(db, user: dict, today: date_type, now: datetime) -> List[dict]:
    import life_plans

    out = []
    plans = await db.life_plans.find({"user_id": user["id"], "status": "active",
                                      "accepted_statuses": {"$exists": True}}, {"_id": 0}).to_list(length=None)
    for plan in plans:
        drift = (await life_plans.benchmark(db, user["id"], plan, today, now))["drift"]
        if not drift:
            continue
        first = drift[0]
        gap = first.get("gap")
        short = f" — short by {_money(gap, 'INR')}" if gap not in (None, "0", 0) and first.get("kind") == "money" else ""
        out.append({
            "key": f"plan:{plan['id']}", "kind": "plan_slipping", "area": "plans",
            "title": f"{plan['title']} needs attention", "detail": f"{first['what']} has slipped{short}.",
            "when": "Now", "days": 0, "screen": "planner", "params": {"plan_id": plan["id"]}, "action": None})
    return out


async def _people_moments(db, user: dict, today: date_type) -> List[dict]:
    from relationships import days_coming

    out = []
    async for p in db.people.find({"user_id": user["id"]}, {"_id": 0}):
        for c in days_coming(p, today, PEOPLE_AHEAD_DAYS):
            on = date_type.fromisoformat(c["on"])
            bits = []
            if c.get("years") and c["label"].lower() == "birthday":
                bits.append(f"Turns {c['years']}")
            elif c.get("years"):
                bits.append(f"{c['years']} years")
            if c.get("gift_budget"):
                bits.append(f"gift budget {display.money(c['gift_budget'])}")
            out.append({
                "key": f"day:{c['person_id']}:{c['label']}:{c['on']}", "kind": "person_day", "area": "family",
                "title": f"{c['name']}'s {c['label'].lower()}", "detail": " · ".join(bits),
                "when": _when(on, today), "days": c["in_days"],
                "screen": "people", "params": {"person_id": c["person_id"]}, "action": None})
    return out


async def _exam_moments(db, user: dict, today: date_type) -> List[dict]:
    from learning import stage_date

    out = []
    async for j in db.learning_journeys.find({"user_id": user["id"], "status": "active"}, {"_id": 0}):
        for st in (j.get("structure") or {}).get("stages", []):
            on = stage_date(j, st)
            if on and 0 <= (on - today).days <= EXAM_AHEAD_DAYS:
                out.append({
                    "key": f"exam:{j['id']}:{st['key']}", "kind": "exam_soon", "area": "learning",
                    "title": f"{st.get('name') or 'Exam'} exam", "detail": j.get("title") or "",
                    "when": _when(on, today), "days": (on - today).days,
                    "screen": "learning", "params": {"journey_id": j["id"]}, "action": None})
    return out


async def _work_moments(db, user: dict, today: date_type) -> List[dict]:
    import work

    out = []
    uid = user["id"]
    async for r in db.work_roles.find({"user_id": uid, "ended_on": None}, {"_id": 0}):
        name = r.get("organisation") or r.get("title") or "work"
        ap = _d(r.get("next_appraisal"))
        if ap and 0 <= (ap - today).days <= APPRAISAL_AHEAD_DAYS:
            wins = await db.work_wins.count_documents({"user_id": uid, "role_id": r["id"]})
            out.append({
                "key": f"appraisal:{r['id']}:{ap.isoformat()}", "kind": "appraisal_soon", "area": "work",
                "title": f"Appraisal at {name}",
                "detail": f"{wins} win{'s' if wins != 1 else ''} logged. Add any you remember.",
                "when": _when(ap, today), "days": (ap - today).days,
                "screen": "work", "params": {"role_id": r["id"]}, "action": None})
        if r.get("type") in work.EMPLOYED:
            leaves = await db.work_leave.find({"user_id": uid, "role_id": r["id"]}, {"_id": 0}).to_list(length=None)
            for b in work.leave_balances(r, leaves, today):
                ends = _d(b["year_ends"])
                if b.get("expiring") and ends and 0 <= (ends - today).days <= LEAVE_AHEAD_DAYS:
                    out.append({
                        "key": f"leave:{r['id']}:{b['type']}:{b['year_ends']}", "kind": "leave_expiring",
                        "area": "work", "title": f"{b['expiring']:g} {b['label'].lower()} days expire",
                        "detail": "A good time to plan a break.", "when": _when(ends, today),
                        "days": (ends - today).days, "screen": "work", "params": {"role_id": r["id"]},
                        "action": None})
    return out


async def _health_moments(db, user: dict, today: date_type) -> List[dict]:
    from health_checkups import _calendar

    if not await db.health_profiles.find_one({"user_id": user["id"], "consent": True}, {"_id": 1}):
        return []
    out = []
    for c in (await _calendar(db, user)).get("checks", []):
        due = _d(c.get("next_due"))
        if c["status"] not in ("overdue", "due_soon") or not due or (due - today).days > CHECKUP_AHEAD_DAYS:
            continue
        out.append({
            "key": f"checkup:{c['key']}", "kind": "checkup_due", "area": "health",
            "title": c["label"], "detail": "Check-up overdue" if c["status"] == "overdue" else "Check-up due soon",
            "when": _when(due, today), "days": (due - today).days,
            "screen": "health/checkups", "params": {"key": c["key"]},
            "action": {"label": "Done", "method": "POST", "path": f"/api/health/checkups/{c['key']}/done",
                       "body": {"date": today.isoformat()}}})
    return out


async def _safe(coro, what: str) -> List[dict]:
    try:
        return await coro
    except Exception:
        log.exception("moments: %s failed", what)
        return []


async def what_needs_you(db, user: dict, today: date_type, now: datetime, limit: int = LIMIT) -> dict:
    """The moments for Today, late and soonest first: ``{"items": [...], "more": n}``."""
    import request_cache

    parts = await request_cache.together(
        _safe(_money_moments(db, user, today), "money"), _safe(_emi_moments(db, user, today), "EMIs"),
        _safe(_plan_moments(db, user, today, now), "plans"), _safe(_people_moments(db, user, today), "people"),
        _safe(_exam_moments(db, user, today), "exams"), _safe(_work_moments(db, user, today), "work"),
        _safe(_health_moments(db, user, today), "health"))
    items = sorted((m for p in parts for m in p), key=lambda m: (m["days"], _AREA_ORDER.get(m["area"], 9), m["title"]))
    return {"items": items[:limit], "more": max(0, len(items) - limit)}
