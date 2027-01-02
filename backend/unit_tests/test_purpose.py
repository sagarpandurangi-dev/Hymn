"""Purpose: local groups for the causes people care about. Acceptance checks from the owner's handoff
(29 Nov 2026), plus the money block, edits, privacy of pending groups and the admin view."""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

import pytest

import metering
import purpose
import purpose_seed

BOSS = "boss@example.com"
PW = "correct-horse-battery"


@pytest.fixture(autouse=True)
def env(monkeypatch, server):
    monkeypatch.setenv("HYMN_ADMIN_EMAILS", BOSS)
    metering._counts.clear()
    asyncio.run(purpose.ensure_purpose_indexes(server.db))
    yield
    metering._counts.clear()


def _person(client, email, name="Asha"):
    b = client.post("/api/auth/signup", json={"name": name, "email": email, "password": PW,
                                               "security_question": "Q?", "security_answer": "A"}).json()
    return {"id": b["user"]["id"], "h": {"Authorization": f"Bearer {b['access_token']}"}}


def _group(**kw):
    return {"name": "Lake friends", "cause_tag": "Environment & Lakes", "area": "HSR Layout", "commitment": "monthly",
            "description": "Clean-up on the first Sunday.", "join_link": "https://chat.whatsapp.com/abc123", **kw}


def _seed(server, rows):
    asyncio.run(purpose_seed.seed(server.db, rows))


ROWS = [
    {"id": "cur-a", "name": "Dog shelter", "cause_tag": "Animals", "area": "Koramangala", "commitment": "weekly",
     "description": "Walks and feeding.", "join_link": "https://example.org/a"},
    {"id": "cur-b", "name": "Lake clean-up", "cause_tag": "Environment & Lakes", "area": "HSR Layout",
     "commitment": "monthly", "description": "Sunday mornings.", "join_link": "https://example.org/b"},
    {"id": "cur-c", "name": "Community kitchen", "cause_tag": "Hunger", "area": "Indiranagar",
     "commitment": "one_off", "description": "Cook and serve.", "join_link": "https://example.org/c"},
    {"id": "cur-d", "name": "Mumbai beach clean-up", "cause_tag": "Animals", "area": "Juhu", "city": "Mumbai",
     "commitment": "weekly", "description": "", "join_link": "https://example.org/d"},
]


def test_picks_up_to_three_causes(client):
    a = _person(client, "asha@example.com")
    assert client.get("/api/purpose/profile", headers=a["h"]).json()["set_up"] is False
    r = client.put("/api/purpose/profile", headers=a["h"], json={"causes": ["Animals", "Hunger"]})
    assert r.json()["causes"] == ["Animals", "Hunger"] and r.json()["city"] == "Bengaluru"
    assert client.put("/api/purpose/profile", headers=a["h"],
                      json={"causes": ["Animals", "Hunger", "Elderly", "Other"]}).status_code == 422
    assert client.put("/api/purpose/profile", headers=a["h"], json={"causes": ["Cricket"]}).status_code == 400


def test_two_causes_see_only_matching_live_groups_in_their_city(client, server):
    _seed(server, ROWS)
    a = _person(client, "asha@example.com")
    client.put("/api/purpose/profile", headers=a["h"], json={"causes": ["Animals", "Hunger"]})
    body = client.get("/api/purpose/groups", headers=a["h"]).json()
    assert sorted(g["name"] for g in body["groups"]) == ["Community kitchen", "Dog shelter"]
    assert all(g["badge"] == "Verified by Hymn" for g in body["groups"])
    # filter chips
    only = client.get("/api/purpose/groups", headers=a["h"], params={"cause": "Environment & Lakes"}).json()
    assert [g["name"] for g in only["groups"]] == ["Lake clean-up"]
    # hidden or pending groups never show
    asyncio.run(server.db.purpose_groups.update_one({"id": "cur-a"}, {"$set": {"status": "hidden"}}))
    assert [g["name"] for g in client.get("/api/purpose/groups", headers=a["h"]).json()["groups"]] == ["Community kitchen"]


def test_empty_state_invites_adding(client):
    a = _person(client, "asha@example.com")
    client.put("/api/purpose/profile", headers=a["h"], json={"causes": ["Health Camps"]})
    body = client.get("/api/purpose/groups", headers=a["h"]).json()
    assert body["groups"] == [] and body["empty"]["text"] == "No groups for your causes yet. Know one? Add it."


def test_add_as_task_lands_in_the_task_list(client, server):
    _seed(server, ROWS)
    a = _person(client, "asha@example.com")
    r = client.post("/api/purpose/groups/cur-a/task", headers=a["h"])
    assert r.status_code == 201, r.text
    titles = [t["title"] for t in client.get("/api/tasks", headers=a["h"]).json()]
    assert "Reach out to Dog shelter about volunteering" in titles


