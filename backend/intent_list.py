"""The Hymn ↔ Pamphlet intent list (docs/PAMPHLET_INTENT_LIST.md): fixed codes for what people plan
to buy or do, shared with Pamphlet so sellers and buyers match code to code.

Rules (the list stays clean with no one sorting items by hand):
1. Pick, never create: an intent's code must be on this list; anything else is refused or moved up.
2. Nothing fits → one level up, to the group's ``.other`` (still useful to sellers at group level).
3. The list grows only from numbers: ``.other`` buckets with many people are shown to the owner with
   the words behind them (demand admin), who adds an item in a new ``LIST_VERSION``.
4. Codes are permanent: a retired code points to its successor in ``RETIRED``.
5. Groups in ``NEVER_SHARED`` stay inside Hymn.
"""
from __future__ import annotations

import re
from typing import Dict, List, Optional, Tuple

LIST_VERSION = 2            # 2: everyday items (owner approved, 2 Jan 2027)

# Attribute choices (fixed values only).
ATTRS: Dict[str, List[str]] = {
    "condition": ["new", "used"],
    "home_condition": ["ready", "under_construction", "resale"],
    "fuel": ["petrol", "diesel", "cng", "electric", "hybrid"],
    "bhk": ["1", "2", "3", "4+"],
    "car_body": ["hatchback", "sedan", "suv", "muv"],
    "two_wheeler_body": ["scooter", "motorcycle"],
    "scope": ["domestic", "international"],
    "deal": ["buy", "rent"],
    "level": ["undergraduate", "postgraduate"],
    "guests": ["under_100", "100_300", "300_700", "700+"],
    "moving": ["within_city", "intercity"],
}

