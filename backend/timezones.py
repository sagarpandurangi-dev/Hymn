"""Find a time zone by city: "Bangalore", "Whitefield", "Dubai", "New York", "India", "Kolkata".

The welcome screen used to search time zone names only ("Asia/Kolkata"), so typing "Bangalore" found
nothing (tester note, 27 Nov 2026). Indian cities and areas come from the pincode directory (all India is
Asia/Kolkata); the rest from a hand list of cities people often live in or move to, countries, and the
time zone names themselves.

    GET /api/timezones/search?q=bangalore → {"results": [{label, zone, offset, now}]}
"""
from __future__ import annotations

import re
import zoneinfo
from datetime import datetime, timezone
from functools import lru_cache
from typing import Dict, List, Tuple

from fastapi import APIRouter, Depends, Query

import places
from deps import get_current_user

router = APIRouter(prefix="/timezones", tags=["timezones"])

INDIA = "Asia/Kolkata"

# City, country → zone. Cities where Indians often live, work or have family, and big cities elsewhere.
CITIES: List[Tuple[str, str, str]] = [
    # Gulf and Middle East
    ("Dubai", "UAE", "Asia/Dubai"), ("Abu Dhabi", "UAE", "Asia/Dubai"), ("Sharjah", "UAE", "Asia/Dubai"),
    ("Doha", "Qatar", "Asia/Qatar"), ("Riyadh", "Saudi Arabia", "Asia/Riyadh"),
    ("Jeddah", "Saudi Arabia", "Asia/Riyadh"), ("Dammam", "Saudi Arabia", "Asia/Riyadh"),
    ("Muscat", "Oman", "Asia/Muscat"), ("Kuwait City", "Kuwait", "Asia/Kuwait"),
    ("Manama", "Bahrain", "Asia/Bahrain"), ("Tel Aviv", "Israel", "Asia/Jerusalem"),
    ("Istanbul", "Turkey", "Europe/Istanbul"), ("Tehran", "Iran", "Asia/Tehran"),
    # South and South-East Asia
    ("Kathmandu", "Nepal", "Asia/Kathmandu"), ("Dhaka", "Bangladesh", "Asia/Dhaka"),
    ("Colombo", "Sri Lanka", "Asia/Colombo"), ("Karachi", "Pakistan", "Asia/Karachi"),
    ("Lahore", "Pakistan", "Asia/Karachi"), ("Thimphu", "Bhutan", "Asia/Thimphu"),
    ("Male", "Maldives", "Indian/Maldives"), ("Singapore", "Singapore", "Asia/Singapore"),
    ("Kuala Lumpur", "Malaysia", "Asia/Kuala_Lumpur"), ("Bangkok", "Thailand", "Asia/Bangkok"),
    ("Jakarta", "Indonesia", "Asia/Jakarta"), ("Bali", "Indonesia", "Asia/Makassar"),
    ("Manila", "Philippines", "Asia/Manila"), ("Ho Chi Minh City", "Vietnam", "Asia/Ho_Chi_Minh"),
    ("Hanoi", "Vietnam", "Asia/Ho_Chi_Minh"), ("Yangon", "Myanmar", "Asia/Yangon"),
    # East Asia and Oceania
    ("Hong Kong", "China", "Asia/Hong_Kong"), ("Shanghai", "China", "Asia/Shanghai"),
    ("Beijing", "China", "Asia/Shanghai"), ("Shenzhen", "China", "Asia/Shanghai"),
    ("Taipei", "Taiwan", "Asia/Taipei"), ("Tokyo", "Japan", "Asia/Tokyo"), ("Osaka", "Japan", "Asia/Tokyo"),
    ("Seoul", "South Korea", "Asia/Seoul"), ("Sydney", "Australia", "Australia/Sydney"),
    ("Melbourne", "Australia", "Australia/Melbourne"), ("Brisbane", "Australia", "Australia/Brisbane"),
    ("Perth", "Australia", "Australia/Perth"), ("Adelaide", "Australia", "Australia/Adelaide"),
    ("Canberra", "Australia", "Australia/Sydney"), ("Auckland", "New Zealand", "Pacific/Auckland"),
    ("Wellington", "New Zealand", "Pacific/Auckland"), ("Suva", "Fiji", "Pacific/Fiji"),
    # Europe
    ("London", "UK", "Europe/London"), ("Manchester", "UK", "Europe/London"),
    ("Birmingham", "UK", "Europe/London"), ("Leicester", "UK", "Europe/London"),
    ("Edinburgh", "UK", "Europe/London"), ("Dublin", "Ireland", "Europe/Dublin"),
    ("Paris", "France", "Europe/Paris"), ("Berlin", "Germany", "Europe/Berlin"),
    ("Munich", "Germany", "Europe/Berlin"), ("Frankfurt", "Germany", "Europe/Berlin"),
    ("Hamburg", "Germany", "Europe/Berlin"), ("Stuttgart", "Germany", "Europe/Berlin"),
    ("Jena", "Germany", "Europe/Berlin"), ("Oberkochen", "Germany", "Europe/Berlin"),
    ("Amsterdam", "Netherlands", "Europe/Amsterdam"), ("Eindhoven", "Netherlands", "Europe/Amsterdam"),
    ("Brussels", "Belgium", "Europe/Brussels"), ("Zurich", "Switzerland", "Europe/Zurich"),
    ("Geneva", "Switzerland", "Europe/Zurich"), ("Vienna", "Austria", "Europe/Vienna"),
    ("Milan", "Italy", "Europe/Rome"), ("Rome", "Italy", "Europe/Rome"), ("Madrid", "Spain", "Europe/Madrid"),
    ("Barcelona", "Spain", "Europe/Madrid"), ("Lisbon", "Portugal", "Europe/Lisbon"),
    ("Stockholm", "Sweden", "Europe/Stockholm"), ("Oslo", "Norway", "Europe/Oslo"),
    ("Copenhagen", "Denmark", "Europe/Copenhagen"), ("Helsinki", "Finland", "Europe/Helsinki"),
    ("Warsaw", "Poland", "Europe/Warsaw"), ("Prague", "Czechia", "Europe/Prague"),
    ("Budapest", "Hungary", "Europe/Budapest"), ("Athens", "Greece", "Europe/Athens"),
    ("Moscow", "Russia", "Europe/Moscow"), ("Kyiv", "Ukraine", "Europe/Kyiv"),
    # Africa
    ("Nairobi", "Kenya", "Africa/Nairobi"), ("Johannesburg", "South Africa", "Africa/Johannesburg"),
    ("Cape Town", "South Africa", "Africa/Johannesburg"), ("Durban", "South Africa", "Africa/Johannesburg"),
    ("Lagos", "Nigeria", "Africa/Lagos"), ("Cairo", "Egypt", "Africa/Cairo"),
    ("Dar es Salaam", "Tanzania", "Africa/Dar_es_Salaam"), ("Kampala", "Uganda", "Africa/Kampala"),
    ("Port Louis", "Mauritius", "Indian/Mauritius"), ("Accra", "Ghana", "Africa/Accra"),
    # Americas
    ("New York", "USA", "America/New_York"), ("New Jersey", "USA", "America/New_York"),
    ("Boston", "USA", "America/New_York"), ("Washington DC", "USA", "America/New_York"),
    ("Atlanta", "USA", "America/New_York"), ("Miami", "USA", "America/New_York"),
    ("Philadelphia", "USA", "America/New_York"), ("Charlotte", "USA", "America/New_York"),
    ("Chicago", "USA", "America/Chicago"), ("Dallas", "USA", "America/Chicago"),
    ("Houston", "USA", "America/Chicago"), ("Austin", "USA", "America/Chicago"),
    ("Minneapolis", "USA", "America/Chicago"), ("Denver", "USA", "America/Denver"),
    ("Phoenix", "USA", "America/Phoenix"), ("Los Angeles", "USA", "America/Los_Angeles"),
    ("San Francisco", "USA", "America/Los_Angeles"), ("San Jose", "USA", "America/Los_Angeles"),
    ("Bay Area", "USA", "America/Los_Angeles"), ("Seattle", "USA", "America/Los_Angeles"),
    ("San Diego", "USA", "America/Los_Angeles"), ("Honolulu", "USA", "Pacific/Honolulu"),
    ("Toronto", "Canada", "America/Toronto"), ("Ottawa", "Canada", "America/Toronto"),
    ("Montreal", "Canada", "America/Toronto"), ("Vancouver", "Canada", "America/Vancouver"),
    ("Calgary", "Canada", "America/Edmonton"), ("Edmonton", "Canada", "America/Edmonton"),
    ("Winnipeg", "Canada", "America/Winnipeg"), ("Mexico City", "Mexico", "America/Mexico_City"),
    ("Sao Paulo", "Brazil", "America/Sao_Paulo"), ("Buenos Aires", "Argentina", "America/Argentina/Buenos_Aires"),
    ("Lima", "Peru", "America/Lima"), ("Bogota", "Colombia", "America/Bogota"),
    ("Port of Spain", "Trinidad and Tobago", "America/Port_of_Spain"),
]

