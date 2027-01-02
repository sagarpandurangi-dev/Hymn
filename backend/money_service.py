"""Authoritative Money Source-of-Truth Service.

This module owns the single, canonical calculation of:
  * an account's *effective balance* — snapshot ``current_value`` plus
    every FINANCIALLY APPLIED inflow/outflow linked to that account
    since the snapshot's ``balance_as_of`` timestamp.
  * per-currency *available unreserved money* — sum of effective
    balances of **liquid asset** accounts minus active reserved
    commitments.

Batch 2A + Correction 1 lock in the applied-event rule:
an event affects an account balance ONLY when every one of these holds:
  1. ``account_id`` is present and points to an ASSET account of the
     event's currency owned by the same user (endpoint enforces
     user_id + currency + asset_type at write time).
  2. ``confirmation_status == "confirmed"``.
  3. ``lifecycle_status`` is one of the applied set:
     ``awaiting_reconciliation`` / ``matched`` / ``resolved_unplanned``.
  4. ``occurred_at`` is present AND (parsed as tz-aware UTC datetime)
     is strictly greater than the account's ``balance_as_of``
     (also parsed as tz-aware UTC datetime). Legacy or date-only
     events with no safely-placeable ``occurred_at`` remain unapplied
     and visibly require review.

Design invariants
-----------------
* Snapshots are authoritative *as of* ``balance_as_of``. Events
  occurring at or before that timestamp are never reapplied.
* Availability subtracts only active reserved commitments (state
  ``reserved`` or ``expired``). Confirmed events are NOT subtracted at
  the aggregate again because they are already inside the effective
  balance.
* Availability includes only accounts whose ``account_type`` is in
  ``ASSET_ACCOUNT_TYPES`` and whose ``liquidity_type == 'liquid'``.
  Liabilities and semi/illiquid assets are excluded here.
* All money math flows through ``decimal.Decimal``; no binary floats.

Consumers must call one of the helpers here — no other module may
recompute "available money" or "effective balance". Test coverage is in
``backend/safety_tests/test_money_service.py``.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Iterable, Optional

from bson.decimal128 import Decimal128


# ---------------------------------------------------------------------------
# Constants — event lifecycle status enum for Batch 2A + Correction 1.
# ---------------------------------------------------------------------------

APPLIED_LIFECYCLE_STATUSES: frozenset = frozenset({
    "awaiting_reconciliation",
    "matched",
    "resolved_unplanned",
})

UNAPPLIED_LIFECYCLE_STATUSES: frozenset = frozenset({
    "pending_account_assignment",
    "pending_deduplication",
    "void",
})

ALL_LIFECYCLE_STATUSES: frozenset = APPLIED_LIFECYCLE_STATUSES | UNAPPLIED_LIFECYCLE_STATUSES

# Commitment states that reserve money.
RESERVING_COMMITMENT_STATES: frozenset = frozenset({"reserved", "partial", "expired"})

# Liquidity axis label used for availability filtering.
LIQUIDITY_LIQUID = "liquid"

# Asset account types recognised by Portfolio. Mirrors
# ``portfolio_manager.ASSET_ACCOUNT_TYPES`` — kept as a private set here
# so this module can be imported independently for pure unit tests. The
# HTTP layer remains the source of truth; changes to the Portfolio list
# must be reflected here.
ASSET_ACCOUNT_TYPES: frozenset = frozenset({
    "cash", "bank", "fixed_deposit", "recurring_deposit", "mutual_fund",
    "stock", "bond", "crypto", "gold", "real_estate", "other_asset",
    "epf", "ppf", "nps", "deposit_given", "money_lent",
})


# ---------------------------------------------------------------------------
# Decimal + datetime helpers.
# ---------------------------------------------------------------------------

def _to_decimal(v: Any) -> Decimal:
    if v is None or v == "":
        return Decimal(0)
    if isinstance(v, Decimal128):
        return v.to_decimal()
    if isinstance(v, Decimal):
        return v
    try:
        return Decimal(str(v))
    except (InvalidOperation, ValueError):
        return Decimal(0)


# ---------------------------------------------------------------------------
# Correction 4A — canonical reservation helper.
#
# Exactly ONE place computes how much of an account balance a commitment
# still reserves. Every reservation surface (availability, dashboards,
# forecasts, decision assessment) MUST call this helper. It never
# mutates the record and never uses float.
#
# State -> reservation:
#   draft, completed, cancelled, unknown  -> 0
#   reserved, expired                     -> original amount (non-neg)
#   partial                               -> remaining_amount, else
#                                            original - paid_amount,
#                                            clamped to [0, original]
# ---------------------------------------------------------------------------

def reservation_amount_for_commitment(record: Any) -> Decimal:
    if not isinstance(record, dict):
        return Decimal(0)
    original = _to_decimal(record.get("amount"))
    # Correction 4A.1: guard against NaN / +Inf / -Inf on stored
    # amounts. A non-finite original cannot reserve anything.
    if (not original.is_finite()) or original < 0:
        original = Decimal(0)
    state = record.get("state")
    if state in ("reserved", "expired"):
        return original
    if state == "partial":
        # Prefer the stored remaining_amount when present. Missing =>
        # derive from paid_amount. Clamp to [0, original] in either
        # case so we never over- or under-reserve because of stale
        # aggregates.
        #
        # Correction 4A.1: non-finite aggregates are treated as
        # untrustworthy — we conservatively reserve the full original
        # amount rather than releasing or over-reserving.
        if "remaining_amount" in record and record.get("remaining_amount") is not None:
            remaining = _to_decimal(record.get("remaining_amount"))
            if not remaining.is_finite():
                return original
        else:
            paid = _to_decimal(record.get("paid_amount"))
            if not paid.is_finite():
                return original
            remaining = original - paid
            if not remaining.is_finite():
                return original
        if remaining < Decimal(0):
            return Decimal(0)
        if remaining > original:
            return original
        return remaining
    # draft, completed, cancelled, unknown, missing -> nothing reserved.
    return Decimal(0)


def parse_utc(v: Any) -> Optional[datetime]:
    """Parse an ISO-8601 string (or ``datetime``) into a tz-aware UTC
    ``datetime``. Returns ``None`` when the input is missing or cannot
    be parsed *with* timezone information — deliberately strict: naive
    timestamps are refused so callers cannot mistake a wall-clock string
    for an authoritative UTC moment.
    """
    if v is None or v == "":
        return None
    if isinstance(v, datetime):
        if v.tzinfo is None:
            return None
        return v.astimezone(timezone.utc)
    if not isinstance(v, str):
        return None
    s = v.strip()
    if not s:
        return None
    # Python's fromisoformat handles 'Z' only from 3.11+; be permissive.
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return None
    return dt.astimezone(timezone.utc)


def _event_occurs_after_snapshot(event: dict, account_balance_as_of: Any) -> bool:
    """Strict tz-aware comparison. Correction 3 adds trustworthy-time
    rules for date-only events:

    * ``precision == 'exact'`` (or missing but ``occurred_at`` parses):
      compare parsed UTC datetimes; apply only when strictly after the
      snapshot.
    * ``precision == 'date_only'``: compare local calendar dates using
      ``event_date`` and (when available) the event's stored device
      timezone offset (``occurred_at_offset_minutes``). Rules:
        - event date > snapshot local date  -> apply
        - event date < snapshot local date  -> already in snapshot
        - same local calendar date          -> leave unapplied; caller
          surfaces review reason ``same_day_time_ambiguous``.

    Returns True only when it is safe to apply the event; returns False
    both for "before snapshot" and "same-day ambiguous". The pending-
    events collector distinguishes the two cases via
    ``review_reason``.
    """
    snap_dt = parse_utc(account_balance_as_of)
    precision = (event.get("occurred_at_precision") or "").lower()
    if precision == "date_only" or event.get("occurred_at") is None:
        # date-only comparison — use event_date + local offset
        ev_date = event.get("event_date")
        if not isinstance(ev_date, str) or len(ev_date) < 10:
            return False
        # snapshot's local date (fall back to UTC calendar date)
        offset_min = event.get("occurred_at_offset_minutes")
        try:
            if snap_dt is not None:
                if isinstance(offset_min, (int, float)):
                    from datetime import timezone as _tz, timedelta as _td
                    snap_local = snap_dt.astimezone(_tz(_td(minutes=int(offset_min))))
                else:
                    snap_local = snap_dt.astimezone(timezone.utc)
                snap_date_str = snap_local.strftime("%Y-%m-%d")
            else:
                snap_date_str = ""
        except Exception:
            snap_date_str = ""
        if not snap_date_str:
            # No snapshot pinpoint — refuse to guess.
            return False
        if ev_date > snap_date_str:
            return True
        # Before or same — never apply automatically. Same-day is
        # ambiguous and requires an explicit time from the user.
        return False
    # precision == 'exact' (or unspecified with a tz-aware occurred_at)
    ev_dt = parse_utc(event.get("occurred_at"))
    if ev_dt is None:
        return False
    if snap_dt is None:
        return True
    return ev_dt > snap_dt


# ---------------------------------------------------------------------------
# Applied-event predicate — the single canonical test.
# ---------------------------------------------------------------------------

def event_is_applied_to_account(
    event: dict,
    account: dict,
    *,
    applied_statuses: Iterable[str] = APPLIED_LIFECYCLE_STATUSES,
) -> bool:
    """Return True iff ``event`` counts towards ``account``'s effective
    balance under the strict Correction 3 rules.

    An event applies to the account balance exactly once, regardless of
    how many commitments or expected-income records it is allocated to.
    Allocations classify the movement; they never move the account
    balance again.
    """
    if event.get("account_id") != account.get("id"):
        return False
    if event.get("confirmation_status") != "confirmed":
        return False
    if event.get("lifecycle_status") not in frozenset(applied_statuses):
        return False
    if event.get("currency") and account.get("currency") and event["currency"] != account["currency"]:
        return False
    if not _event_occurs_after_snapshot(event, account.get("balance_as_of")):
        return False
    return True


# ---------------------------------------------------------------------------
# Pure calculation helpers — testable without a database.
# ---------------------------------------------------------------------------

def compute_effective_balance(
    account: dict,
    events: Iterable[dict],
    *,
    applied_statuses: Iterable[str] = APPLIED_LIFECYCLE_STATUSES,
) -> Decimal:
    """Return the account's effective balance (Decimal).

    Formula::

        effective = current_value
                  + Σ applied inflow after balance_as_of
                  - Σ applied outflow after balance_as_of
    """
    snapshot = _to_decimal(account.get("current_value"))
    delta = Decimal(0)
    for ev in events:
        if not event_is_applied_to_account(ev, account, applied_statuses=applied_statuses):
            continue
        amt = _to_decimal(ev.get("amount"))
        direction = ev.get("direction")
        if direction == "inflow":
            delta += amt
        elif direction == "outflow":
            delta -= amt
    return snapshot + delta


def summarise_effective_balances(
    accounts: Iterable[dict],
    events: Iterable[dict],
    *,
    applied_statuses: Iterable[str] = APPLIED_LIFECYCLE_STATUSES,
) -> list[dict]:
    """Return one row per account with snapshot / effective breakdown."""
    applied = frozenset(applied_statuses)
    by_account: dict = {}
    for ev in events:
        aid = ev.get("account_id")
        if not aid:
            continue
        by_account.setdefault(aid, []).append(ev)

    out: list[dict] = []
    for a in accounts:
        aid = a.get("id")
        snapshot = _to_decimal(a.get("current_value"))
        inflows = Decimal(0)
        outflows = Decimal(0)
        for ev in by_account.get(aid, ()):
            if not event_is_applied_to_account(ev, a, applied_statuses=applied):
                continue
            amt = _to_decimal(ev.get("amount"))
            if ev.get("direction") == "inflow":
                inflows += amt
            elif ev.get("direction") == "outflow":
                outflows += amt
        effective = snapshot + inflows - outflows
        out.append({
            "account_id": aid,
            "currency": a.get("currency"),
            "liquidity_type": a.get("liquidity_type"),
            "account_type": a.get("account_type"),
            "name": a.get("name") or "",
            "snapshot_current_value": snapshot,
            "snapshot_balance_as_of": a.get("balance_as_of"),
            "post_snapshot_inflows": inflows,
            "post_snapshot_outflows": outflows,
            "effective_current_balance": effective,
        })
    return out


def compute_available_unreserved(
    effective_by_currency: dict,
    reserved_by_currency: dict,
) -> dict:
    """Combine per-currency effective balances with reservations."""
    result: dict = {}
    for cur in set(list(effective_by_currency.keys()) + list(reserved_by_currency.keys())):
        eff = _to_decimal(effective_by_currency.get(cur, Decimal(0)))
        res = _to_decimal(reserved_by_currency.get(cur, Decimal(0)))
        result[cur] = {
            "effective": eff,
            "reserved": res,
            "available_unreserved": eff - res,
        }
    return result


def sum_liquid_effective_by_currency(rows: Iterable[dict]) -> dict:
    """Aggregate ``summarise_effective_balances`` rows into per-currency
    LIQUID ASSET totals used by availability. Only rows whose
    ``liquidity_type == 'liquid'`` AND ``account_type`` is in
    ``ASSET_ACCOUNT_TYPES`` are counted — liabilities and non-liquid
    assets never contribute to available money.
    """
    totals: dict = {}
    for r in rows:
        if r.get("liquidity_type") != LIQUIDITY_LIQUID:
            continue
        if r.get("account_type") not in ASSET_ACCOUNT_TYPES:
            continue
        cur = r.get("currency") or ""
        totals[cur] = totals.get(cur, Decimal(0)) + r.get("effective_current_balance", Decimal(0))
    return totals


def collect_pending_account_events(events: Iterable[dict]) -> list[dict]:
    """Return events that block full confidence in the position.

    Correction 3 emits three distinct review reasons for pending
    records:

    * ``missing_account`` — the event lifecycle is
      ``pending_account_assignment``.
    * ``missing_occurred_at`` — confirmed & applied lifecycle & has an
      account but the ``occurred_at`` is unparseable/naive.
    * ``same_day_time_ambiguous`` — confirmed & applied lifecycle &
      has an account & ``precision == 'date_only'`` & the event's
      calendar date equals the snapshot's local calendar date. Only
      this case requires the user to supply an explicit time.

    Dedupe-pending events remain in the dedupe journey and are NOT
    surfaced here.
    """
    out: list[dict] = []
    for ev in events:
        if ev.get("lifecycle_status") == "pending_account_assignment":
            out.append({**ev, "review_reason": "missing_account"})
            continue
        if (
            ev.get("confirmation_status") == "confirmed"
            and ev.get("lifecycle_status") in APPLIED_LIFECYCLE_STATUSES
            and ev.get("account_id")
        ):
            precision = (ev.get("occurred_at_precision") or "").lower()
            if precision == "date_only":
                # We can't tell without asking whether the transaction
                # is before/after the snapshot on the same day.
                # Surface only when it truly matters — the caller
                # doesn't have snapshot context here so we let the UI
                # request precision when needed by tagging the event.
                out.append({**ev, "review_reason": "same_day_time_ambiguous"})
                continue
            if parse_utc(ev.get("occurred_at")) is None:
                out.append({**ev, "review_reason": "missing_occurred_at"})
    return out


# ---------------------------------------------------------------------------
# Async loaders — real database wiring.
# ---------------------------------------------------------------------------

async def _load_user_accounts(db, user_id: str) -> list[dict]:
    return await db.financial_accounts.find(
        {"user_id": user_id}, {"_id": 0},
    ).to_list(length=5000)


async def _load_applied_and_all_events(db, user_id: str):
    """Return (applied_events, all_events). Applied is the subset that
    the strict predicate accepts (confirmed + applied lifecycle +
    account_id + parseable occurred_at). This is a *pre-filter* — the
    per-account predicate is still evaluated inside the calculators to
    enforce the snapshot cutoff.
    """
    all_events = await db.financial_events.find(
        {"user_id": user_id}, {"_id": 0},
    ).to_list(length=50000)
    applied_events = [
        e for e in all_events
        if e.get("confirmation_status") == "confirmed"
        and e.get("lifecycle_status") in APPLIED_LIFECYCLE_STATUSES
        and e.get("account_id")
    ]
    return applied_events, all_events


async def planned_set_asides(db, user_id: str) -> list:
    """Planned-money one-off spends marked "set money aside" that are still
    active: each holds what's left of it (amount − done so far) out of
    "Available to spend". Items from older screens are counted through
    their own reservations, so only items made in planned money are read."""
    rows = await db.planned_money.find(
        {"user_id": user_id, "status": "active", "set_aside": True, "repeat": "once", "direction": "out"},
        {"_id": 0}).to_list(length=1000)
    out = []
    for r in rows:
        left = _to_decimal(r.get("amount")) - _to_decimal(r.get("done_amount"))
        if left > 0:
            out.append({"id": r["id"], "title": r.get("title", ""), "currency": r.get("currency") or "",
                        "date": r.get("date"), "remaining": left, "life_plan_id": r.get("life_plan_id")})
    return out


async def _load_reserved_totals(db, user_id: str) -> dict:
    rows = await db.resource_allocations.find(
        {"user_id": user_id, "resource_type": "money",
         "financial_commitment_id": {"$ne": None},
         "state": {"$in": list(RESERVING_COMMITMENT_STATES)}},
        {"_id": 0, "currency": 1, "amount": 1, "quantity": 1, "state": 1,
         "paid_amount": 1, "remaining_amount": 1},
    ).to_list(length=5000)
    totals: dict = {}
    for r in rows:
        cur = r.get("currency") or ""
        totals[cur] = totals.get(cur, Decimal(0)) + reservation_amount_for_commitment(r)
    for item in await planned_set_asides(db, user_id):
        totals[item["currency"]] = totals.get(item["currency"], Decimal(0)) + item["remaining"]
    return totals


# ---------------------------------------------------------------------------
# Switch-over: once a user has converted, balances and spending come from
# the ledger (kept in step by ``ledger_sync``). Shapes stay the same, so
# every screen follows without change. Users who haven't converted keep
# the event-based numbers above.
# ---------------------------------------------------------------------------

LEDGER_ALL_DATES = "9999-12-31"  # same as the event path: every applied event counts


async def ledger_balances(db, user_id: str) -> Optional[dict]:
    """{account_id: balance as people read it} from the ledger, or None
    when the user hasn't converted. Syncs first."""
    import ledger
    import ledger_sync

    if not (await ledger_sync.sync(db, user_id))["converted"]:
        return None
    rows = await ledger.balances(db, user_id, LEDGER_ALL_DATES)
    return {r["account_id"]: Decimal(r["balance"]) for r in rows
            if r["account_type"] in ledger.ASSET_TYPES | ledger.LIABILITY_TYPES}


