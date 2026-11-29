"""Curated Purpose groups ("Verified by Hymn"), Bengaluru.

The owner fills in the real ~30 groups here. Every row below is a PLACEHOLDER: replace or delete them before
seeding production (admin page → Purpose → "Add curated groups", or `python purpose_seed.py` with MONGO_URL
and DB_NAME set). Seeding is safe to run again: rows are matched by their fixed `id` and refreshed; a row's
status set on the admin page is kept.

Each row: id (fixed, starts with "cur-"), name, cause_tag (one of purpose.CAUSES), area, city, commitment
(one_off / weekly / monthly / flexible), description (≤ 280 characters; no money asks), join_link (https).
"""
from __future__ import annotations

from datetime import datetime, timezone

GROUPS = [
    {"id": "cur-placeholder-1", "name": "[Placeholder] Koramangala dog shelter volunteers", "cause_tag": "Animals",
     "area": "Koramangala", "commitment": "weekly",
     "description": "PLACEHOLDER. Weekend walks, feeding and cleaning at a local shelter.",
     "join_link": "https://example.com/placeholder-1"},
    {"id": "cur-placeholder-2", "name": "[Placeholder] HSR lake clean-up", "cause_tag": "Environment & Lakes",
     "area": "HSR Layout", "commitment": "monthly",
     "description": "PLACEHOLDER. First Sunday of the month, 7–9 am, gloves provided.",
     "join_link": "https://example.com/placeholder-2"},
    {"id": "cur-placeholder-3", "name": "[Placeholder] Weekend reading circle for kids", "cause_tag": "Kids & Education",
     "area": "Jayanagar", "commitment": "weekly",
     "description": "PLACEHOLDER. Read with children at a community library on Saturdays.",
     "join_link": "https://example.com/placeholder-3"},
    {"id": "cur-placeholder-4", "name": "[Placeholder] Elder companionship visits", "cause_tag": "Elderly",
     "area": "Malleshwaram", "commitment": "flexible",
     "description": "PLACEHOLDER. Spend an hour talking with residents of a home for the elderly.",
     "join_link": "https://example.com/placeholder-4"},
    {"id": "cur-placeholder-5", "name": "[Placeholder] Community kitchen, Indiranagar", "cause_tag": "Hunger",
     "area": "Indiranagar", "commitment": "one_off",
     "description": "PLACEHOLDER. Help cook and serve meals on a weekday evening.",
     "join_link": "https://example.com/placeholder-5"},
    {"id": "cur-placeholder-6", "name": "[Placeholder] Mentor a first-generation graduate", "cause_tag": "Teaching & Mentoring",
     "area": "Whitefield", "commitment": "monthly",
     "description": "PLACEHOLDER. One video call a month to help with CVs and interviews.",
     "join_link": "https://example.com/placeholder-6"},
]


async def seed(db, groups=None) -> int:
    import purpose
    now = datetime.now(timezone.utc).isoformat()
    n = 0
    for row in groups if groups is not None else GROUPS:
        g = purpose._check({"city": "Bengaluru", "sensitive": False, **row})
        existing = await db.purpose_groups.find_one({"id": row["id"]}, {"_id": 0, "status": 1, "created_at": 1})
        await db.purpose_groups.update_one({"id": row["id"]}, {"$set": {
            **g, "source": "curated", "created_by": None, "updated_at": now,
            "status": (existing or {}).get("status", "live")},
            "$setOnInsert": {"report_count": 0, "created_at": now}}, upsert=True)
        n += 1
    return n


if __name__ == "__main__":
    import asyncio
    import os

    from motor.motor_asyncio import AsyncIOMotorClient

    database = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    print("seeded", asyncio.run(seed(database)))