# A country with one time zone (or one most people mean).
COUNTRIES: Dict[str, str] = {
    "India": INDIA, "Bharat": INDIA, "UAE": "Asia/Dubai", "United Arab Emirates": "Asia/Dubai",
    "Qatar": "Asia/Qatar", "Saudi Arabia": "Asia/Riyadh", "Oman": "Asia/Muscat", "Kuwait": "Asia/Kuwait",
    "Bahrain": "Asia/Bahrain", "Nepal": "Asia/Kathmandu", "Bangladesh": "Asia/Dhaka",
    "Sri Lanka": "Asia/Colombo", "Pakistan": "Asia/Karachi", "Singapore": "Asia/Singapore",
    "Malaysia": "Asia/Kuala_Lumpur", "Thailand": "Asia/Bangkok", "Japan": "Asia/Tokyo",
    "South Korea": "Asia/Seoul", "China": "Asia/Shanghai", "UK": "Europe/London",
    "United Kingdom": "Europe/London", "England": "Europe/London", "Ireland": "Europe/Dublin",
    "Germany": "Europe/Berlin", "France": "Europe/Paris", "Netherlands": "Europe/Amsterdam",
    "Switzerland": "Europe/Zurich", "Italy": "Europe/Rome", "Spain": "Europe/Madrid",
    "Kenya": "Africa/Nairobi", "South Africa": "Africa/Johannesburg", "New Zealand": "Pacific/Auckland",
    "Mauritius": "Indian/Mauritius", "Maldives": "Indian/Maldives",
}


