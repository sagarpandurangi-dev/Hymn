"""One projection behind the forecast, the plans and the what-ifs (made-up figures).

Each test here stands for a wrong answer Hymn used to give.
"""
from __future__ import annotations

import asyncio
from datetime import datetime
from decimal import Decimal as D

import pytest

import finance_manager
import life_plans
from test_ledger_conversion import _event


@pytest.fixture()
def user(client, monkeypatch):
    monkeypatch.setattr(finance_manager, "_today_iso", lambda: "2027-01-01")
    monkeypatch.setattr(life_plans, "local_now", lambda u: datetime(2027, 1, 1, 9, 0))
    b = client.post("/api/auth/signup", json={"name": "M", "email": "projection@example.com",
                                              "password": "correct-horse-battery", "security_question": "Q?",
                                              "security_answer": "A"}).json()
    return {"id": b["user"]["id"], "headers": {"Authorization": f"Bearer {b['access_token']}"}}


def _acct(server, user, value, kind="bank", liquidity="liquid", acct="bank", as_of="2026-12-31"):
    asyncio.run(server.db.financial_accounts.insert_one({
        "id": acct, "user_id": user["id"], "name": acct, "account_type": kind, "currency": "INR",
        "current_value": value, "balance_as_of": f"{as_of}T00:00:00+00:00", "liquidity_type": liquidity}))


def _plan_money(client, user, **kw):
    r = client.post("/api/planned-money", headers=user["headers"],
                    json={"currency": "INR", "certainty": "sure", **kw})
    assert r.status_code == 201, r.text
    return r.json()


def _monthly(client, user, title, purpose, amount, start="2026-01", **kw):
    return _plan_money(client, user, title=title, direction="in" if purpose == "income" else "out", purpose=purpose,
                       amount=amount, repeat="monthly", start_month=start, **kw)


def _forecast(client, user):
    return client.get("/api/finance/forecast", headers=user["headers"]).json()["by_currency"][0]


def _cash(row):
    return D(row["projected_liquid_end_of_month"])


def _worth(row):
    return D(row["projected_net_worth_end_of_month"])


def _need(what, amount, **kw):
    return {"area": "money", "kind": "money", "what": what, "amount": amount, **kw}


def _life_plan(client, user, title, needs, target="2027-07-01"):
    r = client.post("/api/life-plans", headers=user["headers"],
                    json={"title": title, "target_date": target, "requirements": needs})
    assert r.status_code == 201, r.text
    return r.json()


def _loan(server, user, principal="10000000", months=240, first="2027-02-05", account_id=None, name="Home loan"):
    asyncio.run(server.db.life_objects.insert_one({
        "id": "loan-" + name, "user_id": user["id"], "type": "liability", "kind": "home_loan", "name": name,
        "currency": "INR", "started_on": "2027-01-01", "ended_on": None, "account_id": account_id,
        "loan_principal": principal, "annual_rate_percent": "8.5", "tenure_months": months,
        "first_emi_date": first, "method": "reducing"}))


def _usual_80k(server, user):
    """₹80,000 spent in each of the last three months; ₹10 L in the bank today."""
    _acct(server, user, "1240000", as_of="2026-09-01")
    for m in ("10", "11", "12"):
        _event(server.db, user["id"], "80000", f"2026-{m}-10", occurred_at=f"2026-{m}-10T10:00:00+00:00",
               occurred_at_precision="exact")


# 1. The same money can't pay for two things -------------------------------------------------

def test_needs_in_one_plan_share_the_money(client, server, user):
    _acct(server, user, "4000000")
    needs = [_need("Down payment", 3500000), _need("Stamp duty", 1000000), _need("Interiors", 1000000)]
    plan = _life_plan(client, user, "House", needs)
    assert plan["verdict"] == "doesnt_fit"
    assert sum(D(r["gap"]) for r in plan["requirements"]) == D("1500000")
    # Accepting it doesn't make the money appear.
    done = client.post(f"/api/life-plans/{plan['id']}/accept", headers=user["headers"]).json()
    assert done["verdict"] == "doesnt_fit" and sum(D(r["gap"]) for r in done["requirements"]) == D("1500000")
    # A plan that does fit still fits, to the last rupee.
    client.delete(f"/api/life-plans/{plan['id']}", headers=user["headers"])
    assert _life_plan(client, user, "Smaller", [_need("A", 2500000), _need("B", 1500000)])["verdict"] == "fits_now"


def test_money_needed_first_is_served_first(client, server, user):
    _acct(server, user, "100000")
    _monthly(client, user, "Salary", "income", "50000")
    plan = _life_plan(client, user, "Course", [_need("Exam fee", 60000, needed_by="2027-06-10"),
                                               _need("Joining fee", 90000, needed_by="2027-01-20")], "2027-06-30")
    got = {r["what"]: r for r in plan["requirements"]}
    assert got["Joining fee"]["status"] == "now" and got["Exam fee"]["status"] == "by_then"
    assert got["Exam fee"]["available_now"] == "10000.00"       # 1,00,000 less the 90,000 needed earlier
    assert got["Exam fee"]["built_up_by_then"] == "260000.00"   # plus five salaries
    assert [r["what"] for r in plan["requirements"]] == ["Exam fee", "Joining fee"]   # shown in the person's order


