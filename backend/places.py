"""Places in India, from the pincode.

The pincode is the key for place: a person or the planner gives a pincode (or a city/area name that
finds one), and the area, city, district and state come from India Post's directory, so "Whitefield",
"whitefield " and "White Field" are all 560066 → Whitefield, Bengaluru, Karnataka.

Data: India Post, All India Pincode Directory (data.gov.in), Government Open Data License – India
(attribution: ``ATTRIBUTION``); built into ``data/pincodes.json.gz`` by ``tools/build_pincodes.py``.
Loaded once, on first use. Locations (lat/lng) are approximate (median of the post offices, with hand
corrections in ``tools/build_pincodes.py``): fine for grouping, not for street distance.

Zones (``data/zones.json``, ``tools/build_zones.py``): fixed, non-overlapping groups of neighbouring
pincodes (Bengaluru: 16 zones of about 7 pincodes). "Near me" demand is asked for by zone, never by a
free radius, so overlapping questions can't be subtracted to single anyone out.
"""
from __future__ import annotations

import gzip
import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional

ATTRIBUTION = ("Contains data from India Post's All India Pincode Directory (data.gov.in), "
               "used under the Government Open Data License – India.")
_FILE = Path(__file__).resolve().parent / "data" / "pincodes.json.gz"

# The name a city goes by, for districts that aren't called that (most are: "CHENNAI" → Chennai).
_CITY_OF_DISTRICT = {
    "BENGALURU URBAN": "Bengaluru", "BENGALURU RURAL": "Bengaluru Rural", "MUMBAI SUBURBAN": "Mumbai",
    "NEW DELHI": "Delhi", "CENTRAL DELHI": "Delhi", "EAST DELHI": "Delhi", "NORTH DELHI": "Delhi",
    "NORTH EAST DELHI": "Delhi", "NORTH WEST DELHI": "Delhi", "SHAHDARA": "Delhi", "SOUTH DELHI": "Delhi",
    "SOUTH EAST DELHI": "Delhi", "SOUTH WEST DELHI": "Delhi", "WEST DELHI": "Delhi",
    "MEDCHAL MALKAJGIRI": "Hyderabad", "RANGAREDDY": "Hyderabad", "ERNAKULAM": "Kochi",
    "GAUTAM BUDDHA NAGAR": "Noida", "KAMRUP METROPOLITAN": "Guwahati", "NORTH 24 PARGANAS": "Kolkata",
    "SOUTH 24 PARGANAS": "Kolkata",
}
# Other names people type for a city.
ALIASES = {
    "bangalore": "bengaluru", "bengalore": "bengaluru", "blr": "bengaluru", "bombay": "mumbai",
    "navi mumbai": "thane", "madras": "chennai", "calcutta": "kolkata", "gurgaon": "gurugram",
    "poona": "pune", "trivandrum": "thiruvananthapuram", "mysore": "mysuru", "baroda": "vadodara",
    "cochin": "kochi", "ernakulam": "kochi", "new delhi": "delhi", "ncr": "delhi", "vizag": "visakhapatnam",
    "benares": "varanasi", "banaras": "varanasi", "pondicherry": "puducherry", "mangalore": "dakshina kannada",
    "mangaluru": "dakshina kannada", "hubli": "dharwad", "belgaum": "belagavi", "calicut": "kozhikode",
    "trichy": "tiruchirappalli", "secunderabad": "hyderabad", "cyberabad": "hyderabad", "noida": "noida",
    "greater noida": "noida", "allahabad": "prayagraj", "simla": "shimla", "gauhati": "guwahati",
}


def _title(s: str) -> str:
    small = {"and", "of", "the"}
    return " ".join(w.capitalize() if i == 0 or w.lower() not in small else w.lower()
                    for i, w in enumerate((s or "").lower().split()))


def _key(s: Optional[str]) -> str:
    return re.sub(r"[^a-z0-9 ]", "", re.sub(r"\s+", " ", (s or "").lower())).strip()


@lru_cache(maxsize=1)
def _data() -> Dict[str, list]:
    with gzip.open(_FILE, "rt", encoding="utf-8") as f:
        return json.load(f)


def city_of(district: str) -> str:
    return _CITY_OF_DISTRICT.get(district) or _title(district)


@lru_cache(maxsize=1)
def _cities() -> Dict[str, List[str]]:
    """city key → its pincodes."""
    out: Dict[str, List[str]] = {}
    for pin, row in _data().items():
        out.setdefault(_key(city_of(row[1])), []).append(pin)
    return out


