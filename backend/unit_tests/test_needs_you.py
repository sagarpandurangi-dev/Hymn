"""Today leads with what needs you; Money and My week get the design's missing numbers (made-up figures)."""
from __future__ import annotations

import asyncio
from datetime import date, timedelta

import pytest

import life_plans
from test_ledger_conversion import _account, _event

TODAY = date.today()


def _iso(d: date) -> str:
    return d.isoformat()


@pytest.fixture()
def user(client, server):
    b = client.post("/api/auth/signup", json={"name": "Asha", "email": "needs@example.com",
                                              "password": "correct-horse-battery", "security_question": "Q?",
                                              "security_answer": "A"}).json()
    asyncio.run(server.db.users.update_one({"id": b["user"]["id"]}, {"$set": {"plan": "premium"}}))
    return {"id": b["user"]["id"], "headers": {"Authorization": f"Bearer {b['access_token']}"}}


def _today(client, user):
    r = client.get("/api/screens/today", headers=user["headers"])
    assert r.status_code == 200, r.text
    return r.json()


def _planned(client, user, **kw):
    r = client.post("/api/planned-money", headers=user["headers"], json={"currency": "INR", "certainty": "sure", **kw})
    assert r.status_code == 201, r.text
    return r.json()


# What needs you ----------------------------------------------------------------------------------

def test_a_payment_due_shows_with_one_tap_to_settle_it(client, user):
    bill = _planned(client, user, title="Card bill", direction="out", purpose="spend", amount="18400",
                    repeat="once", date=_iso(TODAY + timedelta(days=3)))
    _planned(client, user, title="School fees", direction="out", purpose="spend", amount="25000",
             repeat="once", date=_iso(TODAY - timedelta(days=2)))
    _planned(client, user, title="Far away", direction="out", purpose="spend", amount="100",
             repeat="once", date=_iso(TODAY + timedelta(days=20)))
    items = _today(client, user)["needs_you"]
    assert [m["title"] for m in items] == ["School fees", "Card bill"]       # late first; far away left out
    assert items[0]["when"] == "2 days late" and items[1]["detail"] == "₹18,400"
    act = items[1]["action"]
    assert act["label"] == "Paid" and act["method"] == "PATCH"
    # Doing the action settles it: the moment goes away.
    r = client.request(act["method"], act["path"], headers=user["headers"], json=act["body"])
    assert r.status_code == 200, r.text
    assert [m["title"] for m in _today(client, user)["needs_you"]] == ["School fees"]
    assert bill["id"] not in str(_today(client, user)["needs_you"])


def test_money_that_should_have_arrived_asks_if_it_did(client, user):
    _planned(client, user, title="Bonus", direction="in", purpose="income", amount="50000",
             repeat="once", date=_iso(TODAY - timedelta(days=1)))
    m = _today(client, user)["needs_you"][0]
    assert m["title"] == "Did Bonus arrive?" and m["action"]["label"] == "Arrived"
    client.request(m["action"]["method"], m["action"]["path"], headers=user["headers"], json=m["action"]["body"])
    assert _today(client, user)["needs_you"] == []


def test_moments_from_people_and_work(client, user):
    soon = TODAY + timedelta(days=2)
    r = client.post("/api/people", headers=user["headers"],
                    json={"name": "Amma", "relation": "mother", "circle": "inner", "birthday": f"1962-{soon:%m-%d}"})
    assert r.status_code == 201, r.text
    r = client.post("/api/work/roles", headers=user["headers"], json={
        "type": "salaried", "organisation": "Acme", "title": "Analyst", "started_on": "2024-01-01",
        "start_time": "09:30", "end_time": "18:00", "next_appraisal": _iso(TODAY + timedelta(days=10))})
    assert r.status_code == 201, r.text
    items = {m["kind"]: m for m in _today(client, user)["needs_you"]}
    assert items["person_day"]["title"] == "Amma's birthday"
    assert items["person_day"]["detail"] == f"Turns {soon.year - 1962}"
    assert items["appraisal_soon"]["title"] == "Appraisal at Acme" and items["appraisal_soon"]["when"] == "In 10 days"
    assert "health" not in {m["area"] for m in items.values()}           # no health without consent


def test_at_most_five_and_the_rest_counted(client, user):
    for n in range(7):
        _planned(client, user, title=f"Bill {n}", direction="out", purpose="spend", amount="100",
                 repeat="once", date=_iso(TODAY + timedelta(days=n % 7)))
    body = _today(client, user)
    assert len(body["needs_you"]) == 5 and body["needs_you_more"] == 2


def test_a_plan_that_slipped_needs_attention(client, user, server):
    _account(server.db, user["id"], "bank", value="100000")
    plan = client.post("/api/life-plans", headers=user["headers"], json={
        "title": "Trip", "target_date": _iso(TODAY + timedelta(days=200)),
        "requirements": [{"area": "money", "kind": "money", "what": "Tickets", "amount": 50000}]}).json()
    assert client.post(f"/api/life-plans/{plan['id']}/accept", headers=user["headers"]).status_code == 200
    assert "plan_slipping" not in {m["kind"] for m in _today(client, user)["needs_you"]}
    # The money goes: the plan slips from covered to short.
    asyncio.run(server.db.financial_accounts.update_one({"id": "bank"}, {"$set": {"current_value": "1000"}}))
    m = next(m for m in _today(client, user)["needs_you"] if m["kind"] == "plan_slipping")
    assert m["title"] == "Trip needs attention" and m["detail"].startswith("Tickets has slipped — short by ₹")