def test_two_plans_on_the_same_money_warn_each_other(client, server, user):
    _acct(server, user, "4000000")
    house = _life_plan(client, user, "House", [_need("Down payment", 3500000)])
    assert house["verdict"] == "fits_now" and house["competing"] == []
    car = _life_plan(client, user, "Car", [_need("Car", 3000000)])
    assert car["verdict"] == "fits_now"                         # on its own it does fit
    assert [(c["title"], c["short_by"]) for c in car["competing"]] == [("House", "2500000.00")]
    small = _life_plan(client, user, "Phone", [_need("Phone", 50000)])
    assert small["competing"] == []


# 2. What-ifs start from the same forecast the app shows --------------------------------------

def test_what_if_starts_from_the_forecast(client, server, user):
    _acct(server, user, "1000000")
    _monthly(client, user, "Salary", "income", "200000")
    _monthly(client, user, "Living", "spend", "120000")
    _monthly(client, user, "SIP", "investment", "10000")
    _plan_money(client, user, title="Trip", direction="out", purpose="spend", amount="50000", repeat="once",
                date="2027-03-10")
    f = _forecast(client, user)["months"]
    s = client.post("/api/finance/scenarios/save", headers=user["headers"], json={
        "name": "Job loss", "currency": "INR",
        "assumptions": {"salary_change_from_month": "2027-04", "salary_delta": "-200000"}}).json()
    e = client.post(f"/api/finance/scenarios/detail/{s['id']}/evaluate", headers=user["headers"]).json()
    assert [D(d["base_liquid"]) for d in e["diff"]] == [_cash(m) for m in f]
    assert D(e["diff"][11]["scenario_liquid"]) == _cash(f[11]) - 9 * 200000
    worth = e["base"]["net_worth_forecast"]["months"]
    assert [D(m["net_worth"]) for m in worth] == [_worth(m) for m in f]
    for m in worth:
        assert D(m["total_assets"]) - D(m["total_liabilities"]) == D(m["net_worth"])
    # Every line of a month explains its closing balance.
    for m in e["base"]["liquidity_forecast"]["months"]:
        assert D(m["closing_liquid_money"]) == (
            D(m["opening_liquid_money"]) + D(m["confirmed_recurring_income"]) + D(m["confirmed_one_time_income"])
            + D(m["expected_income"]) - D(m["recurring_expenses"]) - D(m["debt_payments"]) - D(m["savings"])
            - D(m["investments"]) - D(m["financial_commitments_due"]))


def test_a_new_commitment_is_judged_on_the_same_forecast(client, server, user):
    _acct(server, user, "50000")
    _monthly(client, user, "Salary", "income", "100000")
    r = client.post("/api/finance/decision-assessment", headers=user["headers"], json={
        "title": "Phone", "amount": "120000", "currency": "INR", "due_date": "2027-03-15", "priority": "medium"})
    assert r.status_code == 200, r.text
    assert r.json()["projected_liquidity_by_due_date"] == "230000.00"   # 50,000 + 3 salaries − 1,20,000
    assert r.json()["classification"] == "safe"


# 3. Loans under "things I owe" are in the forecast, once --------------------------------------

def test_loan_emis_are_in_the_forecast_and_in_plans(client, server, user):
    _acct(server, user, "1000000")
    before = _forecast(client, user)["months"]
    _loan(server, user)
    after = _forecast(client, user)["months"]
    assert _cash(after[0]) == _cash(before[0])                  # first EMI is in February
    assert _cash(before[1]) - _cash(after[1]) == D("86782.32")
    assert _cash(before[11]) - _cash(after[11]) == D("86782.32") * 11
    m = asyncio.run(life_plans.money_by(server.db, user["id"], "INR", "2027-04-10"))
    assert m["by_then"] == D("1000000") - D("86782.32") * 2     # February and March


@pytest.mark.parametrize("title,amount", [("Home loan", "90000"), ("Bank EMI", "86782")])
def test_an_emi_also_in_planned_money_counts_once(client, server, user, title, amount):
    _acct(server, user, "2000000")
    _monthly(client, user, title, "loan_payment", amount)
    before = _cash(_forecast(client, user)["months"][11])
    _loan(server, user)
    assert _cash(_forecast(client, user)["months"][11]) == before


def test_two_different_loans_both_count(client, server, user):
    _acct(server, user, "3000000")
    _monthly(client, user, "Car loan EMI", "loan_payment", "14000")
    before = _cash(_forecast(client, user)["months"][11])
    _loan(server, user)
    assert before - _cash(_forecast(client, user)["months"][11]) == D("86782.32") * 11