def apply_ledger_balances(rows: list[dict], balances: Optional[dict]) -> list[dict]:
    if balances is None:
        return rows
    for r in rows:
        if r["account_id"] in balances:
            r["effective_current_balance"] = balances[r["account_id"]]
            r["source"] = "ledger"
    return rows


async def load_account_positions(db, user_id: str) -> list[dict]:
    accounts = await _load_user_accounts(db, user_id)
    applied_events, _ = await _load_applied_and_all_events(db, user_id)
    rows = summarise_effective_balances(accounts, applied_events)
    return apply_ledger_balances(rows, await ledger_balances(db, user_id))


async def load_availability(db, user_id: str) -> dict:
    """Load the full availability breakdown used by every current-money
    / available-money surface."""
    import request_cache

    accounts, (applied_events, all_events), from_ledger, reserved_totals = await request_cache.together(
        _load_user_accounts(db, user_id), _load_applied_and_all_events(db, user_id),
        ledger_balances(db, user_id), _load_reserved_totals(db, user_id))
    rows = summarise_effective_balances(accounts, applied_events)
    rows = apply_ledger_balances(rows, from_ledger)
    liquid_totals = sum_liquid_effective_by_currency(rows)
    by_cur_raw = compute_available_unreserved(liquid_totals, reserved_totals)
    by_currency = {
        cur: {
            "liquid_effective": v["effective"],
            "reserved": v["reserved"],
            "available_unreserved": v["available_unreserved"],
        }
        for cur, v in by_cur_raw.items()
    }
    return {
        "accounts": rows,
        "by_currency": by_currency,
        "pending_events": collect_pending_account_events(all_events),
    }


