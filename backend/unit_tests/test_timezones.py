"""Time zone search by city (tester note, 27 Nov 2026: typing "Bangalore" found nothing)."""
from __future__ import annotations

from datetime import datetime, timezone

import timezones as T


def _first(q):
    r = T.search(q)
    return (r[0]["label"], r[0]["zone"]) if r else None


def test_cities_people_type_find_their_zone():
    assert _first("Bangalore") == ("Bengaluru, India", "Asia/Kolkata")
    assert _first("Whitefield") == ("Whitefield, Bengaluru, India", "Asia/Kolkata")
    assert _first("Calcutta") == ("Kolkata, India", "Asia/Kolkata")          # never the old zone name
    assert _first("dubai") == ("Dubai, UAE", "Asia/Dubai")
    assert _first("NYC") == ("New York, USA", "America/New_York")
    assert _first("India") == ("India", "Asia/Kolkata")
    assert _first("Adelaide")[1] == "Australia/Adelaide"
    assert T.search("x") == []
    labels = [r["label"] for r in T.search("dubai")]
    assert "Dubai (Asia/Dubai)" not in labels                              # no duplicate of Dubai, UAE


def test_offset_and_local_time():
    noon = datetime(2027, 1, 2, 12, 0, tzinfo=timezone.utc)
    assert T.describe("Asia/Kolkata", noon) == {"offset": "UTC+5:30", "now": "17:30"}
    assert T.describe("America/New_York", noon) == {"offset": "UTC−5", "now": "07:00"}


def test_route_needs_sign_in(client):
    assert client.get("/api/timezones/search", params={"q": "Bangalore"}).status_code == 401
    b = client.post("/api/auth/signup", json={"name": "A", "email": "tz@example.com", "password": "correct-horse-battery",
                                              "security_question": "Q?", "security_answer": "A"}).json()
    r = client.get("/api/timezones/search", params={"q": "Bangalore"},
                   headers={"Authorization": f"Bearer {b['access_token']}"})
    assert r.status_code == 200
    top = r.json()["results"][0]
    assert top["label"] == "Bengaluru, India" and top["zone"] == "Asia/Kolkata" and top["offset"] == "UTC+5:30"