# Old spellings kept by the time zone database as links; the new names are listed instead.
OLD_NAMES = {"Asia/Calcutta", "Asia/Katmandu", "Asia/Saigon", "Asia/Rangoon", "Europe/Kiev", "Asia/Thimbu",
             "America/Indianapolis", "America/Fort_Wayne", "America/Knox_IN", "America/Louisville",
             "Asia/Dacca", "Asia/Ujung_Pandang", "Asia/Chongqing", "Asia/Chungking", "Asia/Harbin",
             "Asia/Ulan_Bator", "Atlantic/Faeroe", "Pacific/Truk", "Pacific/Ponape", "Pacific/Enderbury",
             "Africa/Asmera", "Africa/Timbuktu", "America/Buenos_Aires", "America/Godthab", "Asia/Tel_Aviv",
             "Europe/Belfast", "Europe/Nicosia", "Pacific/Johnston", "Pacific/Samoa", "Pacific/Yap",
             "Asia/Macao", "Asia/Ashkhabad", "America/Ensenada", "America/Santa_Isabel", "America/Rosario",
             "America/Catamarca", "America/Cordoba", "America/Jujuy", "America/Mendoza", "Antarctica/South_Pole",
             "Australia/Canberra", "Australia/ACT", "Australia/NSW", "Australia/North", "Australia/Queensland",
             "Australia/South", "Australia/Tasmania", "Australia/Victoria", "Australia/West", "Australia/LHI",
             "Australia/Yancowinna", "Brazil/Acre", "Brazil/DeNoronha", "Brazil/East", "Brazil/West",
             "Canada/Atlantic", "Canada/Central", "Canada/Eastern", "Canada/Mountain", "Canada/Newfoundland",
             "Canada/Pacific", "Canada/Saskatchewan", "Canada/Yukon", "Chile/Continental", "Chile/EasterIsland",
             "Mexico/BajaNorte", "Mexico/BajaSur", "Mexico/General"}

