"""Curated Purpose groups ("Verified by Hymn").

None for now: groups are listed by people. To add a real group the owner has checked, add a row below and
seed (admin page → Purpose → "Add curated groups", or `python purpose_seed.py` with MONGO_URL and DB_NAME
set). Seeding is safe to run again: rows are matched by their fixed `id` and refreshed; a row's status set
on the admin page is kept.

Each row: id (fixed, starts with "cur-"), name, cause_tag (one of purpose.CAUSES), area, city, commitment
(one_off / weekly / monthly / flexible), description (≤ 280 characters; no money asks), join_link (https).
"""
from __future__ import annotations

from datetime import datetime, timezone

# Empty on purpose (owner, 2 Jan 2027: "let people add these, I don't want to fake it"). Groups come from
# people ("Community listed"). Add a row here only for a real group the owner has checked.
GROUPS: list = []

# The ids of the placeholder rows that were here until 2 Jan 2027; removed from the database at startup.
PLACEHOLDER_PREFIX = "cur-placeholder-"


async def remove_placeholders(db) -> int:
    """Delete the old placeholder rows, if they were ever seeded."""
    import re
    res = await db.purpose_groups.delete_many({"id": {"$regex": "^" + re.escape(PLACEHOLDER_PREFIX)},
                                               "source": "curated"})
    return res.deleted_count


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
