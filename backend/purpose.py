"""Purpose (Life section): find local groups already doing work you care about, and turn interest into a task.

Owner's launch scope (29 Nov 2026):
- The person picks up to 3 causes (``users.purpose_causes``) and a city (``users.purpose_city``, default Bengaluru).
- ``purpose_groups``: curated by Hymn ("Verified by Hymn") or listed by people ("Community listed"). Joining
  happens outside Hymn through the group's own link. Hymn only ever asks for time, never money: payment and
  donation links, UPI ids and "donate"/"payment" wording are refused.
- Groups working with children, elderly or vulnerable people wait for the owner's approval (``pending``).
- Reports: one per person per group; 3 reports hide a group until the owner looks at it.
- Out of scope on purpose: chat, members, RSVPs, events, payments, AI matching, maps, organiser claims.
"""
from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from admin import audit, require_admin
from deps import get_current_user, get_db

purpose_router = APIRouter(prefix="/purpose", tags=["purpose"])
purpose_admin_router = APIRouter(prefix="/admin/purpose", tags=["admin"])

CAUSES = ["Animals", "Kids & Education", "Environment & Lakes", "Elderly", "Hunger", "Health Camps",
          "Teaching & Mentoring", "Other"]
SENSITIVE_CAUSES = {"Kids & Education", "Elderly"}
COMMITMENTS = ["one_off", "weekly", "monthly", "flexible"]
COMMITMENT_LABELS = {"one_off": "One-off", "weekly": "Weekly", "monthly": "Monthly", "flexible": "Flexible"}
REPORT_REASONS = ["fake", "asking_for_money", "inappropriate", "doesnt_exist"]
HIDE_AT = 3
DEFAULT_CITY = "Bengaluru"
MONEY_MESSAGE = "Groups on Hymn can only ask for time, not money."

# Payment / donation links and wording. Matching is on the lower-cased link or text.
_MONEY_LINK = re.compile(
    r"(^upi:|upi://|razorpay|rzp\.io|paytm|gpay|pay\.google|phonepe|instamojo|paypal|cashfree|payu|"
    r"ccavenue|stripe\.com|buymeacoffee|patreon|ko-fi|gofundme|ketto|milaap|givedirectly|donorbox|"
    r"impactguru|fueladream|danamojo|giveindia|donat|/pay\b|/payment|fundrais|crowdfund)")
_MONEY_WORDS = re.compile(r"\b(donat\w*|payments?|pay\s+(?:us|now|here|via|to)|upi|gpay|paytm|phonepe|"
                          r"contribut\w*\s+(?:money|funds|₹|rs)|send\s+money|bank\s+details|a/c\s*no|ifsc|"
                          r"fundrais\w*|crowdfund\w*)\b")
# A UPI id: name@handle with no dot after the @ (an email address has a dot in its domain).
_UPI_ID = re.compile(r"[a-z0-9.\-_]{2,256}@[a-z]{2,64}(?![a-z0-9.\-])")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def asks_for_money(link: str = "", text: str = "") -> bool:
    l, t = (link or "").strip().lower(), (text or "").lower()
    return bool(_MONEY_LINK.search(l) or _UPI_ID.search(l) or _MONEY_WORDS.search(t) or _UPI_ID.search(t))


def valid_link(link: str) -> bool:
    try:
        u = urlparse((link or "").strip())
    except ValueError:
        return False
    return u.scheme in ("http", "https") and "." in (u.hostname or "") and " " not in link.strip()


def card(g: dict, uid: Optional[str] = None) -> dict:
    return {"id": g["id"], "name": g["name"], "cause_tag": g["cause_tag"], "area": g["area"], "city": g["city"],
            "commitment": g["commitment"], "commitment_label": COMMITMENT_LABELS.get(g["commitment"], ""),
            "description": g.get("description", ""), "join_link": g["join_link"],
            "badge": "Verified by Hymn" if g["source"] == "curated" else "Community listed",
            "source": g["source"], "status": g["status"], "sensitive": bool(g.get("sensitive")),
            "mine": bool(uid and g.get("created_by") == uid),
            "status_note": {"pending": "Waiting for a quick check by Hymn before others can see it.",
                            "hidden": "Hidden after reports. Hymn will take a look."}.get(g["status"], "")}