# code: (label, verb, attributes). Groups and in-between nodes are valid codes too.
_ITEMS: List[Tuple[str, str, str, List[str]]] = [
    ("home", "a home", "find", []),
    ("home.buy", "a home", "buy", ["bhk", "home_condition"]),
    ("home.buy.apartment", "a flat", "buy", ["bhk", "home_condition"]),
    ("home.buy.house", "an independent house", "buy", ["bhk", "home_condition"]),
    ("home.buy.villa", "a villa", "buy", ["bhk", "home_condition"]),
    ("home.buy.plot", "a plot", "buy", []),
    ("home.rent", "a home to rent", "find", ["bhk"]),
    ("home.rent.apartment", "a flat to rent", "find", ["bhk"]),
    ("home.rent.house", "a house to rent", "find", ["bhk"]),
    ("home.rent.pg", "a PG or hostel", "find", []),
    ("home.commercial", "commercial space", "find", ["deal"]),
    ("home.commercial.office", "office space", "find", ["deal"]),
    ("home.commercial.shop", "a shop space", "find", ["deal"]),
    ("home.other", "something for the home", "find", []),

    ("home_improvement", "home improvement", "do", []),
    ("home_improvement.interiors", "home interiors", "do", ["bhk"]),
    ("home_improvement.kitchen", "a modular kitchen", "get", []),
    ("home_improvement.renovation", "a renovation", "do", []),
    ("home_improvement.painting", "painting", "get", []),
    ("home_improvement.furniture", "furniture", "buy", []),
    ("home_improvement.solar", "solar panels", "install", []),
    ("home_improvement.automation", "home automation or security", "install", []),
    ("home_improvement.other", "something for the home", "do", []),

    ("vehicle", "a vehicle", "buy", ["condition"]),
    ("vehicle.car", "a car", "buy", ["car_body", "fuel", "condition"]),
    ("vehicle.two_wheeler", "a two-wheeler", "buy", ["two_wheeler_body", "fuel", "condition"]),
    ("vehicle.commercial", "a commercial vehicle", "buy", ["condition"]),
    ("vehicle.bicycle", "a bicycle", "buy", []),
    ("vehicle.other", "a vehicle", "buy", ["condition"]),

    ("electronics", "electronics", "buy", []),
    ("electronics.phone", "a phone", "buy", ["condition"]),
    ("electronics.laptop", "a laptop", "buy", ["condition"]),
    ("electronics.tablet", "a tablet", "buy", []),
    ("electronics.tv", "a TV", "buy", []),
    ("electronics.refrigerator", "a refrigerator", "buy", []),
    ("electronics.washing_machine", "a washing machine", "buy", []),
    ("electronics.ac", "an air conditioner", "buy", []),
    ("electronics.kitchen", "kitchen appliances", "buy", []),
    ("electronics.camera", "a camera", "buy", []),
    ("electronics.wearable", "a watch or wearable", "buy", []),
    ("electronics.other", "electronics", "buy", []),

    ("education", "a course", "join", []),
    ("education.school_admission", "a school admission", "get", []),
    ("education.degree", "a degree", "join", ["level"]),
    ("education.mba", "an MBA", "join", []),
    ("education.exam_coaching", "exam coaching", "join", []),
    ("education.study_abroad", "studies abroad", "plan", []),
    ("education.language", "a language course", "join", []),
    ("education.skill_course", "a skill course", "join", []),
    ("education.tuition", "tuition", "find", []),
    ("education.music_arts", "music, dance or art classes", "join", []),
    ("education.driving", "driving lessons", "take", []),
    ("education.other", "a course", "join", []),

    ("events", "an event", "plan", ["guests"]),
    ("events.wedding", "a wedding", "plan", ["guests"]),
    ("events.wedding.venue", "a wedding venue", "book", ["guests"]),
    ("events.wedding.catering", "wedding catering", "book", ["guests"]),
    ("events.wedding.photography", "wedding photography", "book", []),
    ("events.wedding.decor", "wedding decor", "book", []),
    ("events.wedding.planner", "a wedding planner", "hire", []),
    ("events.party", "a party", "plan", ["guests"]),
    ("events.religious", "a religious ceremony", "plan", []),
    ("events.other", "an event", "plan", ["guests"]),

    ("travel", "a trip", "take", ["scope"]),
    ("travel.holiday", "a holiday", "take", ["scope"]),
    ("travel.honeymoon", "a honeymoon", "take", ["scope"]),
    ("travel.pilgrimage", "a pilgrimage", "take", ["scope"]),
    ("travel.visa", "visa help", "get", []),
    ("travel.other", "a trip", "take", ["scope"]),

    ("fashion_jewellery", "jewellery or clothes", "buy", []),
    ("fashion_jewellery.gold", "gold jewellery", "buy", []),
    ("fashion_jewellery.diamond", "diamond jewellery", "buy", []),
    ("fashion_jewellery.occasion_wear", "occasion wear", "buy", []),
    ("fashion_jewellery.other", "jewellery or clothes", "buy", []),

    ("fitness", "fitness", "start", []),
    ("fitness.gym", "a gym membership", "get", []),
    ("fitness.yoga", "yoga classes", "join", []),
    ("fitness.sport_coaching", "sport coaching", "join", []),
    ("fitness.equipment", "fitness equipment", "buy", []),
    ("fitness.other", "fitness", "start", []),

    ("home_services", "help at home", "find", []),
    ("home_services.movers", "packers and movers", "hire", ["moving"]),
    ("home_services.cleaning", "deep cleaning", "book", []),
    ("home_services.pest_control", "pest control", "book", []),
    ("home_services.repairs", "home repairs", "book", []),
    ("home_services.domestic_help", "domestic help", "find", []),
    ("home_services.other", "help at home", "find", []),

    ("family_care", "care for family", "find", []),
    ("family_care.daycare", "a daycare", "find", []),
    ("family_care.elder_care", "elder care", "find", []),
    ("family_care.pet", "something for a pet", "find", []),
    ("family_care.other", "care for family", "find", []),

    ("business", "a business", "start", []),
    ("business.start", "a business", "start", []),
    ("business.start.franchise", "a franchise", "take", []),
    ("business.start.shop", "a shop", "open", []),
    ("business.start.food", "a café or restaurant", "open", []),
    ("business.services", "business services", "find", []),
    ("business.services.accounting", "an accountant", "find", []),
    ("business.services.legal", "a lawyer", "find", []),
    ("business.services.marketing", "marketing help", "find", []),
    ("business.other", "a business", "start", []),

    ("finance", "a loan or insurance", "get", []),
    ("finance.home_loan", "a home loan", "get", []),
    ("finance.vehicle_loan", "a vehicle loan", "get", []),
    ("finance.education_loan", "an education loan", "get", []),
    ("finance.insurance", "insurance", "buy", []),
    ("finance.insurance.life", "life insurance", "buy", []),
    ("finance.insurance.health", "health insurance", "buy", []),
    ("finance.insurance.motor", "motor insurance", "buy", []),
    ("finance.other", "a loan or insurance", "get", []),

    # Everyday local buying (v2): spotted in what people write, booked through Pamphlet with a tap.
    ("personal_care", "personal care", "book", []),
    ("personal_care.salon", "a haircut", "get", []),
    ("personal_care.parlour", "a parlour visit", "book", []),
    ("personal_care.bridal_makeup", "bridal makeup", "book", []),
    ("personal_care.other", "personal care", "book", []),

    ("vehicle_services", "vehicle care", "book", []),
    ("vehicle_services.wash", "a vehicle wash", "get", []),
    ("vehicle_services.repair", "a vehicle service", "get", []),
    ("vehicle_services.other", "vehicle care", "book", []),

    ("food", "food", "order", []),
    ("food.meal_plan", "a meal plan or tiffin", "get", []),
    ("food.catering_small", "catering for a small event", "book", []),
    ("food.other", "food", "order", []),

    ("fashion", "clothing services", "get", []),
    ("fashion.tailoring", "tailoring", "get", []),
    ("fashion.other", "clothing services", "get", []),

    ("daily_needs", "daily needs", "buy", []),
    ("daily_needs.grocery", "groceries", "order", []),
    ("daily_needs.accessories", "phone accessories", "buy", []),
    ("daily_needs.other", "daily needs", "buy", []),

    ("religious", "religious services", "book", []),
    ("religious.pooja", "a pooja or priest", "book", []),
    ("religious.other", "religious services", "book", []),

    ("private", "something personal", "do", []),
    ("private.health", "a health goal", "reach", []),
    ("private.child", "a child", "plan for", []),
    ("private.other", "something else", "do", []),
]