@lru_cache(maxsize=1)
def _areas() -> Dict[str, List[str]]:
    """area name key → pincodes (main and other post office names)."""
    out: Dict[str, List[str]] = {}
    for pin, row in _data().items():
        for name in [row[0], *row[5]]:
            for k in {_key(name), _key(name).replace(" ", "")}:        # "White Field" finds Whitefield
                if k and pin not in out.setdefault(k, []):
                    out[k].append(pin)
    return out


_ZONES_FILE = Path(__file__).resolve().parent / "data" / "zones.json"


@lru_cache(maxsize=1)
def _zones() -> Dict[str, dict]:
    with open(_ZONES_FILE, encoding="utf-8") as f:
        return json.load(f)["zones"]


@lru_cache(maxsize=1)
def _zone_of_pin() -> Dict[str, str]:
    return {p: zid for zid, z in _zones().items() for p in z["pincodes"]}


def zone_of(pincode: Optional[str]) -> Optional[dict]:
    """{id, name} of the fixed neighbourhood zone a pincode belongs to (Bengaluru so far), else None."""
    zid = _zone_of_pin().get(str(pincode or ""))
    return {"id": zid, "name": _zones()[zid]["name"]} if zid else None


def zones(city: Optional[str] = None) -> List[dict]:
    """The zones (of one city): [{id, name, city, pincodes}]."""
    name = city_name(city) if city else None
    return [{"id": zid, **z} for zid, z in _zones().items() if not name or z["city"] == name]


def zone(zone_id: Optional[str]) -> Optional[dict]:
    z = _zones().get((zone_id or "").strip().lower())
    return {"id": zone_id.strip().lower(), **z} if z else None


def lookup(pincode: Optional[str]) -> Optional[dict]:
    """{pincode, area, city, district, state, lat, lng} or None for an unknown pincode."""
    pin = re.sub(r"\D", "", str(pincode or ""))
    row = _data().get(pin) if len(pin) == 6 else None
    if not row:
        return None
    z = zone_of(pin)
    return {"pincode": pin, "area": row[0], "city": city_of(row[1]), "district": _title(row[1]),
            "state": _title(row[2]), "lat": row[3], "lng": row[4], "zone": z["id"] if z else "",
            "zone_name": z["name"] if z else ""}


def city_key(name: Optional[str]) -> Optional[str]:
    """The city's key if it's a city we know ("Bangalore" → "bengaluru"), else None."""
    k = _key(name)
    k = ALIASES.get(k, k)
    return k if k in _cities() else None


def city_name(name: Optional[str]) -> Optional[str]:
    k = city_key(name)
    return lookup(_cities()[k][0])["city"] if k else None


def find(area: Optional[str] = None, city: Optional[str] = None, limit: int = 10) -> List[dict]:
    """Places matching an area name (and city), best first: exact name, then names starting with it."""
    ck = city_key(city) if city else None
    ak = _key(area)
    pins: List[str] = []
    if ak:
        pins = list(_areas().get(ak) or _areas().get(ak.replace(" ", ""), []))
        if len(pins) < limit and len(ak) >= 3:
            for name, ps in _areas().items():
                if name != ak and name.startswith(ak):
                    pins += [p for p in ps if p not in pins]
    elif ck:
        pins = list(_cities()[ck])
    out = [lookup(p) for p in pins]
    if ck:
        out = [p for p in out if _key(p["city"]) == ck]
    return out[:limit]


def resolve(pincode: Optional[str] = None, city: Optional[str] = None, area: Optional[str] = None) -> dict:
    """The place to store for an intent. The pincode wins; else an area (in the city) that points to one
    pincode; else just the city. Unknown words are dropped, never stored as typed."""
    hit = lookup(pincode)
    if not hit and area:
        found = find(area, city, limit=50)
        same = [p["pincode"] for p in found
                if _key(p["area"]).replace(" ", "") == _key(area).replace(" ", "")]
        pins = set(same) or {p["pincode"] for p in found}
        if len(pins) == 1:
            hit = lookup(pins.pop())
    if hit:
        return {**hit, "known": True}
    name = city_name(city)
    return {"pincode": "", "area": "", "city": name or "", "district": "", "state": "", "lat": None,
            "lng": None, "zone": "", "zone_name": "", "known": bool(name)}
