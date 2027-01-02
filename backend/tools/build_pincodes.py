"""Build backend/data/pincodes.json.gz from the All India Pincode Directory.

Source: India Post, "All India Pincode Directory" (data.gov.in), Government Open Data License – India.
We take it from the copy bundled in the npm package `india-pincode` (MIT), file data/pincodes.json.gz
(fields: o office, p pincode, t type, d delivery, i district, s state, a lat, n lng).

    python -I tools/build_pincodes.py <path to india-pincode's data/pincodes.json.gz>

Output, one row per pincode: {"560066": [area, district, state, lat, lng, [other office names]]}
"""
import collections
import gzip
import json
import re
import sys
from pathlib import Path

_SUFFIX = re.compile(r"\s*\b(B\.?\s?O|S\.?\s?O|H\.?\s?O|GPO|MDG|EXTENSION COUNTER|N\.?D\.?T?S\.?O|"
                     r"N\.?D\.?[BH]\.?O|D\.?S\.?O|D\.?B\.?O|T\.?S\.?O|GDSBO|HPO)\b\.?\s*", re.I)
_BRACKETS = re.compile(r"\s*\([^)]*\)")


def clean(office: str) -> str:
    name = _SUFFIX.sub(" ", _BRACKETS.sub(" ", office or "")).strip(" .,-")
    return re.sub(r"\s+", " ", name)


def build(src: str) -> dict:
    rows = json.load(gzip.open(src))
    by_pin = collections.defaultdict(list)
    for r in rows:
        if re.fullmatch(r"[1-9]\d{5}", str(r.get("p", ""))):
            by_pin[r["p"]].append(r)
    out = {}
    for pin, rs in sorted(by_pin.items()):
        district = collections.Counter(r["i"] for r in rs).most_common(1)[0][0]
        state = collections.Counter(r["s"] for r in rs if r["s"] != "NA").most_common(1)
        state = state[0][0] if state else ""
        # The area a pincode is known by: its delivery office (else the head/sub office, else the first).
        main = sorted(rs, key=lambda r: (-int(r.get("d") or 0), {"HO": 0, "PO": 1, "BO": 2}.get(r.get("t"), 3)))[0]
        area = clean(main["o"])
        others = sorted({clean(r["o"]) for r in rs} - {area, ""})
        pts = [(r["a"], r["n"]) for r in rs if r.get("a") and r.get("n")]
        lat = round(sum(p[0] for p in pts) / len(pts), 4) if pts else None
        lng = round(sum(p[1] for p in pts) / len(pts), 4) if pts else None
        out[pin] = [area, district, state, lat, lng, others]
    return out


if __name__ == "__main__":
    data = build(sys.argv[1])
    dest = Path(__file__).resolve().parent.parent / "data" / "pincodes.json.gz"
    with gzip.open(dest, "wt", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"), ensure_ascii=False)
    print(len(data), "pincodes →", dest, dest.stat().st_size, "bytes")