def counts_as_spending(event: dict) -> bool:
    """The single rule for "this event is spending", used by every screen.

    An outflow counts once it is confirmed, fully processed (applied
    lifecycle) and tied to an account. Its reporting date is
    ``event_date`` (the user's calendar day); an exact ``occurred_at`` is
    needed to order events against a balance snapshot, not to know which
    day money was spent, so date-only events count too.
    """
    event_date = event.get("event_date")
    return (
        event.get("direction") == "outflow"
        and event.get("confirmation_status") == "confirmed"
        and event.get("lifecycle_status") in APPLIED_LIFECYCLE_STATUSES
        and bool(event.get("account_id"))
        and isinstance(event_date, str)
        and len(event_date) == 10
    )


def _spending_filter(user_id: str, event_date: Any) -> dict:
    # Narrow in Mongo so totals never depend on a row cap; the Python
    # predicate above stays the authority.
    return {
        "user_id": user_id,
        "direction": "outflow",
        "confirmation_status": "confirmed",
        "lifecycle_status": {"$in": list(APPLIED_LIFECYCLE_STATUSES)},
        "account_id": {"$nin": [None, ""]},
        "event_date": event_date,
    }


async def monthly_actual_spending(
    db, user_id: str, month: str, currency: str,
) -> Decimal:
    """Month-to-date spending in ``currency``, bucketed by ``event_date``
    (the user's calendar), never the UTC month of ``occurred_at``."""
    ledger_total = await ledger_spending_total(db, user_id, f"{month}-01", f"{month}-31", currency)
    if ledger_total is not None:
        return ledger_total
    query = _spending_filter(user_id, {"$regex": "^" + re.escape(month) + "-"})
    query["currency"] = currency
    events = await db.financial_events.find(
        query, {"_id": 0, "amount": 1, "direction": 1, "confirmation_status": 1,
                "lifecycle_status": 1, "account_id": 1, "event_date": 1},
    ).to_list(length=None)
    return sum((_to_decimal(e.get("amount")) for e in events if counts_as_spending(e)), Decimal(0))