# Free to spend this month --------------------------------------------------------------------------

def test_free_to_spend_this_month_after_bills_and_savings(client, user, server):
    _account(server.db, user["id"], "bank", value="200000", as_of=f"{_iso(TODAY.replace(day=1) - timedelta(days=40))}"
             "T00:00:00+00:00")
    month = _iso(TODAY)[:7]
    _planned(client, user, title="Salary", direction="in", purpose="income", amount="100000", repeat="monthly",
             start_month="2026-01")
    _planned(client, user, title="Rent", direction="out", purpose="spend", amount="30000", repeat="monthly",
             start_month="2026-01")
    _planned(client, user, title="House savings", direction="out", purpose="saving", amount="10000",
             repeat="monthly", start_month="2026-01")
    # Spent so far this month: the rent and ₹5,000 of everyday things.
    _event(server.db, user["id"], "30000", _iso(TODAY), description="Rent")
    _event(server.db, user["id"], "5000", _iso(TODAY), description="Groceries")
    money = client.get("/api/screens/finance", headers=user["headers"]).json()["headline"]["free_this_month"]
    assert (money["of"], money["spent"], money["left"]) == ("60000.00", "5000.00", "55000.00")
    assert money["left_label"] == "₹55,000" and money["of_label"] == "₹60,000"
    assert money["share_left"] == pytest.approx(0.917, abs=0.001)
    assert money["note"] == "After Rent and House savings"
    today_money = _today(client, user)["money"]
    assert today_money["basis"] == "month" and today_money["label"] == "₹55,000" and today_money["of"] == "60000.00"
    assert month


def test_without_planned_income_today_shows_money_in_the_bank(client, user, server):
    _account(server.db, user["id"], "bank", value="42000")
    body = client.get("/api/screens/finance", headers=user["headers"]).json()["headline"]
    assert body["free_this_month"] is None and body["worth_change"] is None      # not on the money book
    assert _today(client, user)["money"]["basis"] == "balance"


def test_worth_change_since_last_month_on_the_money_book(client, user, server):
    last_month = TODAY.replace(day=1) - timedelta(days=20)
    _account(server.db, user["id"], "bank", value="100000", as_of=f"{_iso(last_month)}T00:00:00+00:00")
    r = client.get("/api/ledger/conversion/preview", headers=user["headers"]).json()
    assert client.post("/api/ledger/conversion/apply", headers=user["headers"],
                       json={"fingerprint": r["fingerprint"]}).status_code == 200
    _event(server.db, user["id"], "14200", _iso(TODAY), direction="inflow", description="Freelance",
           occurred_at=f"{_iso(TODAY)}T09:00:00+00:00", occurred_at_precision="exact")
    change = client.get("/api/screens/finance", headers=user["headers"]).json()["headline"]["worth_change"]
    since = (TODAY.replace(day=1) - timedelta(days=1)).strftime("%B")
    assert change["amount"] == "14200.00" and change["direction"] == "up"
    assert change["label"] == f"↑ ₹14,200 since {since}"


# My week: the headline and one thing for next week ---------------------------------------------------

def test_work_ran_over_so_leave_on_time_on_the_longest_day(client, user):
    role = client.post("/api/work/roles", headers=user["headers"], json={
        "type": "salaried", "organisation": "Acme", "title": "Analyst", "started_on": "2024-01-01",
        "start_time": "09:00", "end_time": "18:00"}).json()
    monday = TODAY - timedelta(days=TODAY.weekday())
    for day, extra in ((monday + timedelta(days=1), 60), (monday + timedelta(days=3), 120)):
        r = client.post("/api/work/days", headers=user["headers"],
                        json={"role_id": role["id"], "date": _iso(day), "extra_minutes": extra})
        assert r.status_code in (200, 201), r.text
    week = client.get(f"/api/reports/time?week_start={_iso(monday)}", headers=user["headers"]).json()
    assert week["headline"]["work_over_hours"] == "3.0"
    assert week["headline"]["text"].endswith("Work ran 3 hours over.")
    assert week["next_week"] == {"area": "family",
                                 "text": f"Leave {(monday + timedelta(days=3)):%A} at 6 to get family time back."}


def test_a_quiet_week_suggests_nothing(client, user):
    week = client.get("/api/reports/time", headers=user["headers"]).json()
    assert week["next_week"] is None and week["headline"]["text"] == "You lived 0 hours on purpose this week."


def test_clock_words():
    import time_reports
    assert [time_reports._clock(t) for t in ("18:00", "18:30", "09:05", "00:00", "bad")] == \
        ["6", "6:30", "9:05", "12", None]
    assert life_plans  # imported for the plan test's patches elsewhere
