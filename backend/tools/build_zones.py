"""Build backend/data/zones.json: fixed, non-overlapping neighbourhood zones (groups of nearby pincodes).

Sellers ask for demand by zone, never by a free radius or a hand-picked set of pincodes, so two
overlapping questions can't be subtracted to single people out. Zones are permanent once published:
``data/zones.json`` (committed) is the record; this script only made version 1. Later changes edit that
file by hand (a pincode may move zone in a new version); zone ids are never reused.

    python -I tools/build_zones.py            (from backend/)

Bengaluru first: the pincodes of Bengaluru Urban district, grouped by location (cut in halves along
the longer side until each group has at most 8 pincodes; the same input always gives the same zones), named after the area nearest the
zone's centre. Pincodes without a location join the zone of the nearest pincode number.
"""
import gzip
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CITIES = {"blr": {"city": "Bengaluru", "districts": {"BENGALURU URBAN"}, "max_size": 8}}


# Names people recognise (labels only; the ids are what stay fixed). Checked against the pincodes in
# each zone of version 1.
NAMES = {
    "blr-01": "Yelahanka & Hessarghatta", "blr-02": "Hebbal, Sahakaranagar & Airport",
    "blr-03": "Jalahalli & Vidyaranyapura", "blr-04": "RT Nagar & Kalyan Nagar",
    "blr-05": "Basaveshwaranagar & Peenya", "blr-06": "Rajajinagar & Yeshwanthpur",
    "blr-07": "MG Road, Shivajinagar & Malleswaram", "blr-08": "Indiranagar, KR Puram & Whitefield",
    "blr-09": "Vijayanagar & Nagarbhavi", "blr-10": "Basavanagudi & Chickpet",
    "blr-11": "Wilson Garden & Koramangala 6th Block", "blr-12": "Koramangala, Domlur & Bellandur",
    "blr-13": "JP Nagar, RR Nagar & Kengeri", "blr-14": "HSR Layout, Jayanagar & Bannerghatta Road",
    "blr-15": "Kanakapura Road & Bannerghatta", "blr-16": "Electronics City & Anekal",
}


def km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def split(points: dict, pins: list, max_size: int) -> list:
    """Cut the group in two along its longer side (north-south or east-west) at the median, again and
    again, until every group has at most ``max_size`` pincodes: compact, even, never overlapping."""
    if len(pins) <= max_size:
        return [pins]
    lat = [points[p][0] for p in pins]
    lng = [points[p][1] for p in pins]
    ns = (max(lat) - min(lat)) * 111
    ew = (max(lng) - min(lng)) * 111 * math.cos(math.radians(sum(lat) / len(lat)))
    axis = 0 if ns >= ew else 1
    ordered = sorted(pins, key=lambda p: (points[p][axis], p))
    half = len(ordered) // 2
    return split(points, ordered[:half], max_size) + split(points, ordered[half:], max_size)


def build() -> dict:
    data = json.load(gzip.open(ROOT / "data" / "pincodes.json.gz", "rt", encoding="utf-8"))
    out = {}
    for prefix, spec in CITIES.items():
        mine = {p: r for p, r in data.items() if r[1] in spec["districts"]}
        located = {p: (r[3], r[4]) for p, r in mine.items() if r[3] is not None}
        groups = []
        for pins in split(located, sorted(located), spec["max_size"]):
            centre = (sum(located[p][0] for p in pins) / len(pins), sum(located[p][1] for p in pins) / len(pins))
            groups.append((centre, pins))
        groups.sort(key=lambda cg: (-round(cg[0][0], 2), cg[0][1]))                          # north → south
        for n, (centre, pins) in enumerate(groups, 1):
            name = mine[min(pins, key=lambda p: km(located[p], centre))][0]
            zid = f"{prefix}-{n:02d}"
            out[zid] = {"name": NAMES.get(zid, name), "city": spec["city"], "pincodes": sorted(pins)}
        for p in sorted(set(mine) - set(located)):
            near = min(located, key=lambda q: abs(int(q) - int(p)))
            zid = next(z for z, v in out.items() if near in v["pincodes"])
            out[zid]["pincodes"] = sorted(out[zid]["pincodes"] + [p])
    return {"version": 1, "zones": out}


if __name__ == "__main__":
    dest = ROOT / "data" / "zones.json"
    dest.write_text(json.dumps(build(), indent=1, ensure_ascii=False))
    z = json.loads(dest.read_text())["zones"]
    for zid, v in z.items():
        print(zid, v["name"], len(v["pincodes"]))