async def ledger_spending_total(db, user_id: str, start: str, end: str, currency: str) -> Optional[Decimal]:
    """Accrual spending from the ledger, or None when not converted."""
    import ledger
    import ledger_sync

    if not (await ledger_sync.sync(db, user_id))["converted"]:
        return None
    by_cur = ledger.accrual_spending(await ledger.load_transactions(db, user_id), start, end)
    return sum(by_cur.get(currency, {}).values(), Decimal(0))


async def ledger_day_entries(db, user_id: str, day: str) -> Optional[list[dict]]:
    """That day's spending entries from the ledger (accrual: a card
    purchase counts on its date), or None when not converted. Each entry:
    {id, currency, amount, description, event_ids}."""
    import ledger
    import ledger_sync

    if not (await ledger_sync.sync(db, user_id))["converted"]:
        return None
    out = []
    for tx in await ledger.load_transactions(db, user_id):
        if tx["date"] != day:
            continue
        spent = ledger.accrual_spending([tx], day, day).get(tx["currency"], {})
        amount = sum(spent.values(), Decimal(0))
        if amount:
            out.append({"id": tx["id"], "currency": tx["currency"], "amount": amount,
                        "description": tx.get("description") or "",
                        "event_ids": [i for i in tx.get("evidence_ids") or [] if not str(i).startswith("stmt:")]})
    return out