LIST: Dict[str, dict] = {c: {"label": label, "verb": verb, "attrs": attrs} for c, label, verb, attrs in _ITEMS}
GROUPS = [c for c in LIST if "." not in c]
# Never leave Hymn: private by nature; finance until the legal review (SEBI / IRDAI).
NEVER_SHARED = {"private", "finance"}
RETIRED: Dict[str, str] = {}          # old code → its replacement (codes are never reused)

# The 12 keys Hymn used before this list (demand.CATEGORIES) → their code, so old plans keep counting.
FROM_OLD_CATEGORY = {
    "property": "home.buy", "car": "vehicle.car", "two_wheeler": "vehicle.two_wheeler", "wedding": "events.wedding",
    "education": "education", "travel": "travel", "gadget": "electronics", "renovation": "home_improvement",
    "business": "business.start", "health": "private.health", "child": "private.child", "other": "private.other",
}
# And back, for screens that still show the old 12.
OLD_CATEGORY_OF_GROUP = {
    "home": "property", "vehicle": "car", "events": "wedding", "education": "education", "travel": "travel",
    "electronics": "gadget", "home_improvement": "renovation", "business": "business",
}


def group_of(code: str) -> str:
    return code.split(".")[0]


def shareable(code: str) -> bool:
    return group_of(code) not in NEVER_SHARED and code in LIST


def old_category(code: str) -> str:
    if code == "vehicle.two_wheeler" or code.startswith("vehicle.two_wheeler."):
        return "two_wheeler"
    if code == "private.health":
        return "health"
    if code == "private.child":
        return "child"
    return OLD_CATEGORY_OF_GROUP.get(group_of(code), "other")


def valid(code: Optional[str]) -> Optional[str]:
    """The code to store for what was given: itself if on the list (or its replacement if retired),
    else its nearest parent on the list, else the group's .other, else None."""
    c = (code or "").strip().lower()
    c = RETIRED.get(c, c)
    if c in LIST:
        return c
    parts = c.split(".")
    for n in range(len(parts) - 1, 0, -1):
        if ".".join(parts[:n]) in LIST:
            return ".".join(parts[:n])
    return None