def test_an_emi_already_paid_this_month_is_not_taken_again(client, server, user, monkeypatch):
    monkeypatch.setattr(finance_manager, "_today_iso", lambda: "2027-02-10")
    _acct(server, user, "1000000")
    before = _forecast(client, user)["months"]
    _loan(server, user)                                         # EMI on the 5th
    after = _forecast(client, user)["months"]
    assert _cash(after[0]) == _cash(before[0]) and _cash(before[1]) - _cash(after[1]) == D("86782.32")


# 4. Repaying a loan isn't losing money; only the interest is ----------------------------------

def test_only_interest_lowers_net_worth(client, server, user):
    _acct(server, user, "2000000")
    _acct(server, user, "10000000", kind="home_loan", liquidity="illiquid", acct="hl")
    before = _forecast(client, user)["months"]
    _loan(server, user, account_id="hl")
    f = _forecast(client, user)
    after = f["months"]
    assert _worth(before[1]) - _worth(after[1]) == D("70833.33")          # ₹1 Cr × 8.5% ÷ 12
    assert after[1]["loan_principal"] == "15948.99"
    assert _cash(before[1]) - _cash(after[1]) == D("86782.32")
    assert "principal" not in f["basis"]


def test_an_emi_with_no_loan_behind_it_says_so(client, server, user):
    _acct(server, user, "2000000")
    before = _forecast(client, user)["months"][11]
    _monthly(client, user, "EMI", "loan_payment", "90000", start="2027-01")
    f = _forecast(client, user)
    assert _worth(before) - _worth(f["months"][11]) == D("1080000")       # can't split what we don't know
    assert "principal" in f["basis"]


# 5. A big month doesn't stop everyday life ------------------------------------------------------

def test_a_one_off_doesnt_wipe_out_everyday_spending(client, server, user):
    _usual_80k(server, user)
    before = _forecast(client, user)["months"]
    assert before[2]["usual_spending"] == "80000.00"
    plans_before = asyncio.run(life_plans.money_by(server.db, user["id"], "INR", "2027-04-01"))["by_then"]
    _plan_money(client, user, title="Trip", direction="out", purpose="spend", amount="250000", repeat="once",
                date="2027-03-10")
    _plan_money(client, user, title="Insurance", direction="out", purpose="spend", amount="60000", repeat="yearly",
                start_month="2027-03")
    after = _forecast(client, user)["months"]
    assert after[2]["usual_spending"] == "80000.00"
    assert _cash(before[2]) - _cash(after[2]) == D("310000")
    plans_after = asyncio.run(life_plans.money_by(server.db, user["id"], "INR", "2027-04-01"))["by_then"]
    assert plans_before - plans_after == D("310000")


def test_a_future_emi_or_bill_comes_on_top_of_everyday_spending(client, server, user):
    _usual_80k(server, user)
    _monthly(client, user, "Rent", "spend", "30000")
    before = _forecast(client, user)["months"]
    assert before[3]["usual_spending"] == "50000.00"            # the other 30,000 is the rent
    _monthly(client, user, "School fees", "spend", "40000", start="2027-06")
    _loan(server, user)
    after = _forecast(client, user)["months"]
    assert after[7]["usual_spending"] == "50000.00"
    assert _cash(before[6]) - _cash(after[6]) == D("86782.32") * 6 + 2 * 40000


def test_rent_that_ends_doesnt_come_back_as_everyday_spending(client, server, user):
    _usual_80k(server, user)
    _monthly(client, user, "Rent", "spend", "30000", end_month="2027-02")
    f = _forecast(client, user)["months"]
    assert [m["usual_spending"] for m in f[1:4]] == ["50000.00"] * 3


def _premium_paid_in_november(client, server, user, next_due):
    """₹80,000 a month, plus a ₹60,000 yearly premium paid in Nov 2026, typed in with its next due date."""
    _usual_80k(server, user)
    _event(server.db, user["id"], "60000", "2026-11-20", occurred_at="2026-11-20T10:00:00+00:00",
           occurred_at_precision="exact")
    _plan_money(client, user, title="Insurance", direction="out", purpose="spend", amount="60000",
                repeat="yearly", start_month=next_due)
    return _forecast(client, user)["months"]


def test_a_yearly_bill_paid_last_year_isnt_everyday_spending(client, server, user):
    f = _premium_paid_in_november(client, server, user, "2027-11")
    assert {m["usual_spending"] for m in f[1:]} == {"80000.00"}     # not 1,00,000 a month
    nov = next(m for m in f if m["month"] == "2027-11")
    assert nov["recurring_outflows"] == "60000.00"                  # and the premium on top when due


def test_a_yearly_bill_first_due_later_wasnt_paid_last_year(client, server, user):
    # First due in Nov 2028: last November's ₹60,000 was something else, so it stays in usual spending.
    f = _premium_paid_in_november(client, server, user, "2028-11")
    assert f[1]["usual_spending"] == "100000.00"
