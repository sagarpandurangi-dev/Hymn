"""One projection of a person's money, month by month.

The forecast, the plan check ("can this be built up by then?"), the what-ifs
and the "should I commit to this?" check all read this, so they can't give
different answers to the same person.

For each month ahead it adds up, in one currency:

* **planned money**: income, spending, moves to savings, set-aside spends;
* **loan EMIs** from the loans under "things I owe" (their schedule), unless
  the same EMI is already in planned money, which then wins. Each EMI is
  split into interest (money spent) and principal (debt repaid, so no poorer);
* **everyday spending** the plans don't cover. It is worked out once, from
  the last months: what was spent, less the monthly bills that were part of
  it. A trip, a yearly premium or a new EMI comes on top of it and never
  replaces it.

Principal only counts as debt repaid when the debt is in the net worth to
start with (the loan is linked to a loan account). Otherwise the whole EMI
lowers the projected net worth, and ``notes`` says why.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Dict, List, Optional, Tuple

ZERO = Decimal(0)
CENT = Decimal("0.01")
NAME_TOLERANCE = Decimal("0.25")     # same name: the amount may be rounded or out of date
AMOUNT_TOLERANCE = Decimal("0.03")   # no name in common: the amount has to be nearly the same
_COMMON_WORDS = {"loan", "emi", "the", "my", "a", "for", "bank", "payment", "monthly"}


@dataclass
class Loan:
    name: str
    account_id: Optional[str]
    rows: Dict[str, dict]                 # month → {date, emi, interest}
    in_net_worth: bool
    planned: Optional[dict] = None        # the planned-money item that is this EMI


@dataclass
class Month:
    month: str
    income: Decimal = ZERO
    spend: Decimal = ZERO                 # planned spending and every EMI
    moves: Decimal = ZERO                 # to own savings and investments
    set_aside: Decimal = ZERO
    maybe_in: Decimal = ZERO
    maybe_out: Decimal = ZERO
    everyday: Decimal = ZERO
    principal: Decimal = ZERO             # the part of ``spend`` that repays debt in the net worth
    loan_payments: Decimal = ZERO         # the part of ``spend`` that is EMIs


@dataclass
class Projection:
    currency: str
    items: List[dict]
    loans: List[Loan]
    usual: Decimal
    history_months: int
    everyday: Decimal
    this_month: str
    today: str
    rest_of_month: Decimal
    notes: List[str] = field(default_factory=list)
    principal_is_spending: bool = True    # the older records count a whole EMI as spending

    def month(self, month: str) -> Month:
        import planned_money

        t = planned_money.month_totals(self.items, month, self.currency)
        m = Month(month=month, **{k: t[k] for k in ("income", "spend", "moves", "set_aside", "maybe_in", "maybe_out")})
        m.loan_payments = sum((planned_money.amount_in_month(i, month) for i in self.items
                               if _is_emi(i) and i["certainty"] == "sure" and i["currency"] == self.currency), ZERO)
        for loan in self.loans:
            row = loan.rows.get(month)
            if not row:
                continue
            paid = planned_money.amount_in_month(loan.planned, month) if loan.planned else ZERO
            if not paid:
                if month == self.this_month and row["date"] < self.today:
                    continue                  # already paid: today's balance knows
                paid = row["emi"]
                m.spend += paid
                m.loan_payments += paid
            if loan.in_net_worth:
                m.principal += max(paid - row["interest"], ZERO)
        share = self.rest_of_month if month == self.this_month else Decimal(1)
        m.everyday = (self.everyday * share).quantize(CENT)
        return m


def _next(month: str, n: int = 1) -> str:
    y, m = int(month[:4]), int(month[5:7]) - 1 + n
    return f"{y + m // 12}-{m % 12 + 1:02d}"


def _is_emi(item: dict) -> bool:
    return item["direction"] == "out" and item["purpose"] == "loan_payment"


def _words(text: str) -> set:
    return set(re.findall(r"[a-z]+", (text or "").lower())) - _COMMON_WORDS


def match_planned_emis(loans: List[Loan], items: List[dict], this_month: str) -> None:
    """Tie each loan to the planned-money item that is the same EMI, if there
    is one: same loan account, else a shared name, else the same amount.
    Each item is used once, best matches first."""
    emis = [i for i in items if _is_emi(i) and i["repeat"] == "monthly" and i["status"] == "active"
            and i["certainty"] == "sure"]
    found = []
    for n, loan in enumerate(loans):
        ahead = [r for m, r in sorted(loan.rows.items()) if m >= this_month] or list(loan.rows.values())[-1:]
        emi = ahead[0]["emi"]
        for i in emis:
            off = abs(i["amount"] - emi) / emi
            if loan.account_id and i.get("account_id") == loan.account_id:
                rank = 0
            elif _words(loan.name) & _words(i["title"]) and off <= NAME_TOLERANCE:
                rank = 1
            elif off <= AMOUNT_TOLERANCE:
                rank = 2
            else:
                continue
            found.append((rank, off, n, i))
    used = set()
    for _rank, _off, n, i in sorted(found, key=lambda f: f[:3]):
        if loans[n].planned is None and i["id"] not in used:
            loans[n].planned = i
            used.add(i["id"])


async def _loans(db, user_id: str, currency: str) -> List[Loan]:
    import life_objects
    from portfolio_manager import LIABILITY_ACCOUNT_TYPES

    import request_cache

    docs, owed = await request_cache.together(
        db.life_objects.find({"user_id": user_id, "type": "liability", "ended_on": None,
                              "currency": currency}, {"_id": 0}).to_list(length=None),
        db.financial_accounts.find({"user_id": user_id, "account_type": {"$in": list(LIABILITY_ACCOUNT_TYPES)}},
                                   {"_id": 0, "id": 1}).to_list(length=None))
    owed = {a["id"] for a in owed}
    out = []
    for d in docs:
        rows = {r["date"][:7]: {"date": r["date"], "emi": Decimal(r["emi"]), "interest": Decimal(r["interest"])}
                for r in life_objects.loan_schedule(d)}
        if rows:
            out.append(Loan(name=d.get("name") or "Loan", account_id=d.get("account_id"), rows=rows,
                            in_net_worth=d.get("account_id") in owed))
    return out


def _bills_in(month: str, items: List[dict], loans: List[Loan], currency: str, this_month: str,
              principal_is_spending: bool) -> Decimal:
    """Planned bills that were part of what was spent in a past ``month``.
    A monthly bill running now is taken to have been running then, even if
    it was only typed in this month; a yearly bill, in its month of the year
    before its first due date."""
    tied = {id(loan.planned) for loan in loans if loan.planned}
    total = ZERO
    for i in items:
        if (i["direction"] != "out" or i["purpose"] in ("saving", "investment") or i["currency"] != currency
                or i["certainty"] != "sure" or i["status"] != "active" or id(i) in tied):
            continue
        if i["repeat"] == "monthly":
            if i["start_month"] <= this_month and (not i.get("end_month") or i["end_month"] >= month):
                total += i["amount"]
        elif i["repeat"] == "yearly":
            # Likewise a yearly bill typed in with its next due date was paid a year before it.
            start = i.get("start_month") or ""
            if (start[5:7] == month[5:7] and start <= _next(month, 12)
                    and (not i.get("end_month") or i["end_month"] >= month)):
                total += i["amount"]
    for loan in loans:
        row = loan.rows.get(month)
        if row:
            total += row["emi"] if principal_is_spending else row["interest"]
    return total


async def load(db, user_id: str, currency: str, items: Optional[List[dict]] = None) -> Projection:
    """Everything needed to project ``currency``. Pass ``items`` to leave
    some planned money out (a plan's own savings)."""
    import finance_manager
    import ledger_sync
    import planned_money
    from money_service import monthly_actual_spending

    if items is None:
        items = await planned_money.load_items(db, user_id)
    today = finance_manager._today_iso()
    this_month = today[:7]
    loans = await _loans(db, user_id, currency)
    match_planned_emis(loans, [i for i in items if i["currency"] == currency], this_month)

    # On the money book repaying principal isn't spending; in the older records the whole EMI is.
    converted = (await ledger_sync.sync(db, user_id))["converted"] if loans else False
    import request_cache

    months = [_next(this_month, -n) for n in range(1, finance_manager.FORECAST_HISTORY_MONTHS + 1)]
    spending = await request_cache.together(*(monthly_actual_spending(db, user_id, m, currency) for m in months))
    past: List[Tuple[Decimal, Decimal]] = []
    for m, spent in zip(months, spending):
        if spent > 0:     # months with nothing recorded don't drag the average down
            past.append((spent, _bills_in(m, items, loans, currency, this_month, not converted)))
    usual = sum((s for s, _ in past), ZERO) / len(past) if past else ZERO
    bills = sum((b for _, b in past), ZERO) / len(past) if past else ZERO

    notes = []
    loose = [loan.name for loan in loans if not loan.in_net_worth]
    tied = {id(loan.planned) for loan in loans if loan.planned}
    if loose:
        notes.append(f"{', '.join(loose)}: not linked to a loan account, so the principal repaid isn't added back to "
                     "your net worth.")
    if any(_is_emi(i) and i["status"] == "active" and i["currency"] == currency and id(i) not in tied for i in items):
        notes.append("Some planned EMIs have no loan details, so interest and principal can't be told apart and the "
                     "whole EMI lowers your projected net worth.")
    return Projection(currency=currency, items=items, loans=loans, usual=usual, history_months=len(past),
                      everyday=max(usual - bills, ZERO), this_month=this_month, today=today,
                      rest_of_month=finance_manager._rest_of_month_share(), notes=notes,
                      principal_is_spending=not converted)