def within(code: str, prefix: str) -> bool:
    """Is ``code`` the same as or under ``prefix`` ("vehicle.car" is within "vehicle")?"""
    return code == prefix or code.startswith(prefix + ".")


def clean_attrs(code: str, given: Optional[dict]) -> dict:
    """Only the attributes this item takes, and only allowed values ("3 BHK" → bhk "3")."""
    out = {}
    for name in LIST.get(code, {}).get("attrs", []):
        raw = str((given or {}).get(name) or "").strip().lower().replace(" ", "_")
        if name == "bhk":
            m = re.match(r"(\d)", raw)
            raw = ("4+" if int(m.group(1)) >= 4 else m.group(1)) if m else ""
        if raw in ATTRS[name]:
            out[name] = raw
    return out


# ---------------------------------------------------------------------------
# Guessing from words (when the planner or the person gave no code)
# ---------------------------------------------------------------------------

_RULES: List[Tuple[str, str]] = [
    ("personal_care.bridal_makeup", r"\bbridal (make ?up|makeup)\b|\bmake ?up artist\b"),
    ("personal_care.salon", r"\b(hair ?cut|haircut|salon|barber|shave|trim my (hair|beard)|hair ?colou?r)\b"),
    ("personal_care.parlour", r"\b(parlou?r|facial|waxing|threading|manicure|pedicure|spa)\b"),
    ("vehicle_services.wash", r"\b(car|bike|scooter) (wash\w*|clean\w*)\b|\bwash (the|my) (car|bike)\b"),
    ("vehicle_services.repair", r"\b(car|bike|scooter|vehicle) (service|servicing|repair)\b|\bpuncture\b"),
    ("food.meal_plan", r"\b(tiffin|meal (card|plan)|dabba)\b"),
    ("fashion.tailoring", r"\b(tailor|stitch\w*|alteration\w*|blouse)\b"),
    ("daily_needs.grocery", r"\b(kirana|grocer\w*|vegetables|provisions)\b"),
    ("daily_needs.accessories", r"\b(screen ?guard|phone (cover|case)|charger|tempered glass)\b"),
    ("religious.pooja", r"\b(archak|purohit|priest|pandit ?ji|homa|havan)\b"),
    ("home_services.movers", r"\b(packers|movers|shifting house|relocat\w*)\b"),
    ("home_services.pest_control", r"\bpest control\b"),
    ("home_services.cleaning", r"\bdeep clean\w*\b"),
    ("home_services.domestic_help", r"\b(maid|cook|domestic help|house help)\b"),
    ("family_care.daycare", r"\b(daycare|day care|creche|crèche)\b"),
    ("family_care.elder_care", r"\b(elder care|caretaker|old age home)\b"),
    ("business.start.franchise", r"\bfranchise\b"),
    ("finance.home_loan", r"\bhome loan\b"),
    ("finance.vehicle_loan", r"\b(car|vehicle|bike) loan\b"),
    ("finance.education_loan", r"\beducation loan\b"),
    ("finance.insurance.health", r"\bhealth insurance\b|\bmediclaim\b"),
    ("finance.insurance.life", r"\b(life insurance|term plan|term insurance)\b"),
    ("home.rent.pg", r"\b(pg|paying guest|hostel|co-?living)\b"),
    ("home.rent", r"\b(rent|rental|lease)\b.*\b(flat|house|home|apartment|bhk)\b|\b(flat|house|home|apartment|bhk)\b.*\b(on rent|for rent|to rent)\b"),
    ("home.commercial.office", r"\boffice (space|premises)\b|\bco-?working\b"),
    ("home.buy.plot", r"\b(plot|land|site)\b"),
    ("home.buy.villa", r"\bvilla\b"),
    ("home.buy.house", r"\bindependent house\b|\brow house\b"),
    ("home.buy.apartment", r"\b(flat|apartment|\d\s?bhk)\b"),
    ("home.buy", r"\b(house|home|property)\b"),
    ("home_improvement.kitchen", r"\bmodular kitchen\b|\bkitchen (renovation|makeover)\b"),
    ("home_improvement.interiors", r"\binterior\w*\b"),
    ("home_improvement.solar", r"\bsolar\b"),
    ("home_improvement.painting", r"\b(repaint|painting)\b"),
    ("home_improvement.furniture", r"\b(furniture|sofa|bed|wardrobe|dining table)\b"),
    ("home_improvement.renovation", r"\brenovat\w*\b"),
    ("vehicle.two_wheeler", r"\b(bike|scooter|scooty|motorcycle|two.?wheeler|activa|bullet)\b"),
    ("vehicle.bicycle", r"\b(bicycle|cycle|e-?bike)\b"),
    ("vehicle.car", r"\b(car|suv|sedan|hatchback|muv)\b"),
    ("electronics.phone", r"\b(iphone|phone|smartphone|mobile)\b"),
    ("electronics.laptop", r"\b(laptop|macbook|computer|pc)\b"),
    ("electronics.tablet", r"\b(ipad|tablet)\b"),
    ("electronics.tv", r"\b(tv|television)\b"),
    ("electronics.refrigerator", r"\b(fridge|refrigerator)\b"),
    ("electronics.washing_machine", r"\bwashing machine\b"),
    ("electronics.ac", r"\b(ac|air ?conditioner)\b"),
    ("electronics.camera", r"\bcamera\b"),
    ("electronics.wearable", r"\b(smart ?watch|apple watch|fitness band)\b"),
    ("education.mba", r"\bmba\b"),
    ("education.study_abroad", r"\bstud(y|ies) abroad\b|\bms in\b"),
    ("education.exam_coaching", r"\b(coaching|ca final|ca inter|cfa|upsc|neet|jee|gate|cat exam)\b"),
    ("education.school_admission", r"\bschool admission\b|\badmission\b.*\bschool\b"),
    ("education.degree", r"\b(degree|masters|bachelor|college|admission)\b"),
    ("education.driving", r"\bdriving (lessons|school|class)\b|\blearn(ing)? to drive\b"),
    ("education.language", r"\b(learn|course)\b.*\b(french|german|spanish|japanese|english|hindi|kannada)\b"),
    ("education.music_arts", r"\b(guitar|piano|music|dance|singing|painting class|art class)\b"),
    ("education.tuition", r"\btuition\b"),
    ("education.skill_course", r"\b(course|certification|bootcamp)\b"),
    ("events.wedding", r"\b(wedding|marriage|shaadi)\b"),
    ("events.religious", r"\b(pooja|puja|griha pravesh|housewarming|naming ceremony)\b"),
    ("events.party", r"\b(party|birthday)\b"),
    ("travel.honeymoon", r"\bhoneymoon\b"),
    ("travel.pilgrimage", r"\b(pilgrimage|yatra|tirupati|char dham|kashi)\b"),
    ("travel.visa", r"\bvisa\b"),
    ("travel.holiday", r"\b(trip|travel|vacation|holiday|tour)\b"),
    ("fashion_jewellery.gold", r"\bgold\b"),
    ("fashion_jewellery.diamond", r"\bdiamond\b"),
    ("fashion_jewellery.occasion_wear", r"\b(lehenga|saree|sherwani|suit for)\b"),
    ("fitness.gym", r"\bgym\b"),
    ("fitness.yoga", r"\byoga\b"),
    ("family_care.pet", r"\b(pet|puppy|dog|cat)\b"),
    ("business.start.food", r"\b(cafe|café|restaurant|cloud kitchen)\b"),
    ("business.start.shop", r"\b(open|start) a (shop|store)\b"),
    ("business.start", r"\b(business|startup)\b"),
    ("private.child", r"\b(baby|pregnan\w*|conceive)\b"),
    ("private.health", r"\b(weight|fitness goal|marathon|steps|sleep|diabetes|bp)\b"),
]
_ATTR_RULES: Dict[str, List[Tuple[str, str]]] = {
    "bhk": [("1", r"\b1\s?bhk\b"), ("2", r"\b2\s?bhk\b"), ("3", r"\b3\s?bhk\b"), ("4+", r"\b[4-9]\s?bhk\b")],
    "car_body": [("suv", r"\bsuv\b"), ("sedan", r"\bsedan\b"), ("hatchback", r"\bhatchback\b"), ("muv", r"\bmuv\b")],
    "two_wheeler_body": [("scooter", r"\b(scooter|scooty|activa)\b"), ("motorcycle", r"\b(motorcycle|bike|bullet)\b")],
    "fuel": [("electric", r"\b(ev|electric)\b"), ("cng", r"\bcng\b"), ("diesel", r"\bdiesel\b"),
             ("hybrid", r"\bhybrid\b"), ("petrol", r"\bpetrol\b")],
    "condition": [("used", r"\b(used|second.?hand|pre.?owned)\b"), ("new", r"\bnew\b")],
    "home_condition": [("under_construction", r"\bunder construction\b"), ("resale", r"\bresale\b"),
                       ("ready", r"\bready to move\b")],
    "scope": [("international", r"\b(international|abroad|europe|dubai|singapore|thailand|bali|usa|uk)\b"),
              ("domestic", r"\b(goa|kerala|himachal|kashmir|rajasthan|domestic|within india)\b")],
}


