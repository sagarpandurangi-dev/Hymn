"""The Hymn ↔ Pamphlet intent list and the pincode library.

Rules that matter: only codes on the list are stored (unknown → nearest parent / .other); attributes
take fixed values only; places come from India Post's directory (never stored as typed); private and
finance groups are never shared; sellers get rounded counts; the list grows only from numbers."""
from __future__ import annotations

import demand
import intent_list as L
import places


def test_every_code_has_a_parent_and_a_group_other():
    for code in L.LIST:
        parts = code.split(".")
        assert all(".".join(parts[:n]) in L.LIST for n in range(1, len(parts))), code
    for g in L.GROUPS:
        assert f"{g}.other" in L.LIST, g
    for item in L.LIST.values():
        assert set(item["attrs"]) <= set(L.ATTRS)
    assert all(code in L.LIST for code in L.FROM_OLD_CATEGORY.values())


def test_only_codes_on_the_list_are_kept():
    assert L.valid("vehicle.car") == "vehicle.car"
    assert L.valid(" Vehicle.Car ") == "vehicle.car"
    assert L.valid("vehicle.car.tesla_model_y") == "vehicle.car"           # rolls up, never grows
    assert L.valid("spaceship") is None and L.valid("") is None
    assert L.clean_attrs("home.buy.apartment", {"bhk": "3 BHK", "fuel": "petrol"}) == {"bhk": "3"}
    assert L.clean_attrs("home.buy.apartment", {"bhk": "7"}) == {"bhk": "4+"}
    assert L.clean_attrs("vehicle.car", {"fuel": "rocket", "car_body": "SUV"}) == {"car_body": "suv"}


def test_words_become_codes():
    cases = {
        "Buy a 3 BHK flat": ("home.buy.apartment", {"bhk": "3"}),
        "Rent a 2bhk flat": ("home.rent", {"bhk": "2"}),
        "Electric SUV": ("vehicle.car", {"car_body": "suv", "fuel": "electric"}),
        "Home loan": ("finance.home_loan", {}),
        "Packers and movers": ("home_services.movers", {}),
        "Europe holiday": ("travel.holiday", {"scope": "international"}),
        "Something nice": ("private.other", {}),
    }
    for words, want in cases.items():
        assert L.guess(words) == want, words
    assert L.describe("vehicle.car", {"car_body": "suv", "fuel": "electric"}) == "an electric SUV"
    assert L.describe("home.buy.apartment", {"bhk": "3"}) == "a 3 BHK flat"
    assert L.describe("education.mba") == "an MBA"


def test_sensitive_groups_never_shared():
    assert not L.shareable("private.health") and not L.shareable("finance.home_loan")
    assert L.shareable("home.buy.apartment") and not L.shareable("nonsense")
    shared = {o["code"] for o in L.options() if o["shared"]}
    assert not any(c.startswith(("private", "finance")) for c in shared)


def test_old_categories_map_onto_the_list():
    assert L.from_old("property", "3 BHK") == ("home.buy.apartment", {"bhk": "3"})
    assert L.from_old("car", "SUV") == ("vehicle.car", {"car_body": "suv"})
    assert L.from_old("health", "") == ("private.health", {})
    assert L.from_old("spaceship", "x") == (None, {})
    it = demand.intent_of({"title": "Our home", "intent": {"category": "property", "form": "2 BHK",
                                                           "city": "Bangalore", "area": "Whitefield"}})
    assert (it["code"], it["attrs"], it["city"], it["pincode"]) == ("home.buy.apartment", {"bhk": "2"},
                                                                    "Bengaluru", "560066")


def test_pincode_library():
    wf = places.lookup("560 066")
    assert wf == {"pincode": "560066", "area": "Whitefield", "city": "Bengaluru", "district": "Bengaluru Urban",
                  "state": "Karnataka", "lat": wf["lat"], "lng": wf["lng"], "zone": "blr-08",
                  "zone_name": "Indiranagar, KR Puram & Whitefield"} and wf["lat"]
    assert places.lookup("000000") is None and places.lookup("12") is None
    for typed, city in {"Bangalore": "Bengaluru", "bombay": "Mumbai", "Gurgaon": "Gurugram", "madras": "Chennai",
                        "Pune": "Pune"}.items():
        assert places.city_name(typed) == city, typed
    assert places.city_name("Atlantis") is None
    assert places.resolve(area="white field", city="bangalore")["pincode"] == "560066"
    assert places.resolve(area="Koramangala", city="Bengaluru")["pincode"] == "560034"
    assert places.resolve(city="Bombay") == {"pincode": "", "area": "", "city": "Mumbai", "district": "",
                                             "state": "", "lat": None, "lng": None, "zone": "", "zone_name": "",
                                             "known": True}
    assert places.resolve(city="Atlantis", area="Nowhere")["known"] is False
    assert "India Post" in places.ATTRIBUTION and "Open Data License" in places.ATTRIBUTION