NICKNAMES = {"nyc": "New York", "ny": "New York", "la": "Los Angeles", "sf": "San Francisco", "blr": "Bengaluru",
             "bom": "Mumbai", "del": "Delhi", "ncr": "Delhi", "hyd": "Hyderabad", "uk": "UK", "us": "New York",
             "usa": "New York"}


def _key(s: str) -> str:
    return re.sub(r"[^a-z0-9 ]+", " ", (s or "").lower()).strip()


def describe(zone: str, now: datetime | None = None) -> dict:
    """Offset and local time: {"offset": "UTC+5:30", "now": "14:05"}."""
    local = (now or datetime.now(timezone.utc)).astimezone(zoneinfo.ZoneInfo(zone))
    mins = int(local.utcoffset().total_seconds() // 60)
    sign = "+" if mins >= 0 else "−"
    h, m = divmod(abs(mins), 60)
    return {"offset": f"UTC{sign}{h}" + (f":{m:02d}" if m else ""), "now": local.strftime("%H:%M")}


@lru_cache(maxsize=1)
def _names() -> List[Tuple[str, str, str]]:
    """(search key, label, zone), world list first, then time zone names ("Asia/Kolkata" → "Kolkata")."""
    out = [(_key(c), f"{c}, {country}", z) for c, country, z in CITIES]
    out += [(_key(n), n, z) for n, z in COUNTRIES.items()]
    known = set(zoneinfo.available_timezones())
    for z in sorted(known):
        if "/" in z and not z.startswith(("Etc/", "SystemV/", "US/", "posix/", "right/")):
            city = z.rsplit("/", 1)[1].replace("_", " ")
            if z not in OLD_NAMES:
                out.append((_key(city), f"{city} ({z})", z))
    return [row for row in out if row[2] in known]


def search(q: str, limit: int = 12) -> List[dict]:
    k = _key(q)
    if k in NICKNAMES:
        q = NICKNAMES[k]
        k = _key(q)
    if len(k) < 2:
        return []
    found: List[Tuple[int, str, str]] = []                  # (rank, label, zone)
    # Indian cities and areas: pincode directory (aliases such as Bangalore → Bengaluru).
    city = places.city_name(q)
    if city:
        found.append((0, f"{city}, India", INDIA))
    for p in places.find(q, limit=8):
        area = _key(p["area"])
        if area.startswith(k) and area != _key(p["city"]):  # by its own name, not another post office's
            found.append((1 if area == k else 3, f"{p['area'].title() if p['area'].isupper() else p['area']}, "
                                                 f"{p['city']}, India", INDIA))
    for key, label, zone in _names():
        if key == k:
            found.append((0 if "(" not in label else 1, label, zone))
        elif key.startswith(k):
            found.append((2, label, zone))
        elif len(k) >= 3 and f" {k}" in f" {key}":
            found.append((4, label, zone))
    seen, out = set(), []
    zones_shown = set()
    for rank, label, zone in sorted(found, key=lambda r: (r[0], r[1])):
        if label in seen or ("(" in label and zone in zones_shown):        # "Dubai (Asia/Dubai)" after "Dubai, UAE"
            continue
        seen.add(label)
        zones_shown.add(zone)
        out.append({"label": label, "zone": zone, **describe(zone)})
        if len(out) >= limit:
            break
    return out


@router.get("/search")
async def search_route(q: str = Query(..., min_length=1, max_length=60), _user: dict = Depends(get_current_user)):
    """Cities, areas and countries matching what was typed, each with its time zone."""
    return {"results": search(q)}
