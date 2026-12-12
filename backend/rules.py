"""Pure business rules shared by the API (main.py) and the seeder (seed.py).

public/app.js mirrors every function here for Online Static Demo Mode, using the same
integer arithmetic, so both modes produce identical prices, dates and loyalty tiers.
Keep the two in step when changing any rule.
"""
from __future__ import annotations

import calendar
import math
import re
from datetime import date

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def round1(x: float) -> float:
    """Half-up rounding to 0.1, matching JavaScript's Math.round(x * 10) / 10 for positive x."""
    return math.floor(x * 10 + 0.5) / 10


# ------------------------------------------------------------------ pricing

def volume_pct(meta: dict, units: int) -> int:
    """'Buy more, save more': 1–4 base, 5–9 5% off, 10–49 12% off, 50+ 20% off (meta.volume_tiers)."""
    pct = 0
    for tier in sorted(meta.get("volume_tiers", []), key=lambda t: t["min_units"]):
        if units >= tier["min_units"]:
            pct = tier["pct"]
    return pct


def volume_price(price_ngn: int, pct: int) -> int:
    """Discounted unit price, rounded half-up to the naira."""
    return (price_ngn * (100 - pct) + 50) // 100


def deposit_for(meta: dict, total_ngn: int) -> int:
    """Reserve & Hold lock: deposit_pct of the order total, rounded up to the next ₦1,000."""
    pct = meta.get("reserve_hold", {}).get("deposit_pct", 20)
    return -(-(total_ngn * pct) // 100000) * 1000


# -------------------------------------------------------------------- dates

def add_months(d: date, months: int) -> date:
    m0 = d.month - 1 + months
    year, month = d.year + m0 // 12, m0 % 12 + 1
    return date(year, month, min(d.day, calendar.monthrange(year, month)[1]))


# ------------------------------------------------------------- buy & raise

def raise_quote(meta: dict, starter_id: str, plan_id: str, months: int) -> dict | None:
    program = meta.get("raise_program", {})
    starter = next((s for s in program.get("starters", []) if s["id"] == starter_id), None)
    plan = next((p for p in program.get("plans", []) if p["id"] == plan_id), None)
    if not starter or not plan or months not in program.get("timelines", []):
        return None
    grown = starter["weight_kg"] + starter["gain_kg_month"] * plan["gain_boost"] * months
    return {
        "starter": starter, "plan": plan,
        "monthly_fee_ngn": plan["monthly_ngn"],
        "starter_price_ngn": starter["price_ngn"],
        "paid_today_ngn": starter["price_ngn"] + plan["monthly_ngn"],
        "total_ngn": starter["price_ngn"] + plan["monthly_ngn"] * months,
        "start_weight_kg": starter["weight_kg"],
        "projected_weight_kg": round1(min(starter["mature_kg"], grown)),
    }


def split_shares(total_ngn: int, shares: int) -> tuple[int, int]:
    """Share-a-Ram: everyone pays the price rounded down to the naira; the organiser's share
    absorbs the remainder, so the group never pays more than the animal costs."""
    per_person = total_ngn // shares
    return per_person, total_ngn - per_person * (shares - 1)


def min_share_ngn(total_ngn: int, min_pct: int) -> int:
    """Custom Share-a-Ram: the smallest share, `min_pct` percent of the price rounded up to the naira."""
    return -(-total_ngn * min_pct // 100)


def share_meat_kg(meat_total_kg: float, amount_ngn: int, total_ngn: int) -> float:
    """Meat follows money: a share gets the same fraction of the dressed weight as of the price."""
    return round1(meat_total_kg * amount_ngn / total_ngn)


def custom_split_problem(total_ngn: int, amounts: list[int], open_ngn: int, min_pct: int, max_people: int) -> str | None:
    """Why a custom split cannot be created, or None. Shares are whole naira: the named people's
    amounts plus the part left open for others to join must add up to the price exactly, and every
    share, like whatever is left open, is at least the minimum."""
    floor = min_share_ngn(total_ngn, min_pct)
    for i, amount in enumerate(amounts):
        if amount < floor:
            return f"Person {i + 1}: each share must be at least {min_pct}% of the price."
    if open_ngn and open_ngn < floor:
        return f"The part left open must be at least {min_pct}% of the price, or nothing."
    if sum(amounts) + open_ngn != total_ngn:
        return "The shares must add up to 100% of the price."
    if not open_ngn and len(amounts) < 2:
        return "A split needs at least 2 people, or leave part of it open for others to join."
    if len(amounts) + (1 if open_ngn else 0) > max_people:
        return f"A split has at most {max_people} people."
    return None


def open_left_ngn(gb: dict) -> int:
    """Naira of a split's open part that nobody has taken yet."""
    return gb.get("open_ngn", 0) - sum(p.get("amount_ngn", 0) for p in gb.get("participants", []) if p.get("joined"))


def share_amount_ngn(gb: dict, share: int) -> int:
    """What person `share` (1-based) pays. Older equal splits stored no amount on the person."""
    person = gb["participants"][share - 1]
    if person.get("amount_ngn"):
        return person["amount_ngn"]
    return gb["organiser_share_ngn"] if share == 1 and gb.get("organiser_share_ngn") else gb["per_person_ngn"]


def join_problem(open_left_ngn: int, amount: int, min_ngn: int, people: int, max_people: int) -> str | None:
    """Why someone cannot take `amount` of a split's open part, or None. Whatever stays open must be
    nothing or at least the minimum, and the last free place must take everything left."""
    if open_left_ngn <= 0:
        return "This split is already full."
    if people >= max_people:
        return f"This split already has {max_people} people."
    if amount > open_left_ngn:
        return "That is more than is still open."
    if amount < min(min_ngn, open_left_ngn):
        return "That share is below the minimum."
    rest = open_left_ngn - amount
    if 0 < rest < min_ngn:
        return "Take all that is left, or leave at least the minimum for someone else."
    if rest and people + 1 >= max_people:
        return "You are the last place in this split, so take all that is left."
    return None


def lga_zone(meta: dict, lga: str) -> dict | None:
    return next((z for z in meta.get("delivery_zones", []) if z.get("lga") == lga), None)


# -------------------------------------------------------------------- sports

def weight_class_for(meta: dict, kg: float) -> dict | None:
    """The heaviest class whose minimum the ram meets (45–55, 56–68, 69+). Classes are contiguous,
    so 55.5kg is still Lightweight; only the top class has a ceiling."""
    classes = sorted(meta.get("sports", {}).get("weight_classes", []), key=lambda c: c["min_kg"])
    found = None
    for cls in classes:
        if kg >= cls["min_kg"]:
            found = cls
    if found is not None and found is classes[-1] and kg > found["max_kg"]:
        return None
    return found


def hospitality_quote(meta: dict, rams: int, handlers: int, nights: int, services: list[str]) -> dict:
    lines = []
    for svc in meta.get("sports", {}).get("hospitality_services", []):
        if svc["id"] not in services:
            continue
        qty = handlers if svc["unit"] == "handler" else rams
        if qty <= 0:
            continue
        lines.append({"service": svc["id"], "label": svc["label"], "unit": svc["unit"], "qty": qty, "nights": nights,
                      "unit_price_ngn": svc["price_ngn"], "line_total_ngn": svc["price_ngn"] * qty * nights})
    return {"lines": lines, "est_total_ngn": sum(line["line_total_ngn"] for line in lines)}


# ----------------------------------------------------------------------- CRM

def phone_key(phone: str) -> str:
    """Last 10 digits, so 0803 555 0142 and +234 803 555 0142 are the same customer."""
    digits = re.sub(r"\D", "", phone or "")
    return digits[-10:] if len(digits) >= 7 else ""


def customer_key(name: str, phone: str, email: str) -> str:
    key = phone_key(phone)
    if key:
        return "p:" + key
    if (email or "").strip():
        return "e:" + email.strip().lower()
    return "n:" + " ".join((name or "").lower().split())


def loyalty_tier(meta: dict, spend_ngn: int) -> dict:
    tiers = sorted(meta.get("loyalty_tiers", []), key=lambda t: -t["min_ngn"])
    for tier in tiers:
        if spend_ngn >= tier["min_ngn"]:
            return tier
    return {"id": "new", "label": "New", "min_ngn": 0}


def aggregate_crm(meta: dict, d: dict) -> list[dict]:
    """One row per customer, merged by phone (then email, then name) across every touchpoint.

    `d` holds the collections, each in ascending id order: crm_customers, orders, group_buys,
    raise_plans, sport_bookings, hospitality, ai_bookings, challenges. Processing order decides
    which name and email win, so both engines must walk the lists in exactly this order.
    """
    people: dict[str, dict] = {}

    def touch(name, phone, email, amount, when, source, counted=True, account=False, raise_sub=False):
        key = customer_key(name, phone, email)
        c = people.get(key)
        if c is None:
            c = people[key] = {"key": key, "name": (name or "").strip(), "phone": (phone or "").strip(),
                               "email": (email or "").strip(), "total_spend_ngn": 0, "orders_count": 0,
                               "last_activity": when, "has_account": False, "raise_subscriber": False, "sources": []}
        if not c["email"] and (email or "").strip():
            c["email"] = email.strip()
        if not c["phone"] and (phone or "").strip():
            c["phone"] = phone.strip()
        c["total_spend_ngn"] += int(amount or 0)
        if counted:
            c["orders_count"] += 1
        if when and when > c["last_activity"]:
            c["last_activity"] = when
        c["has_account"] = c["has_account"] or bool(account)
        c["raise_subscriber"] = c["raise_subscriber"] or bool(raise_sub)
        if source and source not in c["sources"]:
            c["sources"].append(source)
        return c

    for r in d.get("crm_customers", []):
        c = touch(r["name"], r["phone"], r["email"], r["lifetime_spend_ngn"], r["last_activity"], "Customer file",
                  counted=False, account=r["has_account"])
        c["orders_count"] += r["orders_hist"]
    for o in d.get("orders", []):
        if o["status"] != "Cancelled":
            touch(o["customer_name"], o["customer_phone"], "", o["total_ngn"], o["created_at"],
                  "Reserve & Hold" if o.get("order_type") == "hold" else ("Agro-Store" if o["item_type"] == "agro" else "Livestock order"))
    for g in d.get("group_buys", []):
        if g.get("organiser_name"):
            touch(g["organiser_name"], g.get("organiser_phone", ""), g.get("organiser_email", ""),
                  g.get("organiser_share_ngn") or g["per_person_ngn"], g["created_at"], "Share-a-Ram")
        # People who joined an open split from a shared link are customers too.
        for p in g.get("participants") or []:
            if p.get("joined") and p.get("phone"):
                touch(p["name"], p["phone"], "", p.get("amount_ngn", 0), p.get("joined_at") or g["created_at"], "Share-a-Ram")
    for p in d.get("raise_plans", []):
        touch(p["customer_name"], p["phone"], p["email"], p["paid_today_ngn"], p["created_at"], "Buy & Raise",
              raise_sub=p["status"] != "Completed")
    for b in d.get("sport_bookings", []):
        touch(b["name"], b["phone"], "", b["amount_ngn"], b["created_at"], "Sports & Arena")
    for h in d.get("hospitality", []):
        touch(h["contact_name"], h["phone"], h["email"], h["est_total_ngn"], h["created_at"], "Arena hospitality")
    for b in d.get("ai_bookings", []):
        touch(b["breeder_name"], b["phone"], "", 0, b["created_at"], "Genetics & AI", counted=False)
    for ch in d.get("challenges", []):
        touch(ch["challenger_owner"], ch["phone"], "", 0, ch["created_at"], "Arena challenge", counted=False)

    rows = list(people.values())
    for c in rows:
        tier = loyalty_tier(meta, c["total_spend_ngn"])
        c["tier"], c["tier_label"] = tier["id"], tier["label"]
    rows.sort(key=lambda c: c["key"])
    rows.sort(key=lambda c: c["last_activity"], reverse=True)
    rows.sort(key=lambda c: c["total_spend_ngn"], reverse=True)
    return rows


def crm_summary(rows: list[dict]) -> dict:
    return {
        "total": len(rows),
        "vip_gold": sum(1 for c in rows if c["tier"] == "vip_gold"),
        "loyal_silver": sum(1 for c in rows if c["tier"] == "loyal_silver"),
        "new": sum(1 for c in rows if c["tier"] == "new"),
        "with_account": sum(1 for c in rows if c["has_account"]),
        "raise_subscribers": sum(1 for c in rows if c["raise_subscriber"]),
        "lifetime_value_ngn": sum(c["total_spend_ngn"] for c in rows),
    }


def campaign_recipients(rows: list[dict], audience: str, channel: str) -> list[dict]:
    if audience == "vip_gold":
        rows = [c for c in rows if c["tier"] == "vip_gold"]
    elif audience == "raise_subscribers":
        rows = [c for c in rows if c["raise_subscriber"]]
    field = "email" if channel == "Email" else "phone"
    return [c for c in rows if c[field]]
