"""Screens ask the database together, not one question at a time.

The server (Singapore) and the database (Mumbai) are in different cities, so
every question is a ~60 ms trip. These tests add that delay to a test
database and check the screens stay quick, still say exactly the same, and
never run the money-book sync twice in one screen load (which could write
entries twice).
"""
from __future__ import annotations

import asyncio
import time

import pytest

import request_cache

LAT = 0.1   # a trip from Singapore to the database in Mumbai is ~60 ms
CUR = {"find", "aggregate"}
CO = {"find_one", "count_documents", "insert_one", "insert_many", "update_one", "update_many", "delete_one",
      "delete_many", "replace_one", "find_one_and_update", "distinct", "bulk_write"}


class Cur:
    def __init__(self, c): self._c = c
    def __getattr__(self, a):
        v = getattr(self._c, a)
        if a == "to_list":
            async def f(*x, **k):
                await asyncio.sleep(LAT); return await v(*x, **k)
            return f
        if callable(v):
            def g(*x, **k):
                r = v(*x, **k); return Cur(r) if r is not None and hasattr(r, "to_list") else r
            return g
        return v
    def __aiter__(self):
        async def gen():
            await asyncio.sleep(LAT)
            async for d in self._c: yield d
        return gen()


class Coll:
    def __init__(self, c): self._c = c
    def __getattr__(self, a):
        v = getattr(self._c, a)
        if a in CUR:
            return lambda *x, **k: Cur(v(*x, **k))
        if a in CO:
            async def f(*x, **k):
                await asyncio.sleep(LAT); return await v(*x, **k)
            return f
        return v


class DB:
    def __init__(self, d): self._d = d
    def __getattr__(self, a):
        v = getattr(self._d, a)
        return Coll(v) if type(v).__name__.endswith("Collection") else v
    def __getitem__(self, a): return Coll(self._d[a])


def seed(client, server):
    b = client.post("/api/auth/signup", json={"name": "M", "email": "c@example.com", "password": "correct-horse-battery",
                                              "security_question": "Q?", "security_answer": "A"}).json()
    h = {"Authorization": f"Bearer {b['access_token']}"}
    uid = b["user"]["id"]
    for n, kind in (("bank", "bank"), ("card", "credit_card")):
        asyncio.run(server.db.financial_accounts.insert_one({"id": n, "user_id": uid, "name": n, "account_type": kind,
            "currency": "INR", "current_value": "100000", "balance_as_of": "2026-12-01T00:00:00+00:00",
            "liquidity_type": "liquid"}))
    for t in ("Salary", "Rent", "SIP"):
        client.post("/api/planned-money", headers=h, json={"currency": "INR", "certainty": "sure", "title": t,
            "direction": "in" if t == "Salary" else "out", "purpose": {"Salary": "income", "Rent": "spend", "SIP": "investment"}[t],
            "amount": "10000", "repeat": "monthly", "start_month": "2026-06"})
    r = client.post("/api/work/roles", headers=h, json={"type": "salaried", "organisation": "Co", "title": "Analyst",
        "started_on": "2025-01-01", "start_time": "09:30", "end_time": "18:00", "commute_minutes": 45})
    assert r.status_code == 201, r.text
    for t in ("House", "Car"):
        client.post("/api/life-plans", headers=h, json={"title": t, "target_date": "2027-09-01", "requirements": [
            {"area": "money", "kind": "money", "what": "Money", "amount": 100000}]})
    client.post("/api/people", headers=h, json={"name": "Amma", "relation": "mother", "circle": "inner", "birthday": "03-15"})
    return h



@pytest.mark.parametrize("path,limit", [("screens/today", 1.2), ("screens/life", 2.0), ("screens/finance", 2.0),
                                        ("work/week", 0.8)])
def test_screens_are_quick_over_a_slow_database(client, server, monkeypatch, path, limit):
    h = seed(client, server)
    before = client.get("/api/" + path, headers=h).json()
    monkeypatch.setattr(server, "db", DB(server.db))
    t = time.time()
    r = client.get("/api/" + path, headers=h)
    took = time.time() - t
    assert r.status_code == 200
    # One question after another took 13-37 trips here (1.3-3.7 s); together it's 2-10.
    assert took < limit, f"{path} took {took:.2f}s"
    if path != "screens/today":           # Today's free time moves with the clock
        assert _same(r.json(), before)


def _same(a, b) -> bool:
    if isinstance(a, dict):
        keys = (set(a) | set(b)) - {"generated_at"}
        return isinstance(b, dict) and all(_same(a.get(k), b.get(k)) for k in keys)
    if isinstance(a, list):
        return isinstance(b, list) and len(a) == len(b) and all(_same(x, y) for x, y in zip(a, b))
    return a == b


def test_the_money_book_sync_runs_once_per_screen(client, server, monkeypatch):
    import ledger_sync
    h = seed(client, server)
    real, calls = ledger_sync._sync, []

    async def counted(db, user_id):
        calls.append(user_id)
        await asyncio.sleep(0.01)          # long enough for the other parts to ask meanwhile
        return await real(db, user_id)
    monkeypatch.setattr(ledger_sync, "_sync", counted)
    for path in ("screens/today", "screens/life", "screens/finance"):
        calls.clear()
        assert client.get("/api/" + path, headers=h).status_code == 200
        assert len(calls) == 1, path


def test_once_shares_one_answer_and_forgets_failures():
    runs = []

    async def slow():
        runs.append(1)
        await asyncio.sleep(0.01)
        return len(runs)

    async def boom():
        runs.append(1)
        raise ValueError("no")

    async def main():
        token = request_cache.begin()
        try:
            a, b = await request_cache.together(request_cache.once("k", slow), request_cache.once("k", slow))
            assert (a, b) == (1, 1) and len(runs) == 1
            for _ in range(2):
                with pytest.raises(ValueError):
                    await request_cache.once("bad", boom)
            assert len(runs) == 3            # a failure isn't remembered
        finally:
            request_cache.finish(token)
        # Outside a read request nothing is shared and nothing runs at the same time.
        order = []

        async def step(n):
            order.append(("start", n))
            await asyncio.sleep(0)
            order.append(("end", n))
        await request_cache.together(step(1), step(2))
        assert order == [("start", 1), ("end", 1), ("start", 2), ("end", 2)]
    asyncio.run(main())