def guess(text: str) -> Tuple[str, dict]:
    """(code, attributes) from words; "private.other" when nothing matches."""
    t = (text or "").lower()
    code = next((c for c, rx in _RULES if re.search(rx, t)), "private.other")
    attrs = {}
    for name in LIST[code]["attrs"]:
        hit = next((v for v, rx in _ATTR_RULES.get(name, []) if re.search(rx, t)), None)
        if hit:
            attrs[name] = hit
    return code, attrs


def from_old(category: Optional[str], form: Optional[str]) -> Tuple[Optional[str], dict]:
    """An intent in the old shape (category + form, e.g. property / "3 BHK") → (code, attributes)."""
    code = FROM_OLD_CATEGORY.get((category or "").strip().lower())
    if not code:
        return None, {}
    f = (form or "").lower()
    if code == "home.buy":
        code = {"villa": "home.buy.villa", "plot": "home.buy.plot", "commercial": "home.commercial"}.get(
            f.strip(), "home.buy.apartment" if "bhk" in f else "home.buy")
    elif code == "electronics":
        code = {"phone": "electronics.phone", "laptop": "electronics.laptop", "tv": "electronics.tv"}.get(
            f.strip(), "electronics")
    _, attrs = guess(f"{f} {category}") if f else ("", {})
    attrs = {k: v for k, v in attrs.items() if k in LIST[code]["attrs"]}
    if code == "vehicle.car" and f.strip() == "used":
        attrs["condition"] = "used"
    if code.startswith("vehicle.") and f.strip() == "electric":
        attrs["fuel"] = "electric"
    if code == "vehicle.two_wheeler" and f.strip() in ATTRS["two_wheeler_body"]:
        attrs["two_wheeler_body"] = f.strip()
    if code == "vehicle.car" and f.strip() in ATTRS["car_body"]:
        attrs["car_body"] = f.strip()
    if code == "travel" and f.strip() in ATTRS["scope"]:
        attrs["scope"] = f.strip()
    return code, clean_attrs(code, attrs)