async def daily_spending(db, user_id: str, day: str) -> dict:
    """Spending events for one calendar day, plus what is waiting.

    Returns ``{"counted": [...events], "needs_account": n, "needs_review": n}``
    where the last two count that day's outflows that will count once an
    account is picked or a possible duplicate is resolved.
    """
    events = await db.financial_events.find(
        {"user_id": user_id, "direction": "outflow", "event_date": day}, {"_id": 0},
    ).to_list(length=None)
    counted = [e for e in events if counts_as_spending(e)]
    needs_account = sum(
        1 for e in events if e.get("lifecycle_status") == "pending_account_assignment"
    )
    needs_review = sum(
        1 for e in events
        if e.get("lifecycle_status") == "pending_deduplication"
        or (e.get("confirmation_status") == "pending"
            and e.get("lifecycle_status") != "pending_account_assignment")
    )
    return {"counted": counted, "needs_account": needs_account, "needs_review": needs_review}


__all__ = [
    "counts_as_spending",
    "daily_spending",
    "APPLIED_LIFECYCLE_STATUSES",
    "UNAPPLIED_LIFECYCLE_STATUSES",
    "ALL_LIFECYCLE_STATUSES",
    "RESERVING_COMMITMENT_STATES",
    "LIQUIDITY_LIQUID",
    "ASSET_ACCOUNT_TYPES",
    "parse_utc",
    "reservation_amount_for_commitment",
    "event_is_applied_to_account",
    "compute_effective_balance",
    "summarise_effective_balances",
    "compute_available_unreserved",
    "sum_liquid_effective_by_currency",
    "collect_pending_account_events",
    "load_account_positions",
    "load_availability",
    "monthly_actual_spending",
]