# ---------------------------------------------------------------------------
# The person's causes
# ---------------------------------------------------------------------------

class ProfileIn(BaseModel):
    causes: List[str] = Field(default_factory=list, max_length=3)
    city: Optional[str] = Field(default=None, max_length=60)


@purpose_router.get("/causes")
async def causes():
    return {"causes": CAUSES, "commitments": [{"key": k, "label": v} for k, v in COMMITMENT_LABELS.items()],
            "report_reasons": [{"key": "fake", "label": "Fake"}, {"key": "asking_for_money", "label": "Asking for money"},
                               {"key": "inappropriate", "label": "Inappropriate"},
                               {"key": "doesnt_exist", "label": "Doesn't exist"}]}


def _profile(user: dict) -> dict:
    return {"causes": user.get("purpose_causes") or [], "city": user.get("purpose_city") or DEFAULT_CITY,
            "set_up": user.get("purpose_causes") is not None,
            "question": "What do you care about outside work and family?", "choices": CAUSES, "max": 3}


@purpose_router.get("/profile")
async def get_profile(current_user: dict = Depends(get_current_user)):
    return _profile(current_user)


@purpose_router.put("/profile")
async def put_profile(body: ProfileIn, current_user: dict = Depends(get_current_user)):
    bad = [c for c in body.causes if c not in CAUSES]
    if bad:
        raise HTTPException(status_code=400, detail=f"Pick from: {', '.join(CAUSES)}")
    picked = list(dict.fromkeys(body.causes))
    city = " ".join((body.city or current_user.get("purpose_city") or DEFAULT_CITY).split())[:60] or DEFAULT_CITY
    await get_db().users.update_one({"id": current_user["id"]}, {"$set": {"purpose_causes": picked, "purpose_city": city}})
    return _profile({**current_user, "purpose_causes": picked, "purpose_city": city})


# ---------------------------------------------------------------------------
# Near you
# ---------------------------------------------------------------------------

def _city_rx(city: str) -> dict:
    return {"$regex": f"^{re.escape(city.strip())}$", "$options": "i"}


@purpose_router.get("/groups")
async def near_you(cause: List[str] = Query(default=[]), current_user: dict = Depends(get_current_user)):
    """Live groups in the person's city for their causes (or the causes picked in the filter chips)."""
    prof = _profile(current_user)
    picked = [c for c in (cause or prof["causes"]) if c in CAUSES]
    out = []
    if picked:
        cur = get_db().purpose_groups.find({"status": "live", "cause_tag": {"$in": picked},
                                            "city": _city_rx(prof["city"])}, {"_id": 0})
        out = [card(g, current_user["id"]) async for g in cur]
        out.sort(key=lambda g: (g["source"] != "curated", g["name"].lower()))
    return {"city": prof["city"], "causes": picked, "groups": out,
            "empty": None if out else {"text": "No groups for your causes yet. Know one? Add it.", "action": "add"}}


@purpose_router.get("/groups/mine")
async def mine(current_user: dict = Depends(get_current_user)):
    cur = get_db().purpose_groups.find({"created_by": current_user["id"]}, {"_id": 0})
    return {"groups": [card(g, current_user["id"]) async for g in cur]}


# ---------------------------------------------------------------------------
# Listing a group
# ---------------------------------------------------------------------------

class GroupIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    cause_tag: str
    area: str = Field(min_length=2, max_length=60)
    city: Optional[str] = Field(default=None, max_length=60)
    commitment: str = "flexible"
    description: str = Field(default="", max_length=280)
    join_link: str = Field(min_length=4, max_length=300)
    sensitive: bool = False          # "This group works with children or vulnerable people"


