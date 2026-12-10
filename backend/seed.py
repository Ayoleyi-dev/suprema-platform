"""Create and populate suprema.db from the canonical dataset in public/seed_data.js.

    python seed.py            # rebuild the database from scratch
    python seed.py --if-empty # only seed when the database is missing, empty or from an older dataset

The same file boots the static demo mode in the browser (buildFromSeed in app.js), so both
modes always start from identical data. Date-only fields are Lagos calendar dates.
"""
from __future__ import annotations

import argparse
import copy
import json
from datetime import timedelta

import database as db
import rules

# Keys that are real columns per table; everything else in a seed record is stored
# in that row's JSON `details` column.
COLUMNS = {
    "animals": ["id", "name", "breed", "category", "event_ready", "weight_kg", "price_ngn", "status", "reserved_by"],
    "agro_products": ["id", "name", "price_ngn", "imported_avg_ngn", "unit_cost_ngn", "stock", "wholesale"],
    "studs": ["id", "name", "booking_type", "straws_available", "waitlist_count"],
    "maternity": ["id", "tag_id", "breed", "stage_index", "stage", "history"],
    "staff_roles": ["id", "role", "holder", "scope", "permissions"],
}


def load_seed() -> dict:
    text = db.SEED_FILE.read_text(encoding="utf-8")
    marker = "window.SUPREMA_SEED ="
    if marker not in text:
        raise RuntimeError(f"{db.SEED_FILE} does not contain '{marker}'")
    payload = text.split(marker, 1)[1].rsplit(";", 1)[0]
    return json.loads(payload)


def resolve_meta(meta: dict, today) -> dict:
    """Arena event dates are stored as offsets from seeding day."""
    meta = copy.deepcopy(meta)
    for event in meta.get("sports", {}).get("events", []):
        event["date"] = (today + timedelta(days=event["date_offset_days"])).isoformat()
    return meta


def _insert(conn, table: str, record: dict, sort_order: int, extra: dict | None = None) -> None:
    cols = COLUMNS[table]
    values = {c: record.get(c) for c in cols}
    for c in ("wholesale", "history", "permissions"):
        if c in values:
            values[c] = db.dumps(values[c])
    if "event_ready" in values:
        values["event_ready"] = int(bool(values["event_ready"]))
    values.update(extra or {})
    values["sort_order"] = sort_order
    if table != "staff_roles":
        values["details"] = db.dumps({k: v for k, v in record.items() if k not in cols})
    names = ", ".join(values)
    marks = ", ".join("?" for _ in values)
    conn.execute(f"INSERT INTO {table} ({names}) VALUES ({marks})", list(values.values()))


def _row(conn, table: str, values: dict) -> None:
    names = ", ".join(values)
    marks = ", ".join("?" for _ in values)
    conn.execute(f"INSERT INTO {table} ({names}) VALUES ({marks})", list(values.values()))