def test_animals_group_goes_live_with_community_badge(client):
    a, b = _person(client, "asha@example.com"), _person(client, "bina@example.com", "Bina")
    r = client.post("/api/purpose/groups", headers=a["h"], json=_group(cause_tag="Animals", name="Stray friends"))
    assert r.status_code == 201 and r.json()["status"] == "live" and r.json()["badge"] == "Community listed"
    client.put("/api/purpose/profile", headers=b["h"], json={"causes": ["Animals"]})
    assert [g["name"] for g in client.get("/api/purpose/groups", headers=b["h"]).json()["groups"]] == ["Stray friends"]


def test_kids_and_vulnerable_groups_wait_for_approval(client):
    a, b = _person(client, "asha@example.com"), _person(client, "bina@example.com", "Bina")
    boss = _person(client, BOSS, "Boss")
    kids = client.post("/api/purpose/groups", headers=a["h"], json=_group(cause_tag="Kids & Education", name="Reading club"))
    assert kids.json()["status"] == "pending" and kids.json()["sensitive"] is True
    ticked = client.post("/api/purpose/groups", headers=a["h"], json=_group(cause_tag="Animals", name="Therapy dogs", sensitive=True))
    assert ticked.json()["status"] == "pending"
    client.put("/api/purpose/profile", headers=b["h"], json={"causes": ["Kids & Education", "Animals"]})
    assert client.get("/api/purpose/groups", headers=b["h"]).json()["groups"] == []
    assert client.post(f"/api/purpose/groups/{kids.json()['id']}/task", headers=b["h"]).status_code == 404
    mine = client.get("/api/purpose/groups/mine", headers=a["h"]).json()["groups"]
    assert {g["status"] for g in mine} == {"pending"} and all(g["status_note"] for g in mine)
    # the owner approves one
    assert client.get("/api/admin/purpose", headers=b["h"]).status_code == 403
    listed = client.get("/api/admin/purpose", headers=boss["h"]).json()
    assert listed["counts"]["pending"] == 2 and "asha@example.com" not in str(listed)
    assert client.patch(f"/api/admin/purpose/{kids.json()['id']}", headers=boss["h"], json={"status": "live"}).status_code == 200
    assert [g["name"] for g in client.get("/api/purpose/groups", headers=b["h"]).json()["groups"]] == ["Reading club"]


@pytest.mark.parametrize("change", [
    {"join_link": "upi://pay?pa=shelter@okaxis"},
    {"join_link": "https://rzp.io/l/dogs"},
    {"join_link": "https://razorpay.me/@dogs"},
    {"join_link": "https://paytm.me/x1"},
    {"join_link": "https://www.instamojo.com/@dogs"},
    {"join_link": "https://ourshelter.org/donate"},
    {"join_link": "https://milaap.org/fundraisers/dogs"},
    {"description": "Send to dogshelter@ybl for food"},
    {"description": "Please donate whatever you can"},
    {"description": "Payment of 200 per session"},
])
def test_money_asks_are_refused(client, change):
    a = _person(client, "asha@example.com")
    r = client.post("/api/purpose/groups", headers=a["h"], json=_group(**change))
    assert r.status_code == 400 and r.json()["detail"] == "Groups on Hymn can only ask for time, not money."


def test_ordinary_links_and_emails_are_fine(client):
    a = _person(client, "asha@example.com")
    for link in ("https://chat.whatsapp.com/Kx12", "https://www.instagram.com/hsrlake/", "https://hsrlake.org"):
        assert client.post("/api/purpose/groups", headers=a["h"], json=_group(join_link=link)).status_code == 201
    ok = client.post("/api/purpose/groups", headers=a["h"], json=_group(description="Write to hello@hsrlake.org"))
    assert ok.status_code == 201
    assert client.post("/api/purpose/groups", headers=a["h"], json=_group(join_link="not a link")).status_code == 400
    assert client.post("/api/purpose/groups", headers=a["h"], json=_group(join_link="javascript:alert(1)")).status_code == 400


def _age(server, emails, days=8):
    old = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    asyncio.run(server.db.users.update_many({"email": {"$in": emails}}, {"$set": {"created_at": old}}))