class GroupPatch(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    cause_tag: Optional[str] = None
    area: Optional[str] = Field(default=None, min_length=2, max_length=60)
    city: Optional[str] = Field(default=None, max_length=60)
    commitment: Optional[str] = None
    description: Optional[str] = Field(default=None, max_length=280)
    join_link: Optional[str] = Field(default=None, min_length=4, max_length=300)
    sensitive: Optional[bool] = None


def _check(g: dict) -> dict:
    if g["cause_tag"] not in CAUSES:
        raise HTTPException(status_code=400, detail=f"Cause must be one of: {', '.join(CAUSES)}")
    if g["commitment"] not in COMMITMENTS:
        raise HTTPException(status_code=400, detail=f"Commitment must be one of: {', '.join(COMMITMENTS)}")
    g["join_link"] = g["join_link"].strip()
    if asks_for_money(g["join_link"], f"{g['name']} {g.get('description', '')}"):
        raise HTTPException(status_code=400, detail=MONEY_MESSAGE)
    if not valid_link(g["join_link"]):
        raise HTTPException(status_code=400, detail="Add the group's link (WhatsApp, Instagram or website), starting with https://")
    g["name"], g["area"] = " ".join(g["name"].split()), " ".join(g["area"].split())
    g["city"] = " ".join((g.get("city") or DEFAULT_CITY).split()) or DEFAULT_CITY
    g["description"] = (g.get("description") or "").strip()
    g["sensitive"] = bool(g.get("sensitive")) or g["cause_tag"] in SENSITIVE_CAUSES
    return g


@purpose_router.post("/groups", status_code=201)
async def add_group(body: GroupIn, current_user: dict = Depends(get_current_user)):
    g = _check(body.model_dump())
    uid = current_user["id"]
    if await get_db().purpose_groups.count_documents({"created_by": uid}) >= 20:
        raise HTTPException(status_code=400, detail="You can list up to 20 groups.")
    g.update(id=str(uuid.uuid4()), source="user", status="pending" if g["sensitive"] else "live",
             created_by=uid, user_id=uid, report_count=0, created_at=_now(), updated_at=_now())
    await get_db().purpose_groups.insert_one(dict(g))
    return card(g, uid)


async def _own(group_id: str, uid: str) -> dict:
    g = await get_db().purpose_groups.find_one({"id": group_id, "created_by": uid}, {"_id": 0})
    if not g:
        raise HTTPException(status_code=404, detail="Group not found")
    return g


@purpose_router.patch("/groups/{group_id}")
async def edit_group(group_id: str, body: GroupPatch, current_user: dict = Depends(get_current_user)):
    g = await _own(group_id, current_user["id"])
    changes = body.model_dump(exclude_none=True)
    merged = _check({**g, **changes})
    # A hidden group stays hidden; a sensitive one goes back for a check after any edit.
    status = g["status"] if g["status"] == "hidden" else ("pending" if merged["sensitive"] else "live")
    fields = {k: merged[k] for k in ("name", "cause_tag", "area", "city", "commitment", "description",
                                     "join_link", "sensitive")}
    await get_db().purpose_groups.update_one({"id": group_id}, {"$set": {**fields, "status": status, "updated_at": _now()}})
    return card({**g, **fields, "status": status}, current_user["id"])


@purpose_router.delete("/groups/{group_id}")
async def delete_group(group_id: str, current_user: dict = Depends(get_current_user)):
    await _own(group_id, current_user["id"])
    db = get_db()
    await db.purpose_groups.delete_one({"id": group_id})
    await db.purpose_reports.delete_many({"group_id": group_id})
    return {"deleted": group_id}


# ---------------------------------------------------------------------------
# Turning interest into a step, and reporting
# ---------------------------------------------------------------------------

async def _visible(group_id: str, uid: str) -> dict:
    g = await get_db().purpose_groups.find_one({"id": group_id}, {"_id": 0})
    if not g or (g["status"] != "live" and g.get("created_by") != uid):
        raise HTTPException(status_code=404, detail="Group not found")
    return g


@purpose_router.post("/groups/{group_id}/task", status_code=201)
async def add_as_task(group_id: str, current_user: dict = Depends(get_current_user)):
    """'Add as Hymn task': an ordinary task through the usual task creation."""
    g = await _visible(group_id, current_user["id"])
    import server
    task = await server.create_task(server.TaskCreate(
        title=f"Reach out to {g['name']} about volunteering"[:200],
        notes=f"{g['cause_tag']} · {g['area']}, {g['city']} · {COMMITMENT_LABELS.get(g['commitment'], '')}\n{g['join_link']}"),
        current_user)
    return task


class ReportIn(BaseModel):
    reason: str


@purpose_router.post("/groups/{group_id}/report")
async def report(group_id: str, body: ReportIn, current_user: dict = Depends(get_current_user)):
    if body.reason not in REPORT_REASONS:
        raise HTTPException(status_code=400, detail=f"Reason must be one of: {', '.join(REPORT_REASONS)}")
    uid = current_user["id"]
    g = await _visible(group_id, uid)
    if g.get("created_by") == uid:
        raise HTTPException(status_code=400, detail="You can't report your own group; edit or delete it instead.")
    db = get_db()
    if await db.purpose_reports.find_one({"group_id": group_id, "user_id": uid}):
        return {"reported": True, "already": True, "message": "Thanks, you've already reported this group."}
    await db.purpose_reports.insert_one({"group_id": group_id, "user_id": uid, "reason": body.reason, "at": _now()})
    count = len({r["user_id"] async for r in db.purpose_reports.find({"group_id": group_id}, {"user_id": 1})})
    # Reports from accounts under a week old don't count towards hiding, and groups Hymn checked are never
    # hidden by reports alone (the owner reviews them) — security review, 2 Jan 2027.
    week_ago = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    reporters = [r["user_id"] async for r in db.purpose_reports.find({"group_id": group_id}, {"user_id": 1})]
    settled = {u["id"] async for u in db.users.find({"id": {"$in": reporters}, "created_at": {"$lte": week_ago}},
                                                    {"_id": 0, "id": 1})}
    hide = len(settled) >= HIDE_AT and g.get("source") != "curated"
    await db.purpose_groups.update_one({"id": group_id}, {"$set": {
        "report_count": count, **({"status": "hidden"} if hide else {}), "updated_at": _now()}})
    return {"reported": True, "already": False, "message": "Thanks. Hymn will take a look."}


# ---------------------------------------------------------------------------
# The owner
# ---------------------------------------------------------------------------

@purpose_admin_router.get("")
async def admin_list(status: Optional[str] = Query(None, pattern="^(live|pending|hidden)$"),
                     admin: dict = Depends(require_admin)):
    q = {"status": status} if status else {"status": {"$in": ["pending", "hidden"]}}
    db = get_db()
    groups = [g async for g in db.purpose_groups.find(q, {"_id": 0, "user_id": 0})]
    for g in groups:
        g["reasons"] = [r["reason"] async for r in db.purpose_reports.find({"group_id": g["id"]}, {"reason": 1})]
        g["created_by"] = "Hymn" if g["source"] == "curated" else "a person"
    counts = {s: await db.purpose_groups.count_documents({"status": s}) for s in ("live", "pending", "hidden")}
    return {"groups": sorted(groups, key=lambda g: g["created_at"]), "counts": counts}


class AdminStatus(BaseModel):
    status: str = Field(pattern="^(live|hidden)$")


@purpose_admin_router.patch("/{group_id}")
async def admin_set(group_id: str, body: AdminStatus, admin: dict = Depends(require_admin)):
    db = get_db()
    if not await db.purpose_groups.find_one({"id": group_id}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Group not found")
    extra = {}
    if body.status == "live":             # approving clears old reports, so they don't hide it again at once
        await db.purpose_reports.delete_many({"group_id": group_id})
        extra["report_count"] = 0
    await db.purpose_groups.update_one({"id": group_id}, {"$set": {"status": body.status, **extra, "updated_at": _now()}})
    await audit(db, admin, f"purpose_{body.status}", None, {"group_id": group_id})
    return {"id": group_id, "status": body.status}


@purpose_admin_router.post("/seed")
async def admin_seed(admin: dict = Depends(require_admin)):
    """Adds or refreshes the curated groups in purpose_seed.py (safe to run again)."""
    import purpose_seed
    db = get_db()
    n = await purpose_seed.seed(db)
    await audit(db, admin, "purpose_seed", None, {"groups": n})
    return {"seeded": n}


async def ensure_purpose_indexes(db) -> None:
    await db.purpose_groups.create_index("id", unique=True)
    await db.purpose_groups.create_index([("status", 1), ("city", 1), ("cause_tag", 1)])
    await db.purpose_reports.create_index([("group_id", 1), ("user_id", 1)], unique=True)
    import purpose_seed
    await purpose_seed.remove_placeholders(db)       # no made-up groups (owner, 2 Jan 2027)