def seed(rebuild: bool = False) -> dict:
    """Load the canonical dataset.

    rebuild=True drops and recreates every table (CLI / first run). rebuild=False
    empties the tables inside one write transaction, so a live reset never exposes
    a missing table to concurrent dashboard polls.
    """
    data = load_seed()
    now = db.utc_now()
    today = now.astimezone(db.LAGOS_TZ).date()
    meta = resolve_meta(data["meta"], today)

    def at(offset_minutes: int) -> str:
        return db.iso(now - timedelta(minutes=offset_minutes))

    def day(offset_days: int) -> str:
        return (today + timedelta(days=offset_days)).isoformat()

    conn = db.connect()
    try:
        db.init_schema(conn, drop=rebuild)  # DDL first: executescript() manages its own transaction
        conn.execute("BEGIN IMMEDIATE")
        for table in db.TABLES:
            conn.execute(f"DELETE FROM {table}")
        conn.execute("DELETE FROM sqlite_sequence")
        conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('meta', ?)", [db.dumps(meta)])

        for i, a in enumerate(data["animals"]):
            _insert(conn, "animals", a, i)
        for i, p in enumerate(data["agro_products"]):
            _insert(conn, "agro_products", p, i)
        for i, s in enumerate(data["studs"]):
            _insert(conn, "studs", s, i)
        for i, m in enumerate(data["maternity"]):
            rec = dict(m)
            rec["history"] = [{"stage": h["stage"], "at": at(h["offset_minutes"])} for h in m["history"]]
            _insert(conn, "maternity", rec, i, {"updated_at": rec["history"][-1]["at"]})
        for i, r in enumerate(data["staff_roles"]):
            _insert(conn, "staff_roles", r, i)

        zones = {z["id"]: z["name"] for z in meta["delivery_zones"]}
        for o in data["orders"]:
            created = now - timedelta(minutes=o["offset_minutes"])
            delivery = day(o["delivery_offset_days"]) if "delivery_offset_days" in o else \
                (created + timedelta(days=1)).astimezone(db.LAGOS_TZ).date().isoformat()
            _row(conn, "orders", {
                "ref": o["ref"], "item_type": o["item_type"], "item_id": o["item_id"], "item_name": o["item_name"],
                "quantity": o["quantity"], "unit_price_ngn": o["unit_price_ngn"], "fulfillment": o["fulfillment"],
                "processing_fee_ngn": o["processing_fee_ngn"], "delivery_zone": o["delivery_zone"],
                "delivery_zone_name": zones[o["delivery_zone"]], "delivery_fee_ngn": o["delivery_fee_ngn"],
                "delivery_date": delivery, "delivery_slot": o["delivery_slot"], "customer_name": o["customer_name"],
                "customer_phone": o["customer_phone"], "customer_address": o["customer_address"], "notes": o["notes"],
                "channel": o["channel"], "total_ngn": o["total_ngn"], "status": o["status"],
                "order_type": o.get("order_type", "standard"), "deposit_ngn": o.get("deposit_ngn", 0),
                "discount_pct": o.get("discount_pct", 0), "list_unit_price_ngn": o.get("list_unit_price_ngn", o["unit_price_ngn"]),
                "created_at": db.iso(created), "updated_at": db.iso(created)})

        for g in data["group_buys"]:
            ts = at(g["offset_minutes"])
            _row(conn, "group_buys", {
                "code": g["code"], "animal_id": g["animal_id"], "animal_name": g["animal_name"], "shares": g["shares"],
                "total_ngn": g["total_ngn"], "per_person_ngn": g["per_person_ngn"],
                "organiser_share_ngn": g.get("organiser_share_ngn", g["per_person_ngn"]), "meat_share_kg": g["meat_share_kg"],
                "participants": db.dumps(g["participants"]), "status": g["status"],
                "organiser_name": g.get("organiser_name", ""), "organiser_phone": g.get("organiser_phone", ""),
                "organiser_email": g.get("organiser_email", ""), "created_at": ts, "updated_at": ts})

        for b in data["ai_bookings"]:
            ts = at(b["offset_minutes"])
            _row(conn, "ai_bookings", {
                "ref": b["ref"], "stud_id": b["stud_id"], "stud_name": b["stud_name"], "booking_type": b["booking_type"],
                "breeder_name": b["breeder_name"], "phone": b["phone"], "female_count": b["female_count"],
                "preferred_date": day(b["preferred_date_offset_days"]), "farm_location": b["farm_location"],
                "notes": b["notes"], "status": b["status"], "created_at": ts, "updated_at": ts})

        for w in data["wholesale"]:
            ts = at(w["offset_minutes"])
            _row(conn, "wholesale_inquiries", {
                "ref": w["ref"], "business_name": w["business_name"], "contact_name": w["contact_name"], "phone": w["phone"],
                "email": w["email"], "delivery_zone": w["delivery_zone"], "frequency": w["frequency"],
                "lines": db.dumps(w["lines"]), "items_total_ngn": w["items_total_ngn"], "delivery_fee_ngn": w["delivery_fee_ngn"],
                "est_monthly_ngn": w["est_monthly_ngn"], "notes": w["notes"], "status": w["status"],
                "created_at": ts, "updated_at": ts})

        # Replay movements oldest-first so each stock_after is the true running balance
        # that ends at the product's seeded stock level.
        movements = sorted(data["stock_movements"], key=lambda m: -m["offset_minutes"])
        running = {p["id"]: p["stock"] for p in data["agro_products"]}
        for m in movements:
            running[m["product_id"]] -= m["delta"]
        for m in movements:
            running[m["product_id"]] += m["delta"]
            _row(conn, "stock_movements", {"product_id": m["product_id"], "delta": m["delta"], "reason": m["reason"],
                                           "stock_after": running[m["product_id"]], "created_at": at(m["offset_minutes"])})

        for p in data["raise_plans"]:
            ts = at(p["offset_minutes"])
            q = rules.raise_quote(meta, p["starter_id"], p["plan_id"], p["months"])
            _row(conn, "raise_plans", {
                "ref": p["ref"], "starter_id": p["starter_id"], "starter_name": q["starter"]["name"], "months": p["months"],
                "plan_id": p["plan_id"], "plan_name": q["plan"]["name"], "monthly_fee_ngn": q["monthly_fee_ngn"],
                "starter_price_ngn": q["starter_price_ngn"], "paid_today_ngn": q["paid_today_ngn"], "total_ngn": q["total_ngn"],
                "start_weight_kg": q["start_weight_kg"], "projected_weight_kg": q["projected_weight_kg"],
                "target_date": rules.add_months(db.lagos_date(ts), p["months"]).isoformat(),
                "customer_name": p["customer_name"], "phone": p["phone"], "email": p["email"], "notes": p["notes"],
                "channel": p["channel"], "status": p["status"], "created_at": ts, "updated_at": ts})

        events = {e["id"]: e for e in meta["sports"]["events"]}
        for b in data["sport_bookings"]:
            ts = at(b["offset_minutes"])
            event = events.get(b["event_id"])
            _row(conn, "sport_bookings", {
                "ref": b["ref"], "booking_type": b["booking_type"], "event_id": b["event_id"],
                "event_name": event["name"] if event else "", "event_date": event["date"] if event else None,
                "weight_class": b["weight_class"], "ram_name": b["ram_name"], "ram_weight_kg": b["ram_weight_kg"],
                "name": b["name"], "phone": b["phone"], "seats": b["seats"], "seat_tier": b["seat_tier"],
                "session_type": b["session_type"],
                "session_date": day(b["session_date_offset_days"]) if "session_date_offset_days" in b else None,
                "session_slot": b["session_slot"], "amount_ngn": b["amount_ngn"], "notes": b["notes"], "status": b["status"],
                "created_at": ts, "updated_at": ts})

        contenders = {c["id"]: c for c in meta["sports"]["contenders"]}
        for c in data["challenges"]:
            ts = at(c["offset_minutes"])
            contender = contenders[c["contender_id"]]
            _row(conn, "challenges", {
                "ref": c["ref"], "contender_id": contender["id"], "contender_name": contender["name"],
                "weight_class": contender["class"], "challenger_ram": c["challenger_ram"], "challenger_owner": c["challenger_owner"],
                "challenger_weight_kg": c["challenger_weight_kg"], "proposed_date": day(c["proposed_date_offset_days"]),
                "phone": c["phone"], "notes": c["notes"], "status": c["status"], "created_at": ts, "updated_at": ts})

        for h in data["hospitality_bookings"]:
            ts = at(h["offset_minutes"])
            q = rules.hospitality_quote(meta, h["rams"], h["handlers"], h["nights"], h["services"])
            _row(conn, "hospitality_bookings", {
                "ref": h["ref"], "team_name": h["team_name"], "country": h["country"], "contact_name": h["contact_name"],
                "phone": h["phone"], "email": h["email"], "arrival_date": day(h["arrival_offset_days"]), "nights": h["nights"],
                "rams": h["rams"], "handlers": h["handlers"], "services": db.dumps(h["services"]), "lines": db.dumps(q["lines"]),
                "est_total_ngn": q["est_total_ngn"], "notes": h["notes"], "status": h["status"], "created_at": ts, "updated_at": ts})

        roles = {r["id"]: r for r in meta["command_roles"]}
        for r in data["staff_reports"]:
            ts = at(r["offset_minutes"])
            _row(conn, "staff_reports", {
                "ref": r["ref"], "role": r["role"], "author": roles[r["role"]]["holder"], "title": r["title"],
                "summary": r["summary"], "shift": r["shift"], "flag": r["flag"], "recipients": db.dumps(r["recipients"]),
                "reviewed": int(r["reviewed"]), "reviewed_by": r["reviewed_by"], "reviewed_at": ts if r["reviewed"] else None,
                "created_at": ts, "updated_at": ts})

        for c in data["crm_customers"]:
            ts = at(c["last_activity_offset_minutes"])
            _row(conn, "crm_customers", {
                "name": c["name"], "email": c["email"], "phone": c["phone"], "source": c["source"],
                "lifetime_spend_ngn": c["lifetime_spend_ngn"], "orders_hist": c["orders_hist"],
                "has_account": int(c["has_account"]), "last_activity": ts, "created_at": ts, "updated_at": ts})

        audiences = {a["id"]: a["label"] for a in meta["campaign_audiences"]}
        for c in data["crm_campaigns"]:
            _row(conn, "crm_campaigns", {
                "ref": c["ref"], "channel": c["channel"], "audience": c["audience"], "audience_label": audiences[c["audience"]],
                "subject": c["subject"], "message": c["message"], "offer": c["offer"], "recipients_count": c["recipients_count"],
                "recipient_names": "[]", "created_at": at(c["offset_minutes"])})

        conn.execute("COMMIT")
    except BaseException:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()

    return {k: len(v) for k, v in data.items() if isinstance(v, list)}


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed the Suprema SQLite database.")
    parser.add_argument("--if-empty", action="store_true",
                        help="only seed when the database is missing, empty or from an older dataset version")
    args = parser.parse_args()
    if args.if_empty and db.db_exists() and db.stored_seed_version() == load_seed()["meta"]["seed_version"]:
        print(f"Database already populated: {db.DB_PATH}")
        return
    counts = seed(rebuild=True)
    summary = ", ".join(f"{n} {k}" for k, n in counts.items())
    print(f"Seeded {db.DB_PATH}\n  {summary}")


if __name__ == "__main__":
    main()