def test_three_reports_hide_a_group(client, server):
    owner = _person(client, "owner@example.com", "Ola")
    g = client.post("/api/purpose/groups", headers=owner["h"], json=_group(cause_tag="Animals")).json()
    people = [_person(client, f"r{i}@example.com", f"R{i}") for i in range(3)]
    _age(server, [f"r{i}@example.com" for i in range(3)])
    assert client.post(f"/api/purpose/groups/{g['id']}/report", headers=owner["h"], json={"reason": "fake"}).status_code == 400
    client.post(f"/api/purpose/groups/{g['id']}/report", headers=people[0]["h"], json={"reason": "fake"})
    again = client.post(f"/api/purpose/groups/{g['id']}/report", headers=people[0]["h"], json={"reason": "fake"})
    assert again.json()["already"] is True                 # one report per person
    client.post(f"/api/purpose/groups/{g['id']}/report", headers=people[1]["h"], json={"reason": "asking_for_money"})
    client.put("/api/purpose/profile", headers=people[2]["h"], json={"causes": ["Animals"]})
    assert len(client.get("/api/purpose/groups", headers=people[2]["h"]).json()["groups"]) == 1
    client.post(f"/api/purpose/groups/{g['id']}/report", headers=people[2]["h"], json={"reason": "doesnt_exist"})
    assert client.get("/api/purpose/groups", headers=people[2]["h"]).json()["groups"] == []
    # editing doesn't bring a hidden group back; only the owner can
    assert client.patch(f"/api/purpose/groups/{g['id']}", headers=owner["h"], json={"area": "BTM"}).json()["status"] == "hidden"
    assert client.post(f"/api/purpose/groups/{g['id']}/report", headers=people[2]["h"],
                       json={"reason": "spam"}).status_code in (400, 404)


def test_creator_edits_and_deletes_only_their_own(client):
    a, b = _person(client, "asha@example.com"), _person(client, "bina@example.com", "Bina")
    g = client.post("/api/purpose/groups", headers=a["h"], json=_group(cause_tag="Animals")).json()
    assert client.patch(f"/api/purpose/groups/{g['id']}", headers=b["h"], json={"name": "Mine now"}).status_code == 404
    assert client.delete(f"/api/purpose/groups/{g['id']}", headers=b["h"]).status_code == 404
    e = client.patch(f"/api/purpose/groups/{g['id']}", headers=a["h"], json={"area": "BTM Layout"})
    assert e.json()["area"] == "BTM Layout" and e.json()["status"] == "live"
    assert client.patch(f"/api/purpose/groups/{g['id']}", headers=a["h"],
                        json={"description": "UPI dogs@okicici"}).status_code == 400
    # turning it into a kids group sends it back for a check
    assert client.patch(f"/api/purpose/groups/{g['id']}", headers=a["h"],
                        json={"cause_tag": "Kids & Education"}).json()["status"] == "pending"
    assert client.delete(f"/api/purpose/groups/{g['id']}", headers=a["h"]).status_code == 200
    assert client.get("/api/purpose/groups/mine", headers=a["h"]).json()["groups"] == []


def test_seed_is_safe_to_rerun_and_keeps_admin_status(client, server):
    _seed(server, ROWS)
    asyncio.run(server.db.purpose_groups.update_one({"id": "cur-a"}, {"$set": {"status": "hidden"}}))
    _seed(server, ROWS)
    assert asyncio.run(server.db.purpose_groups.count_documents({})) == 4
    assert asyncio.run(server.db.purpose_groups.find_one({"id": "cur-a"}))["status"] == "hidden"
    boss = _person(client, BOSS, "Boss")
    assert client.post("/api/admin/purpose/seed", headers=boss["h"]).json()["seeded"] == len(purpose_seed.GROUPS) == 0


def test_no_made_up_groups_and_old_placeholders_are_removed(server):
    import purpose
    assert purpose_seed.GROUPS == []
    asyncio.run(server.db.purpose_groups.insert_many([
        {"id": "cur-placeholder-1", "name": "[Placeholder] x", "source": "curated", "status": "live"},
        {"id": "cur-placeholder-9", "name": "Someone's real group", "source": "community", "status": "live"},
        {"id": "grp-1", "name": "Real", "source": "community", "status": "live"}]))
    asyncio.run(purpose.ensure_purpose_indexes(server.db))
    left = {g["id"] for g in asyncio.run(server.db.purpose_groups.find({}).to_list(length=None))}
    assert left == {"cur-placeholder-9", "grp-1"}


def test_new_accounts_and_curated_groups_cant_be_hidden_by_reports(client, server):
    """Security review, 2 Jan 2027: three throwaway accounts could hide any group, even ones Hymn checked."""
    owner = _person(client, "owner2@example.com", "Ola")
    g = client.post("/api/purpose/groups", headers=owner["h"], json=_group(cause_tag="Animals")).json()
    fresh = [_person(client, f"n{i}@example.com", f"N{i}") for i in range(3)]
    for p in fresh:
        client.post(f"/api/purpose/groups/{g['id']}/report", headers=p["h"], json={"reason": "fake"})
    doc = asyncio.run(server.db.purpose_groups.find_one({"id": g["id"]}))
    assert doc["status"] == "live"                          # reports kept for the owner, group still shown
    asyncio.run(server.db.purpose_groups.update_one({"id": g["id"]}, {"$set": {"source": "curated"}}))
    _age(server, [f"n{i}@example.com" for i in range(3)])
    late = _person(client, "n9@example.com", "N9")
    _age(server, ["n9@example.com"])
    client.post(f"/api/purpose/groups/{g['id']}/report", headers=late["h"], json={"reason": "fake"})
    assert asyncio.run(server.db.purpose_groups.find_one({"id": g["id"]}))["status"] == "live"
