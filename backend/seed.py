"""Create and populate suprema.db from the canonical dataset in public/seed_data.js.

    python seed.py            # rebuild the database from scratch
    python seed.py --if-empty # only seed when the database is missing or empty

The same file boots the static demo mode in the browser, so both modes always
start from identical data.
"""
from __future__ import annotations

import argparse
import json
from datetime import timedelta

import database as db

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


def seed(rebuild: bool = False) -> dict:
    """Load the canonical dataset.

    rebuild=True drops and recreates every table (CLI / first run). rebuild=False
    empties the tables inside one write transaction, so a live reset never exposes
    a missing table to concurrent dashboard polls.
    """
    data = load_seed()
    now = db.utc_now()

    def at(offset_minutes: int) -> str:
        return db.iso(now - timedelta(minutes=offset_minutes))

    conn = db.connect()
    try:
        db.init_schema(conn, drop=rebuild)  # DDL first: executescript() manages its own transaction
        conn.execute("BEGIN IMMEDIATE")
        for table in db.TABLES:
            conn.execute(f"DELETE FROM {table}")
        conn.execute("DELETE FROM sqlite_sequence")
        conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('meta', ?)", [db.dumps(data["meta"])])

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

        zones = {z["id"]: z["name"] for z in data["meta"]["delivery_zones"]}
        for o in data["orders"]:
            created = now - timedelta(minutes=o["offset_minutes"])
            conn.execute(
                """INSERT INTO orders (ref, item_type, item_id, item_name, quantity, unit_price_ngn, fulfillment,
                       processing_fee_ngn, delivery_zone, delivery_zone_name, delivery_fee_ngn, delivery_date, delivery_slot,
                       customer_name, customer_phone, customer_address, notes, channel, total_ngn, status, created_at, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                [o["ref"], o["item_type"], o["item_id"], o["item_name"], o["quantity"], o["unit_price_ngn"], o["fulfillment"],
                 o["processing_fee_ngn"], o["delivery_zone"], zones[o["delivery_zone"]], o["delivery_fee_ngn"],
                 (created + timedelta(days=1)).date().isoformat(), o["delivery_slot"], o["customer_name"], o["customer_phone"],
                 o["customer_address"], o["notes"], o["channel"], o["total_ngn"], o["status"], db.iso(created), db.iso(created)])

        for g in data["group_buys"]:
            ts = at(g["offset_minutes"])
            conn.execute(
                """INSERT INTO group_buys (code, animal_id, animal_name, shares, total_ngn, per_person_ngn, meat_share_kg,
                       participants, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                [g["code"], g["animal_id"], g["animal_name"], g["shares"], g["total_ngn"], g["per_person_ngn"],
                 g["meat_share_kg"], db.dumps(g["participants"]), g["status"], ts, ts])

        for b in data["ai_bookings"]:
            ts = at(b["offset_minutes"])
            preferred = (now + timedelta(days=b["preferred_date_offset_days"])).date().isoformat()
            conn.execute(
                """INSERT INTO ai_bookings (ref, stud_id, stud_name, booking_type, breeder_name, phone, female_count,
                       preferred_date, farm_location, notes, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                [b["ref"], b["stud_id"], b["stud_name"], b["booking_type"], b["breeder_name"], b["phone"], b["female_count"],
                 preferred, b["farm_location"], b["notes"], b["status"], ts, ts])

        for w in data["wholesale"]:
            ts = at(w["offset_minutes"])
            conn.execute(
                """INSERT INTO wholesale_inquiries (ref, business_name, contact_name, phone, email, delivery_zone, frequency,
                       lines, items_total_ngn, delivery_fee_ngn, est_monthly_ngn, notes, status, created_at, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                [w["ref"], w["business_name"], w["contact_name"], w["phone"], w["email"], w["delivery_zone"], w["frequency"],
                 db.dumps(w["lines"]), w["items_total_ngn"], w["delivery_fee_ngn"], w["est_monthly_ngn"], w["notes"], w["status"], ts, ts])

        # Replay movements oldest-first so each stock_after is the true running balance
        # that ends at the product's seeded stock level.
        movements = sorted(data["stock_movements"], key=lambda m: -m["offset_minutes"])
        running = {p["id"]: p["stock"] for p in data["agro_products"]}
        for m in movements:
            running[m["product_id"]] -= m["delta"]
        for m in movements:
            running[m["product_id"]] += m["delta"]
            conn.execute(
                "INSERT INTO stock_movements (product_id, delta, reason, stock_after, created_at) VALUES (?,?,?,?,?)",
                [m["product_id"], m["delta"], m["reason"], running[m["product_id"]], at(m["offset_minutes"])])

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
    parser.add_argument("--if-empty", action="store_true", help="only seed when the database is missing or empty")
    args = parser.parse_args()
    if args.if_empty and db.db_exists():
        print(f"Database already populated: {db.DB_PATH}")
        return
    counts = seed(rebuild=True)
    summary = ", ".join(f"{n} {k}" for k, n in counts.items())
    print(f"Seeded {db.DB_PATH}\n  {summary}")


if __name__ == "__main__":
    main()