def describe(code: str, attrs: Optional[dict] = None) -> str:
    """Plain words for sellers and screens: "a 3 BHK flat", "an electric SUV"."""
    item = LIST.get(code) or LIST["private.other"]
    a = attrs or {}
    words = item["label"]
    art = ""
    if words[:2] in ("a ", "an"):
        art, words = words.split(" ", 1)
    bits = []
    if a.get("condition") == "used":
        bits.append("used")
    if a.get("fuel") == "electric":
        bits.append("electric")
    if a.get("bhk"):
        bits.append(f"{a['bhk']} BHK")
    body = a.get("car_body") or a.get("two_wheeler_body")
    if body:
        words = body.upper() if body in ("suv", "muv") else body
    if not bits and not body:
        return item["label"]
    text = " ".join(bits + [words])
    if art:
        art = "an" if text[:1].lower() in "aeiou" and not text.startswith("used") else "a"
        if text.startswith(("SUV", "MUV")):
            art = "an"
        return f"{art} {text}"
    return text


def options() -> List[dict]:
    """The whole list for screens and for Pamphlet: code, label, verb, attributes, shared or not."""
    return [{"code": c, "label": v["label"], "verb": v["verb"], "shared": shareable(c),
             "attrs": {a: ATTRS[a] for a in v["attrs"]}} for c, v in LIST.items()]