# ---------------------------------------------------------------------------
# Recent activity from the ledger (Finance tab), in the old events' shape
# ---------------------------------------------------------------------------

_SOURCE_BY_PROVENANCE = {"statement": "statement", "cas": "investment statement", "user": "manual",
                         "conversion": "money book", "event": "money book"}
_HIDDEN_KINDS = {"opening_balance"}       # setup, not activity
_LIABILITY_ACCOUNT_TYPES = frozenset({"credit_card", "personal_loan", "home_loan", "vehicle_loan",
                                      "other_liability", "money_borrowed"})


def ledger_activity_row(tx: dict, real_accounts: dict, events: dict) -> Optional[dict]:
    """One money-book entry as a recent-activity row: what it did to the
    person's own money. Transfers between their own accounts show as
    ``transfer`` (neither in nor out)."""
    k = tx["kind"]
    if k in _HIDDEN_KINDS:
        return None
    own = [p for p in tx["postings"] if p["account_id"] in real_accounts]
    if k in ("transfer", "investment", "redemption", "card_settlement"):
        direction, amount = "transfer", max((p["amount"] for p in own), default=Decimal(0))
    elif k == "revaluation":
        delta = sum((p["amount"] for p in own), Decimal(0))
        direction, amount = ("inflow" if delta > 0 else "outflow"), abs(delta)
    else:
        # Money held moved (bank, cash…); if none did — a card purchase or
        # refund — the card's balance moved instead. An EMI shows in full.
        held = [p for p in own if real_accounts[p["account_id"]].get("account_type") not in _LIABILITY_ACCOUNT_TYPES]
        net = sum((p["amount"] for p in (held or own)), Decimal(0))
        direction, amount = ("inflow" if net > 0 else "outflow"), abs(net)
    linked = [i for i in tx.get("evidence_ids") or [] if i in events]
    ev = events.get(linked[0]) if len(linked) == 1 else None
    first = own[0]["account_id"] if own else None
    return {
        # A row that came from one old event keeps that event's id, so the
        # app's event screen still opens it; other rows are ledger entries.
        "id": ev["id"] if ev else tx["id"], "ledger_id": tx["id"], "detail": "event" if ev else "ledger",
        "kind": k, "description": tx.get("description") or (ev or {}).get("description") or k.replace("_", " "),
        "event_date": tx["date"], "currency": tx["currency"], "direction": direction,
        "amount": format(amount.quantize(Decimal("0.01")), "f"),
        "source": (ev or {}).get("source") or _SOURCE_BY_PROVENANCE.get(tx.get("provenance"), "money book"),
        "account_id": first, "confirmation_status": "confirmed", "lifecycle_status": "reconciled",
        "created_at": tx.get("created_at", ""),
    }


async def ledger_recent(db, user_id: str, limit: int = 20) -> Optional[list]:
    """The latest money-book entries as recent activity, or None when the
    user hasn't switched to the money book."""
    import ledger
    import ledger_sync

    if not (await ledger_sync.sync(db, user_id))["converted"]:
        return None
    real = await ledger.real_accounts_for(db, user_id)
    txs = sorted(await ledger.load_transactions(db, user_id),
                 key=lambda t: (t["date"], t.get("created_at", "")), reverse=True)
    rows, ids = [], set()
    for tx in txs:
        if tx["kind"] in _HIDDEN_KINDS:
            continue
        rows.append(tx)
        ids.update(tx.get("evidence_ids") or [])
        if len(rows) >= limit:
            break
    events = {e["id"]: e for e in await db.financial_events.find(
        {"user_id": user_id, "id": {"$in": list(ids)}}, {"_id": 0, "id": 1, "source": 1, "description": 1})
        .to_list(length=None)}
    return [r for r in (ledger_activity_row(tx, real, events) for tx in rows) if r]