def test_places_route(client):
    b = client.post("/api/auth/signup", json={"name": "Asha", "email": "asha.places@example.com",
                                               "password": "correct-horse-battery", "security_question": "Q?",
                                               "security_answer": "A"}).json()
    h = {"Authorization": f"Bearer {b['access_token']}"}
    assert client.get("/api/demand/places", params={"q": "560066"}, headers=h).json()["places"][0]["area"] == \
        "Whitefield"
    found = client.get("/api/demand/places", params={"q": "Marathahalli", "city": "Bangalore"}, headers=h).json()
    assert found["places"] and all(p["city"] == "Bengaluru" for p in found["places"])
    opts = client.get("/api/demand/options", headers=h).json()
    assert opts["list_version"] == L.LIST_VERSION and len(opts["list"]) == len(L.LIST)


def test_sellers_get_rounded_counts():
    assert [demand._seller_count(n) for n in (20, 22, 24, 25, 39)] == [20, 20, 20, 25, 35]
    s = demand._for_seller({"people": 23, "hidden": False, "areas": [{"area": "X", "people": 21}],
                            "when": {"within_90_days": 23}}, 20)
    assert s["people"] == 20 and s["areas"][0]["people"] == 20 and s["when"]["within_90_days"] == 20


def test_list_grows_only_from_numbers():
    rows = [{"code": "vehicle.other", "user_id": f"u{i}", "_title": "Buy a tractor" if i < 30 else "Something"}
            for i in range(60)]
    rows += [{"code": "travel.other", "user_id": f"t{i}", "_title": "cruise"} for i in range(49)]
    out = demand.grow_buckets(rows)
    assert [b["code"] for b in out] == ["vehicle.other"] and out[0]["people"] == 60
    assert out[0]["common_words"][0] == {"word": "tractor", "people": 30}
    assert "something" in [w["word"] for w in out[0]["common_words"]]
    one = rows[:50] + [{"code": "vehicle.other", "user_id": "solo", "_title": "my secret thing"}]
    words = [w["word"] for w in demand.grow_buckets(one)[0]["common_words"]]
    assert "secret" not in words                                              # one person's words never shown


def test_locations_fixed_where_the_source_is_wrong():
    gpo = places.lookup("560001")                          # the source's mean put it south of Bannerghatta Road
    assert abs(gpo["lat"] - 12.98) < 0.02 and abs(gpo["lng"] - 77.595) < 0.02
    assert abs(places.lookup("560071")["lat"] - 12.961) < 0.01   # Domlur: 100 km off in the source


def test_zones_cover_bengaluru_once_each():
    import gzip
    import json
    from pathlib import Path
    data = json.load(gzip.open(Path(places.__file__).parent / "data" / "pincodes.json.gz", "rt"))
    blr = {p for p, r in data.items() if r[1] == "BENGALURU URBAN"}
    zones = places.zones("Bengaluru")
    seen = [p for z in zones for p in z["pincodes"]]
    assert sorted(seen) == sorted(blr) and len(seen) == len(set(seen))        # every pincode, exactly once
    assert all(3 <= len(z["pincodes"]) <= 8 for z in zones)
    assert places.zone_of("560078")["name"] == "JP Nagar, RR Nagar & Kengeri"
    assert places.zone_of("400001") is None                                      # Mumbai: no zones yet


def test_everyday_items_v2():
    assert L.LIST_VERSION == 2
    for words, code in {"haircut this weekend": "personal_care.salon", "get my car washed": "vehicle_services.wash",
                        "bike service due": "vehicle_services.repair", "tiffin from monday": "food.meal_plan",
                        "need a tailor for my blouse": "fashion.tailoring", "order from kirana": "daily_needs.grocery",
                        "buy a screen guard": "daily_needs.accessories", "call the purohit": "religious.pooja",
                        "buy a new car": "vehicle.car", "new iphone": "electronics.phone"}.items():
        assert L.guess(words)[0] == code, words
    assert L.shareable("personal_care.salon") and L.describe("personal_care.salon") == "a haircut"
