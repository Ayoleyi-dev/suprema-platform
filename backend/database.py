"""SQLite access layer for the Suprema platform (standard-library sqlite3, no ORM).

Rich, display-only attributes (descriptions, passports, image paths) live in a JSON
`details` column; fields that are queried, validated or mutated (status, stock,
price, stage) are real columns. `row_to_dict` merges both back into the flat shape
the frontend consumes, which is identical to the shape in public/seed_data.js.
"""
from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

BACKEND_DIR = Path(__file__).resolve().parent
# SUPREMA_DB points the API at another database file (the test suite uses a throwaway copy).
DB_PATH = Path(os.environ.get("SUPREMA_DB") or BACKEND_DIR / "suprema.db")
PUBLIC_DIR = BACKEND_DIR.parent / "public"
SEED_FILE = PUBLIC_DIR / "seed_data.js"

LAGOS_TZ = timezone(timedelta(hours=1))  # West Africa Time, no daylight saving

# Columns stored as JSON text and decoded on read.
JSON_COLUMNS = {"details", "participants", "lines", "history", "permissions", "value", "wholesale",
                "services", "recipients", "recipient_names", "package"}
# Integer flags returned to the frontend as booleans.
BOOL_COLUMNS = {"event_ready", "reviewed", "has_account"}

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS animals (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    breed       TEXT NOT NULL,
    category    TEXT NOT NULL,
    event_ready INTEGER NOT NULL DEFAULT 0,
    weight_kg   REAL NOT NULL,
    price_ngn   INTEGER NOT NULL,
    status      TEXT NOT NULL DEFAULT 'Available',
    reserved_by TEXT,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    details     TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS agro_products (
    id               TEXT PRIMARY KEY,
    name             TEXT NOT NULL,
    price_ngn        INTEGER NOT NULL,
    imported_avg_ngn INTEGER,
    unit_cost_ngn    INTEGER NOT NULL,
    stock            INTEGER NOT NULL CHECK (stock >= 0),
    wholesale        TEXT NOT NULL DEFAULT '[]',
    sort_order       INTEGER NOT NULL DEFAULT 0,
    details          TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS studs (
    id               TEXT PRIMARY KEY,
    name             TEXT NOT NULL,
    booking_type     TEXT NOT NULL,
    straws_available INTEGER NOT NULL DEFAULT 0,
    waitlist_count   INTEGER NOT NULL DEFAULT 0,
    sort_order       INTEGER NOT NULL DEFAULT 0,
    details          TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS maternity (
    id          TEXT PRIMARY KEY,
    tag_id      TEXT NOT NULL,
    breed       TEXT NOT NULL,
    stage_index INTEGER NOT NULL DEFAULT 0,
    stage       TEXT NOT NULL,
    history     TEXT NOT NULL DEFAULT '[]',
    updated_at  TEXT NOT NULL,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    details     TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS staff_roles (
    id          TEXT PRIMARY KEY,
    role        TEXT NOT NULL,
    holder      TEXT NOT NULL,
    scope       TEXT NOT NULL,
    permissions TEXT NOT NULL,
    sort_order  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    ref                TEXT UNIQUE,
    item_type          TEXT NOT NULL CHECK (item_type IN ('animal', 'agro')),
    item_id            TEXT NOT NULL,
    item_name          TEXT NOT NULL,
    quantity           INTEGER NOT NULL DEFAULT 1,
    unit_price_ngn     INTEGER NOT NULL,
    fulfillment        TEXT,
    processing_fee_ngn INTEGER NOT NULL DEFAULT 0,
    delivery_zone      TEXT NOT NULL,
    delivery_zone_name TEXT NOT NULL,
    delivery_fee_ngn   INTEGER NOT NULL DEFAULT 0,
    delivery_date      TEXT NOT NULL,
    delivery_slot      TEXT NOT NULL,
    customer_name      TEXT NOT NULL,
    customer_phone     TEXT NOT NULL,
    customer_address   TEXT NOT NULL DEFAULT '',
    notes              TEXT NOT NULL DEFAULT '',
    channel            TEXT NOT NULL DEFAULT 'Storefront',
    total_ngn          INTEGER NOT NULL,
    status             TEXT NOT NULL DEFAULT 'Pending',
    created_at         TEXT NOT NULL,
    updated_at         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS group_buys (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    code           TEXT UNIQUE NOT NULL,
    animal_id      TEXT NOT NULL,
    animal_name    TEXT NOT NULL,
    shares         INTEGER NOT NULL,
    total_ngn      INTEGER NOT NULL,
    per_person_ngn INTEGER NOT NULL,
    meat_share_kg  REAL NOT NULL,
    participants   TEXT NOT NULL,
    status         TEXT NOT NULL DEFAULT 'Pending',
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_bookings (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    ref            TEXT UNIQUE,
    stud_id        TEXT NOT NULL,
    stud_name      TEXT NOT NULL,
    booking_type   TEXT NOT NULL,
    breeder_name   TEXT NOT NULL,
    phone          TEXT NOT NULL,
    female_count   INTEGER NOT NULL,
    preferred_date TEXT NOT NULL,
    farm_location  TEXT NOT NULL DEFAULT '',
    notes          TEXT NOT NULL DEFAULT '',
    status         TEXT NOT NULL DEFAULT 'Pending',
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wholesale_inquiries (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    ref             TEXT UNIQUE,
    business_name   TEXT NOT NULL,
    contact_name    TEXT NOT NULL,
    phone           TEXT NOT NULL,
    email           TEXT NOT NULL DEFAULT '',
    delivery_zone   TEXT NOT NULL,
    frequency       TEXT NOT NULL,
    lines           TEXT NOT NULL,
    items_total_ngn INTEGER NOT NULL DEFAULT 0,
    delivery_fee_ngn INTEGER NOT NULL DEFAULT 0,
    est_monthly_ngn INTEGER NOT NULL,
    notes           TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'Pending',
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_movements (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL REFERENCES agro_products(id),
    delta      INTEGER NOT NULL,
    reason     TEXT NOT NULL,
    stock_after INTEGER NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS raise_plans (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    ref                 TEXT UNIQUE,
    starter_id          TEXT NOT NULL,
    starter_name        TEXT NOT NULL,
    months              INTEGER NOT NULL,
    plan_id             TEXT NOT NULL,
    plan_name           TEXT NOT NULL,
    monthly_fee_ngn     INTEGER NOT NULL,
    starter_price_ngn   INTEGER NOT NULL,
    paid_today_ngn      INTEGER NOT NULL,
    total_ngn           INTEGER NOT NULL,
    start_weight_kg     REAL NOT NULL,
    projected_weight_kg REAL NOT NULL,
    target_date         TEXT NOT NULL,
    customer_name       TEXT NOT NULL,
    phone               TEXT NOT NULL,
    email               TEXT NOT NULL DEFAULT '',
    notes               TEXT NOT NULL DEFAULT '',
    channel             TEXT NOT NULL DEFAULT 'Storefront',
    status              TEXT NOT NULL DEFAULT 'Pending',
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sport_bookings (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    ref           TEXT UNIQUE,
    booking_type  TEXT NOT NULL CHECK (booking_type IN ('entry', 'spectator', 'gym')),
    event_id      TEXT NOT NULL DEFAULT '',
    event_name    TEXT NOT NULL DEFAULT '',
    event_date    TEXT,
    weight_class  TEXT NOT NULL DEFAULT '',
    ram_name      TEXT NOT NULL DEFAULT '',
    ram_weight_kg REAL NOT NULL DEFAULT 0,
    name          TEXT NOT NULL,
    phone         TEXT NOT NULL,
    seats         INTEGER NOT NULL DEFAULT 0,
    seat_tier     TEXT NOT NULL DEFAULT '',
    session_type  TEXT NOT NULL DEFAULT '',
    session_date  TEXT,
    session_slot  TEXT NOT NULL DEFAULT '',
    amount_ngn    INTEGER NOT NULL DEFAULT 0,
    notes         TEXT NOT NULL DEFAULT '',
    status        TEXT NOT NULL DEFAULT 'Pending',
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS challenges (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    ref                  TEXT UNIQUE,
    contender_id         TEXT NOT NULL,
    contender_name       TEXT NOT NULL,
    weight_class         TEXT NOT NULL,
    challenger_ram       TEXT NOT NULL,
    challenger_owner     TEXT NOT NULL,
    challenger_weight_kg REAL NOT NULL,
    proposed_date        TEXT NOT NULL,
    phone                TEXT NOT NULL,
    notes                TEXT NOT NULL DEFAULT '',
    status               TEXT NOT NULL DEFAULT 'Pending',
    created_at           TEXT NOT NULL,
    updated_at           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hospitality_bookings (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    ref           TEXT UNIQUE,
    team_name     TEXT NOT NULL,
    country       TEXT NOT NULL,
    contact_name  TEXT NOT NULL,
    phone         TEXT NOT NULL,
    email         TEXT NOT NULL DEFAULT '',
    arrival_date  TEXT NOT NULL,
    nights        INTEGER NOT NULL,
    rams          INTEGER NOT NULL,
    handlers      INTEGER NOT NULL DEFAULT 0,
    services      TEXT NOT NULL DEFAULT '[]',
    lines         TEXT NOT NULL DEFAULT '[]',
    est_total_ngn INTEGER NOT NULL DEFAULT 0,
    notes         TEXT NOT NULL DEFAULT '',
    status        TEXT NOT NULL DEFAULT 'Pending',
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_reports (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    ref         TEXT UNIQUE,
    role        TEXT NOT NULL,
    author      TEXT NOT NULL,
    title       TEXT NOT NULL,
    summary     TEXT NOT NULL,
    shift       TEXT NOT NULL,
    flag        TEXT NOT NULL DEFAULT 'On track',
    recipients  TEXT NOT NULL DEFAULT '[]',
    reviewed    INTEGER NOT NULL DEFAULT 0,
    reviewed_by TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS crm_customers (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    name               TEXT NOT NULL,
    email              TEXT NOT NULL DEFAULT '',
    phone              TEXT NOT NULL DEFAULT '',
    source             TEXT NOT NULL DEFAULT '',
    lifetime_spend_ngn INTEGER NOT NULL DEFAULT 0,
    orders_hist        INTEGER NOT NULL DEFAULT 0,
    has_account        INTEGER NOT NULL DEFAULT 0,
    last_activity      TEXT NOT NULL,
    created_at         TEXT NOT NULL,
    updated_at         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS crm_campaigns (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    ref              TEXT UNIQUE,
    channel          TEXT NOT NULL,
    audience         TEXT NOT NULL,
    audience_label   TEXT NOT NULL,
    subject          TEXT NOT NULL DEFAULT '',
    message          TEXT NOT NULL,
    offer            TEXT NOT NULL DEFAULT '',
    recipients_count INTEGER NOT NULL DEFAULT 0,
    recipient_names  TEXT NOT NULL DEFAULT '[]',
    created_at       TEXT NOT NULL
);
"""

TABLES = [
    "crm_campaigns", "crm_customers", "staff_reports", "hospitality_bookings", "challenges", "sport_bookings",
    "raise_plans", "stock_movements", "wholesale_inquiries", "ai_bookings", "group_buys", "orders",
    "staff_roles", "maternity", "studs", "agro_products", "animals", "meta",
]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso(ts: datetime) -> str:
    return ts.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def now_iso() -> str:
    return iso(utc_now())


def minutes_ago(minutes: int) -> str:
    return iso(utc_now() - timedelta(minutes=minutes))


def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


@contextmanager
def session() -> Iterator[sqlite3.Connection]:
    """Read-only connection scope."""
    conn = connect()
    try:
        yield conn
    finally:
        conn.close()


@contextmanager
def transaction() -> Iterator[sqlite3.Connection]:
    """Write scope: BEGIN IMMEDIATE takes the write lock up front, so check-then-update
    sequences (stock, straws, animal availability) cannot interleave."""
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.execute("COMMIT")
    except BaseException:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


# Columns added after the first release; ALTERed into databases created before them.
MIGRATIONS = {
    # Optional fight-week package on a fight entry (hospitality suite, feeding, vet, gym, handler room).
    "sport_bookings": {
        "package": "TEXT NOT NULL DEFAULT '{}'",
        "package_ngn": "INTEGER NOT NULL DEFAULT 0",
    },
    "wholesale_inquiries": {
        "delivery_address": "TEXT NOT NULL DEFAULT ''",
        "items_total_ngn": "INTEGER NOT NULL DEFAULT 0",
        "delivery_fee_ngn": "INTEGER NOT NULL DEFAULT 0",
    },
    "orders": {
        "order_type": "TEXT NOT NULL DEFAULT 'standard'",
        "deposit_ngn": "INTEGER NOT NULL DEFAULT 0",
        "discount_pct": "INTEGER NOT NULL DEFAULT 0",
        "list_unit_price_ngn": "INTEGER NOT NULL DEFAULT 0",
    },
    "group_buys": {
        "organiser_share_ngn": "INTEGER NOT NULL DEFAULT 0",
        "organiser_name": "TEXT NOT NULL DEFAULT ''",
        "organiser_phone": "TEXT NOT NULL DEFAULT ''",
        "organiser_email": "TEXT NOT NULL DEFAULT ''",
        # Custom Share-a-Ram: 'equal' or 'custom' shares, the naira left open for others to join
        # (and until when), and the dressed weight that each share's meat is a fraction of.
        "split_mode": "TEXT NOT NULL DEFAULT 'equal'",
        "open_ngn": "INTEGER NOT NULL DEFAULT 0",
        "open_until": "TEXT NOT NULL DEFAULT ''",
        "meat_total_kg": "REAL NOT NULL DEFAULT 0",
    },
}


def init_schema(conn: sqlite3.Connection, drop: bool = False) -> None:
    if drop:
        for table in TABLES:
            conn.execute(f"DROP TABLE IF EXISTS {table}")
    conn.executescript(SCHEMA)
    migrate(conn)


def migrate(conn: sqlite3.Connection) -> None:
    for table, columns in MIGRATIONS.items():
        existing = {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}
        for name, ddl in columns.items():
            if name not in existing:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}")
    # Older rows stored the item subtotal as the estimate; keep them self-consistent.
    conn.execute("UPDATE wholesale_inquiries SET items_total_ngn = est_monthly_ngn - delivery_fee_ngn "
                 "WHERE items_total_ngn = 0 AND est_monthly_ngn > 0")


def dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def row_to_dict(row: sqlite3.Row | None) -> dict | None:
    """Flatten a row: decode JSON columns and merge `details` into the top level."""
    if row is None:
        return None
    out: dict[str, Any] = {}
    details: dict[str, Any] = {}
    for key in row.keys():
        value = row[key]
        if key in JSON_COLUMNS and isinstance(value, str):
            value = json.loads(value)
        if key == "details":
            details = value or {}
            continue
        out[key] = value
    merged = {**details, **out}
    merged.pop("sort_order", None)
    for key in BOOL_COLUMNS & merged.keys():
        merged[key] = bool(merged[key])
    return merged


def rows_to_dicts(rows) -> list[dict]:
    return [row_to_dict(r) for r in rows]


def get_meta(conn: sqlite3.Connection) -> dict:
    row = conn.execute("SELECT value FROM meta WHERE key = 'meta'").fetchone()
    return json.loads(row["value"]) if row else {}


def lagos_today():
    return datetime.now(LAGOS_TZ).date()


def lagos_date(ts: str):
    """Calendar date in Lagos for a stored UTC timestamp."""
    return datetime.strptime(ts, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).astimezone(LAGOS_TZ).date()


def stored_seed_version() -> str | None:
    try:
        with session() as conn:
            return get_meta(conn).get("seed_version")
    except sqlite3.Error:
        return None


def db_exists() -> bool:
    if not DB_PATH.exists():
        return False
    try:
        with session() as conn:
            return conn.execute("SELECT COUNT(*) FROM animals").fetchone()[0] > 0
    except sqlite3.Error:
        return False
