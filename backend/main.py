"""Suprema Livestock & Genetics: FastAPI backend.

Serves the REST API under /api/* and the web app from ../public on the same origin.

    python main.py                       # http://127.0.0.1:8000
    python main.py --host 0.0.0.0        # expose to tablets/phones on the same Wi-Fi
"""
from __future__ import annotations

import argparse
import secrets
import sys
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

sys.path.insert(0, str(Path(__file__).resolve().parent))  # importable from any working directory
import database as db  # noqa: E402
import rules  # noqa: E402
import seed as seeder  # noqa: E402

SPLIT_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not db.db_exists():
        counts = seeder.seed(rebuild=True)
        print(f"[suprema] Database was empty; seeded {db.DB_PATH.name}: {counts}")
    else:
        with db.session() as conn:
            db.init_schema(conn)  # adds any columns introduced since this database was created
        current = seeder.load_seed()["meta"]["seed_version"]
        stored = db.stored_seed_version()
        if stored != current:
            # A new dataset version adds tables and settings the app depends on, so an older
            # database is rebuilt from seed_data.js rather than served half-upgraded.
            counts = seeder.seed(rebuild=True)
            print(f"[suprema] Dataset {stored} -> {current}: rebuilt {db.DB_PATH.name}: {counts}")
    yield


# Share links open the public demo; the web app rewrites them to the laptop's Wi-Fi address when it can.
PUBLIC_SITE = "https://ayoleyi-dev.github.io/suprema-platform/"

app = FastAPI(
    title="Suprema Livestock & Genetics API",
    version="2.0.0",
    description="Orders, Reserve & Hold, Share-a-Ram splits, Buy & Raise plans, AI bookings, wholesale, "
                "Suprema Sports & Arena bookings, staff reports and CRM.",
    lifespan=lifespan,
)

# Allows the page to reach the API when opened from file:// or another local port.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def no_stale_assets(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/") or request.url.path.endswith((".html", ".js", ".css", "/")):
        response.headers["Cache-Control"] = "no-cache"
    return response


FIELD_LABELS = {
    "customer_name": "Name", "customer_phone": "Phone number", "customer_address": "Delivery address",
    "delivery_date": "Delivery date", "delivery_slot": "Delivery window", "delivery_zone": "Delivery zone",
    "breeder_name": "Breeder / farm name", "phone": "Phone number", "female_count": "Number of ewes / does",
    "preferred_date": "Preferred date", "business_name": "Farm / business name", "contact_name": "Contact person",
    "participants": "Participant", "name": "name", "address": "Lagos address", "units": "units", "lines": "Products",
    "quantity": "Quantity", "shares": "Shares", "delta": "Stock change", "email": "Email", "remark": "Remark",
    "organiser": "Lead organiser", "months": "Raising timeline", "ram_name": "Ram name", "ram_weight_kg": "Ram weight",
    "seats": "Seats", "challenger_ram": "Your ram's name", "challenger_owner": "Owner / stable",
    "challenger_weight_kg": "Your ram's weight", "proposed_date": "Proposed fight date", "team_name": "Team / stable name",
    "arrival_date": "Arrival date", "nights": "Nights", "rams": "Number of rams", "handlers": "Handlers",
    "services": "Services", "title": "Title", "summary": "Summary", "message": "Message", "subject": "Subject",
}


@app.exception_handler(RequestValidationError)
async def friendly_validation_error(_request: Request, exc: RequestValidationError):
    problems = []
    for err in exc.errors():
        parts = []
        for p in err.get("loc", []):
            if p == "body":
                continue
            parts.append(f"#{p + 1}" if isinstance(p, int) else FIELD_LABELS.get(str(p), str(p).replace("_", " ")))
        field = " ".join(parts)
        msg = err.get("msg", "is invalid").replace("Value error, ", "").replace("String should", "should")
        problems.append(f"{field} {msg}" if field else msg)
    return JSONResponse(status_code=422, content={"detail": "Please check: " + "; ".join(problems), "errors": problems})


# --------------------------------------------------------------------------- models

class Strict(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="ignore")


def _phone(value: str) -> str:
    digits = sum(ch.isdigit() for ch in value)
    if digits < 7 or digits > 15:
        raise ValueError("enter a valid phone number")
    return value


def _email(value: str) -> str:
    if value and not rules.EMAIL_RE.match(value):
        raise ValueError("enter a valid email address")
    return value


class OrderIn(Strict):
    item_type: Literal["animal", "agro"]
    item_id: str = Field(min_length=3, max_length=20)
    quantity: int = Field(1, ge=1, le=500)
    fulfillment: Literal["live", "processed"] | None = None
    order_type: Literal["standard", "hold"] = "standard"
    delivery_zone: str
    delivery_date: date
    delivery_slot: str
    customer_name: str = Field(min_length=2, max_length=80)
    customer_phone: str = Field(min_length=7, max_length=24)
    customer_address: str = Field("", max_length=200)
    notes: str = Field("", max_length=300)
    channel: Literal["Storefront", "Reception Kiosk"] = "Storefront"

    check_phone = field_validator("customer_phone")(_phone)


class StatusIn(Strict):
    status: str


class ParticipantIn(Strict):
    name: str = Field(min_length=2, max_length=80)
    # A delivery needs an address; someone collecting at the front desk leaves it blank.
    fulfilment: Literal["delivery", "pickup"] = "delivery"
    address: str = Field("", max_length=200)
    lga: str = Field("", max_length=40)
    remark: str = Field("", max_length=120)
    amount_ngn: int | None = Field(None, ge=1)  # custom splits only: this person's share in naira

    @model_validator(mode="before")
    @classmethod
    def legacy_gift_note(cls, data):
        # Older clients sent the remark as "gift_note".
        if isinstance(data, dict) and "remark" not in data and "gift_note" in data:
            data = {**data, "remark": data["gift_note"]}
        return data


class OrganiserIn(Strict):
    name: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=7, max_length=24)
    email: str = Field("", max_length=120)
    save_account: bool = False

    check_phone = field_validator("phone")(_phone)
    check_email = field_validator("email")(_email)


class GroupBuyIn(Strict):
    animal_id: str
    shares: int = Field(ge=1, le=10)
    participants: list[ParticipantIn]
    organiser: OrganiserIn | None = None
    split_mode: Literal["equal", "custom"] = "equal"
    open_ngn: int = Field(0, ge=0)  # custom splits: naira left open for others to join from the link


class JoinSplitIn(Strict):
    name: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=7, max_length=24)
    amount_ngn: int = Field(ge=1)
    fulfilment: Literal["delivery", "pickup"] = "delivery"
    address: str = Field("", max_length=200)
    lga: str = Field("", max_length=40)

    check_phone = field_validator("phone")(_phone)


class AiBookingIn(Strict):
    stud_id: str
    breeder_name: str = Field(min_length=2, max_length=100)
    phone: str = Field(min_length=7, max_length=24)
    female_count: int = Field(ge=1, le=500)
    preferred_date: date
    farm_location: str = Field("", max_length=120)
    notes: str = Field("", max_length=300)

    check_phone = field_validator("phone")(_phone)


class WholesaleLineIn(Strict):
    product_id: str
    units: int = Field(ge=10, le=10000)


class WholesaleIn(Strict):
    business_name: str = Field(min_length=2, max_length=100)
    contact_name: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=7, max_length=24)
    email: str = Field("", max_length=120)
    delivery_zone: str
    delivery_address: str = Field("", max_length=200)
    frequency: Literal["One-off", "Weekly", "Bi-weekly", "Monthly"] = "Monthly"
    lines: list[WholesaleLineIn] = Field(min_length=1, max_length=12)
    notes: str = Field("", max_length=300)

    check_phone = field_validator("phone")(_phone)


class MaternityPatch(Strict):
    action: Literal["advance"] = "advance"


class StockPatch(Strict):
    delta: int = Field(ge=-1000, le=1000)
    reason: str = Field("", max_length=120)

    @field_validator("delta")
    @classmethod
    def non_zero(cls, v: int) -> int:
        if v == 0:
            raise ValueError("delta must not be zero")
        return v


class RaisePlanIn(Strict):
    starter_id: str
    months: int
    plan_id: str
    customer_name: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=7, max_length=24)
    email: str = Field("", max_length=120)
    notes: str = Field("", max_length=300)
    channel: Literal["Storefront", "Reception Kiosk"] = "Storefront"

    check_phone = field_validator("phone")(_phone)
    check_email = field_validator("email")(_email)


class SportBookingIn(Strict):
    booking_type: Literal["entry", "spectator", "gym"]
    event_id: str = ""
    ram_name: str = Field("", max_length=60)
    ram_weight_kg: float = Field(0, ge=0, le=200)
    name: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=7, max_length=24)
    seats: int = Field(0, ge=0, le=20)
    seat_tier: str = ""
    session_type: str = ""
    session_date: date | None = None
    session_slot: str = ""
    notes: str = Field("", max_length=300)
    # Optional fight-week package (fight entries only): hospitality services for this ram.
    package_services: list[str] = Field(default_factory=list, max_length=10)
    package_nights: int = Field(0, ge=0, le=14)
    package_handlers: int = Field(0, ge=0, le=10)

    check_phone = field_validator("phone")(_phone)


class SharePaymentIn(Strict):
    share: int = Field(ge=1, le=10)
    method: Literal["card", "transfer", "ussd"]


class ChallengeIn(Strict):
    contender_id: str
    challenger_ram: str = Field(min_length=2, max_length=60)
    challenger_owner: str = Field(min_length=2, max_length=80)
    challenger_weight_kg: float = Field(ge=30, le=200)
    proposed_date: date
    phone: str = Field(min_length=7, max_length=24)
    notes: str = Field("", max_length=300)

    check_phone = field_validator("phone")(_phone)


class HospitalityIn(Strict):
    team_name: str = Field(min_length=2, max_length=80)
    country: str
    contact_name: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=7, max_length=24)
    email: str = Field("", max_length=120)
    arrival_date: date
    nights: int = Field(ge=1, le=21)
    rams: int = Field(ge=1, le=30)
    handlers: int = Field(0, ge=0, le=30)
    services: list[str] = Field(min_length=1, max_length=10)
    notes: str = Field("", max_length=300)

    check_phone = field_validator("phone")(_phone)
    check_email = field_validator("email")(_email)


class ReportIn(Strict):
    role: str
    title: str = Field(min_length=4, max_length=100)
    summary: str = Field(min_length=10, max_length=1500)
    shift: str
    flag: str = "On track"


class ReportPatch(Strict):
    reviewed: bool = True
    reviewer: str


class CampaignIn(Strict):
    channel: Literal["Email", "WhatsApp"]
    audience: str
    subject: str = Field("", max_length=100)
    message: str = Field(min_length=10, max_length=600)
    offer: str = Field("", max_length=120)


# ----------------------------------------------------------------- read helpers

def fetch_all(conn, table: str, order: str = "created_at DESC, id DESC"):
    return db.rows_to_dicts(conn.execute(f"SELECT * FROM {table} ORDER BY {order}"))


def fetch_animals(conn):
    return fetch_all(conn, "animals", "sort_order")


def fetch_products(conn):
    return fetch_all(conn, "agro_products", "sort_order")


def fetch_studs(conn):
    return fetch_all(conn, "studs", "sort_order")


def fetch_maternity(conn):
    return fetch_all(conn, "maternity", "sort_order")


def fetch_staff(conn):
    return fetch_all(conn, "staff_roles", "sort_order")


def fetch_orders(conn):
    return fetch_all(conn, "orders")


def fetch_group_buys(conn):
    return fetch_all(conn, "group_buys")


def fetch_ai_bookings(conn):
    return fetch_all(conn, "ai_bookings")


def fetch_wholesale(conn):
    return fetch_all(conn, "wholesale_inquiries")


def fetch_movements(conn, limit: int = 30):
    rows = conn.execute(
        """SELECT m.*, p.name AS product_name FROM stock_movements m
           JOIN agro_products p ON p.id = m.product_id ORDER BY m.created_at DESC, m.id DESC LIMIT ?""", [limit])
    return db.rows_to_dicts(rows)


def one(conn, sql: str, params, not_found: str) -> dict:
    row = db.row_to_dict(conn.execute(sql, params).fetchone())
    if row is None:
        raise HTTPException(status_code=404, detail=not_found)
    return row


def compute_crm(conn) -> dict:
    meta = db.get_meta(conn)
    asc = "id ASC"
    rows = rules.aggregate_crm(meta, {
        "crm_customers": fetch_all(conn, "crm_customers", asc), "orders": fetch_all(conn, "orders", asc),
        "group_buys": fetch_all(conn, "group_buys", asc), "raise_plans": fetch_all(conn, "raise_plans", asc),
        "sport_bookings": fetch_all(conn, "sport_bookings", asc), "hospitality": fetch_all(conn, "hospitality_bookings", asc),
        "ai_bookings": fetch_all(conn, "ai_bookings", asc), "challenges": fetch_all(conn, "challenges", asc),
    })
    return {"customers": rows, "campaigns": fetch_all(conn, "crm_campaigns"), "summary": rules.crm_summary(rows)}


def compute_metrics(conn) -> dict:
    meta = db.get_meta(conn)
    orders = fetch_orders(conn)
    today = db.lagos_today()

    counted = [o for o in orders if o["status"] != "Cancelled"]
    by_channel: dict[str, int] = {}
    for o in counted:
        by_channel[o["channel"]] = by_channel.get(o["channel"], 0) + o["total_ngn"]

    salt = conn.execute("SELECT price_ngn, unit_cost_ngn FROM agro_products WHERE id = 'AGR-001'").fetchone()
    margin = round((salt["price_ngn"] - salt["unit_cost_ngn"]) / salt["price_ngn"] * 100) if salt else 0
    status_counts = {r["status"]: r["n"] for r in conn.execute("SELECT status, COUNT(*) AS n FROM animals GROUP BY status")}
    count = lambda sql: conn.execute(sql).fetchone()[0]  # noqa: E731

    return {
        "herd": meta.get("herd", {}),
        "fleet": meta.get("fleet", []),
        "revenue_ngn": sum(o["total_ngn"] for o in counted),
        "revenue_today_ngn": sum(o["total_ngn"] for o in counted if db.lagos_date(o["created_at"]) == today),
        "revenue_by_channel": by_channel,
        "orders_count": len(orders),
        "orders_pending": sum(1 for o in orders if o["status"] == "Pending"),
        "holds_active": sum(1 for o in orders if o.get("order_type") == "hold" and o["status"] != "Completed"),
        "group_buys_count": count("SELECT COUNT(*) FROM group_buys"),
        "ai_bookings_count": count("SELECT COUNT(*) FROM ai_bookings"),
        "wholesale_count": count("SELECT COUNT(*) FROM wholesale_inquiries"),
        "raise_plans_count": count("SELECT COUNT(*) FROM raise_plans"),
        "raise_active": count("SELECT COUNT(*) FROM raise_plans WHERE status != 'Completed'"),
        "sport_bookings_count": count("SELECT COUNT(*) FROM sport_bookings"),
        "challenges_count": count("SELECT COUNT(*) FROM challenges"),
        "hospitality_count": count("SELECT COUNT(*) FROM hospitality_bookings"),
        "reports_unreviewed": count("SELECT COUNT(*) FROM staff_reports WHERE reviewed = 0"),
        "animals_available": status_counts.get("Available", 0),
        "animals_reserved": status_counts.get("Reserved", 0),
        "salt_lick_margin_pct": margin,
        "agro_stock_value_ngn": count("SELECT COALESCE(SUM(stock * price_ngn), 0) FROM agro_products"),
    }


def zone_lookup(meta: dict, zone_id: str) -> dict:
    for zone in meta.get("delivery_zones", []):
        if zone["id"] == zone_id:
            return zone
    raise HTTPException(status_code=422, detail=f"Unknown delivery zone '{zone_id}'.")


def status_flow(conn, kind: str) -> list[str]:
    return db.get_meta(conn).get("status_flows", {}).get(kind, [])


def set_ref(conn, table: str, row_id: int, ref: str) -> dict:
    conn.execute(f"UPDATE {table} SET ref = ? WHERE id = ?", [ref, row_id])
    return db.row_to_dict(conn.execute(f"SELECT * FROM {table} WHERE id = ?", [row_id]).fetchone())


def insert(conn, table: str, values: dict) -> int:
    names = ", ".join(values)
    marks = ", ".join("?" for _ in values)
    cur = conn.execute(f"INSERT INTO {table} ({names}) VALUES ({marks})", list(values.values()))
    return cur.lastrowid


def upsert_account(conn, name: str, phone: str, email: str, ts: str) -> None:
    """Share-a-Ram 'save my details': create or upgrade the organiser's CRM record."""
    key = rules.phone_key(phone)
    for row in conn.execute("SELECT id, phone, email FROM crm_customers ORDER BY id"):
        if key and rules.phone_key(row["phone"]) == key:
            conn.execute("UPDATE crm_customers SET has_account = 1, email = CASE WHEN ? != '' THEN ? ELSE email END, "
                         "last_activity = ?, updated_at = ? WHERE id = ?", [email, email, ts, ts, row["id"]])
            return
    insert(conn, "crm_customers", {"name": name, "email": email, "phone": phone, "source": "Share-a-Ram account",
                                   "lifetime_spend_ngn": 0, "orders_hist": 0, "has_account": 1, "last_activity": ts,
                                   "created_at": ts, "updated_at": ts})


def roles_by_id(meta: dict) -> dict:
    return {r["id"]: r for r in meta.get("command_roles", [])}


# ------------------------------------------------------------------------ routes

@app.get("/api/health")
def health():
    with db.session() as conn:
        animals = conn.execute("SELECT COUNT(*) FROM animals").fetchone()[0]
        orders = conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
        version = db.get_meta(conn).get("seed_version")
    return {"status": "ok", "service": "suprema-api", "version": app.version, "dataset": version, "database": db.DB_PATH.name,
            "time": db.now_iso(), "counts": {"animals": animals, "orders": orders}}


@app.get("/api/bootstrap")
def bootstrap():
    with db.session() as conn:
        return {
            "meta": db.get_meta(conn),
            "animals": fetch_animals(conn),
            "agro_products": fetch_products(conn),
            "studs": fetch_studs(conn),
            "maternity": fetch_maternity(conn),
            "staff_roles": fetch_staff(conn),
            "metrics": compute_metrics(conn),
        }


@app.get("/api/dashboard")
def dashboard():
    with db.session() as conn:
        return {
            "animals": fetch_animals(conn),
            "agro_products": fetch_products(conn),
            "studs": fetch_studs(conn),
            "maternity": fetch_maternity(conn),
            "orders": fetch_orders(conn),
            "group_buys": fetch_group_buys(conn),
            "ai_bookings": fetch_ai_bookings(conn),
            "wholesale": fetch_wholesale(conn),
            "stock_movements": fetch_movements(conn),
            "raise_plans": fetch_all(conn, "raise_plans"),
            "sport_bookings": fetch_all(conn, "sport_bookings"),
            "challenges": fetch_all(conn, "challenges"),
            "hospitality": fetch_all(conn, "hospitality_bookings"),
            "reports": fetch_all(conn, "staff_reports"),
            "crm_customers": fetch_all(conn, "crm_customers"),
            "crm_campaigns": fetch_all(conn, "crm_campaigns"),
            "crm": compute_crm(conn),
            "metrics": compute_metrics(conn),
            "server_time": db.now_iso(),
        }


@app.get("/api/orders")
def list_orders():
    with db.session() as conn:
        return {"orders": fetch_orders(conn)}


@app.post("/api/orders", status_code=201)
def create_order(body: OrderIn):
    today = db.lagos_today()
    if body.delivery_date < today:
        raise HTTPException(status_code=422, detail="Delivery date cannot be in the past.")
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        hold = meta.get("reserve_hold", {})
        if body.order_type == "hold":
            if body.item_type != "animal":
                raise HTTPException(status_code=422, detail="Reserve & Hold is for animals only.")
            days = (body.delivery_date - today).days
            if not hold.get("min_days", 1) <= days <= hold.get("max_days", 50):
                raise HTTPException(status_code=422, detail=f"Choose a slaughter / pickup deadline between {hold.get('min_days', 1)} and {hold.get('max_days', 50)} days from today.")
        if body.delivery_slot not in meta.get("delivery_slots", []):
            raise HTTPException(status_code=422, detail="Please choose one of the listed delivery windows.")
        zone = zone_lookup(meta, body.delivery_zone)
        if zone["id"] != "collect" and len(body.customer_address) < 5:
            raise HTTPException(status_code=422, detail="Please enter a Lagos delivery address.")

        processing_fee, discount_pct = 0, 0
        if body.item_type == "animal":
            if body.quantity != 1:
                raise HTTPException(status_code=422, detail="Each animal is unique: quantity must be 1.")
            animal = one(conn, "SELECT * FROM animals WHERE id = ?", [body.item_id], f"Animal {body.item_id} not found.")
            if animal["status"] != "Available":
                raise HTTPException(status_code=409, detail=f"{animal['id']} {animal['name']} has just been reserved. Please choose another animal.")
            quantity, unit_price, list_price, item_name = 1, animal["price_ngn"], animal["price_ngn"], animal["name"]
            fulfillment = body.fulfillment or "live"
            if fulfillment == "processed":
                processing_fee = int(meta.get("processing_fee_ngn", 15000))
        else:
            product = one(conn, "SELECT * FROM agro_products WHERE id = ?", [body.item_id], f"Product {body.item_id} not found.")
            if product["stock"] < body.quantity:
                raise HTTPException(status_code=409, detail=f"Only {product['stock']} × {product['name']} left in stock.")
            discount_pct = rules.volume_pct(meta, body.quantity)
            quantity, list_price, item_name, fulfillment = body.quantity, product["price_ngn"], product["name"], None
            unit_price = rules.volume_price(list_price, discount_pct)

        total = unit_price * quantity + processing_fee + zone["fee_ngn"]
        deposit = rules.deposit_for(meta, total) if body.order_type == "hold" else 0
        ts = db.now_iso()
        order_id = insert(conn, "orders", {
            "item_type": body.item_type, "item_id": body.item_id, "item_name": item_name, "quantity": quantity,
            "unit_price_ngn": unit_price, "fulfillment": fulfillment, "processing_fee_ngn": processing_fee,
            "delivery_zone": zone["id"], "delivery_zone_name": zone["name"], "delivery_fee_ngn": zone["fee_ngn"],
            "delivery_date": body.delivery_date.isoformat(), "delivery_slot": body.delivery_slot,
            "customer_name": body.customer_name, "customer_phone": body.customer_phone,
            "customer_address": body.customer_address or ("Collect at front desk" if zone["id"] == "collect" else ""),
            "notes": body.notes, "channel": body.channel, "total_ngn": total, "status": "Pending",
            "order_type": body.order_type, "deposit_ngn": deposit, "discount_pct": discount_pct,
            "list_unit_price_ngn": list_price, "created_at": ts, "updated_at": ts,
        })
        ref = f"ORD-{1000 + order_id}"
        order = set_ref(conn, "orders", order_id, ref)

        if body.item_type == "animal":
            conn.execute("UPDATE animals SET status = 'Reserved', reserved_by = ? WHERE id = ?", [ref, body.item_id])
        else:
            conn.execute("UPDATE agro_products SET stock = stock - ? WHERE id = ?", [quantity, body.item_id])
            stock_after = conn.execute("SELECT stock FROM agro_products WHERE id = ?", [body.item_id]).fetchone()[0]
            conn.execute("INSERT INTO stock_movements (product_id, delta, reason, stock_after, created_at) VALUES (?,?,?,?,?)",
                         [body.item_id, -quantity, f"{body.channel} sale · {ref}", stock_after, ts])
        return {"order": order, "metrics": compute_metrics(conn)}


def _sync_animal_lifecycle(conn, animal_id: str, holder_ref: str, status: str) -> None:
    """A completed order or split marks its animal Sold; reopening it restores Reserved."""
    conn.execute("UPDATE animals SET status = ? WHERE id = ? AND reserved_by = ?",
                 ["Sold" if status == "Completed" else "Reserved", animal_id, holder_ref])


def _set_status(table: str, kind: str, record_id: int, body: StatusIn, label: str):
    with db.transaction() as conn:
        flow = status_flow(conn, kind)
        if body.status not in flow:
            raise HTTPException(status_code=422, detail=f"Status must be one of: {', '.join(flow)}.")
        record = one(conn, f"SELECT * FROM {table} WHERE id = ?", [record_id], f"{label} {record_id} not found.")
        conn.execute(f"UPDATE {table} SET status = ?, updated_at = ? WHERE id = ?", [body.status, db.now_iso(), record_id])
        if table == "orders" and record["item_type"] == "animal":
            _sync_animal_lifecycle(conn, record["item_id"], record["ref"], body.status)
        elif table == "group_buys":
            _sync_animal_lifecycle(conn, record["animal_id"], record["code"], body.status)
        return {"record": db.row_to_dict(conn.execute(f"SELECT * FROM {table} WHERE id = ?", [record_id]).fetchone()),
                "metrics": compute_metrics(conn)}


@app.patch("/api/orders/{order_id}")
def update_order(order_id: int, body: StatusIn):
    result = _set_status("orders", "orders", order_id, body, "Order")
    return {"order": result["record"], "metrics": result["metrics"]}


@app.get("/api/group-buys")
def list_group_buys():
    with db.session() as conn:
        return {"group_buys": fetch_group_buys(conn)}


def group_rules(meta: dict) -> dict:
    """Share-a-Ram limits; databases seeded before custom shares fall back to the same defaults as app.js."""
    g = meta.get("group_buy", {})
    return {"lo": g.get("min_shares", 2), "hi": g.get("max_shares", 10),
            "min_pct": g.get("min_share_pct", 10), "open_hours": g.get("open_hours", 48)}


def check_handover(meta: dict, who: str, fulfilment: str, address: str, lga: str) -> None:
    if fulfilment == "delivery" and len(address) < 3:
        raise HTTPException(status_code=422, detail=f"{who}: please enter a Lagos address, or choose pickup.")
    if lga and rules.lga_zone(meta, lga) is None:
        raise HTTPException(status_code=422, detail=f"{who}: choose a Lagos LGA from the list.")


@app.post("/api/group-buys", status_code=201)
def create_group_buy(body: GroupBuyIn):
    if len(body.participants) != body.shares:
        raise HTTPException(status_code=422, detail=f"Please add exactly {body.shares} participants.")
    custom = body.split_mode == "custom"
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        lim = group_rules(meta)
        if not custom and not lim["lo"] <= body.shares <= lim["hi"]:
            raise HTTPException(status_code=422, detail=f"Please check: Shares should be between {lim['lo']} and {lim['hi']}")
        if not custom and body.open_ngn:
            raise HTTPException(status_code=422, detail="Only a custom split can leave part of the animal open.")
        for i, p in enumerate(body.participants):
            check_handover(meta, f"Participant {i + 1}", p.fulfilment, p.address, p.lga)
        animal = one(conn, "SELECT * FROM animals WHERE id = ?", [body.animal_id], f"Animal {body.animal_id} not found.")
        if animal["status"] != "Available":
            raise HTTPException(status_code=409, detail=f"{animal['id']} {animal['name']} is no longer available for a split.")
        dressing = meta.get("dressing_pct", {}).get(animal["category"], 0.48)
        price = animal["price_ngn"]
        meat_total = rules.round1(animal["weight_kg"] * dressing)
        if custom:
            amounts = [p.amount_ngn or 0 for p in body.participants]
            problem = rules.custom_split_problem(price, amounts, body.open_ngn, lim["min_pct"], lim["hi"])
            if problem:
                raise HTTPException(status_code=422, detail=problem)
            per_person, organiser_share, meat_share = 0, amounts[0], 0
            meats = [rules.share_meat_kg(meat_total, a, price) for a in amounts]
        else:
            per_person, organiser_share = rules.split_shares(price, body.shares)
            meat_share = rules.round1(animal["weight_kg"] * dressing / body.shares)
            amounts = [organiser_share] + [per_person] * (body.shares - 1)
            meats = [meat_share] * body.shares
        people = [{"name": p.name, "fulfilment": p.fulfilment,
                   "address": p.address if p.fulfilment == "delivery" else "",
                   "lga": p.lga if p.fulfilment == "delivery" else "", "remark": p.remark,
                   "amount_ngn": amounts[i], "meat_kg": meats[i]} for i, p in enumerate(body.participants)]

        code = ""
        for _ in range(20):
            code = "SUP-" + "".join(secrets.choice(SPLIT_ALPHABET) for _ in range(4))
            if not conn.execute("SELECT 1 FROM group_buys WHERE code = ?", [code]).fetchone():
                break
        ts = db.now_iso()
        org = body.organiser
        open_until = db.iso(db.utc_now() + timedelta(hours=lim["open_hours"])) if body.open_ngn else ""
        gb_id = insert(conn, "group_buys", {
            "code": code, "animal_id": animal["id"], "animal_name": animal["name"], "shares": body.shares,
            "total_ngn": price, "per_person_ngn": per_person, "organiser_share_ngn": organiser_share,
            "meat_share_kg": meat_share, "meat_total_kg": meat_total, "split_mode": body.split_mode,
            "open_ngn": body.open_ngn, "open_until": open_until,
            "participants": db.dumps(people), "status": "Pending",
            "organiser_name": org.name if org else body.participants[0].name, "organiser_phone": org.phone if org else "",
            "organiser_email": org.email if org else "", "created_at": ts, "updated_at": ts,
        })
        if org and org.save_account:
            upsert_account(conn, org.name, org.phone, org.email, ts)
        conn.execute("UPDATE animals SET status = 'Reserved', reserved_by = ? WHERE id = ?", [code, animal["id"]])
        group_buy = db.row_to_dict(conn.execute("SELECT * FROM group_buys WHERE id = ?", [gb_id]).fetchone())
        return {"group_buy": group_buy, "share_url": f"{PUBLIC_SITE}#/split/{code}",
                "account_saved": bool(org and org.save_account), "metrics": compute_metrics(conn)}


@app.patch("/api/group-buys/{group_buy_id}")
def update_group_buy(group_buy_id: int, body: StatusIn):
    result = _set_status("group_buys", "group_buys", group_buy_id, body, "Group-buy")
    return {"group_buy": result["record"], "metrics": result["metrics"]}


@app.post("/api/group-buys/{code}/join", status_code=201)
def join_group_buy(code: str, body: JoinSplitIn):
    """Someone with the shared link takes part of a split's open part. They pay right after (demo)."""
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        lim = group_rules(meta)
        check_handover(meta, "Your details", body.fulfilment, body.address, body.lga)
        gb = one(conn, "SELECT * FROM group_buys WHERE code = ?", [code.upper()], f"Split {code} not found.")
        left = rules.open_left_ngn(gb)
        if not gb["open_ngn"] or left <= 0:
            raise HTTPException(status_code=409, detail="This split has no open part left to join.")
        if gb["status"] != "Pending" or (gb["open_until"] and db.now_iso() > gb["open_until"]):
            raise HTTPException(status_code=409, detail="This split has closed to new people.")
        people = gb["participants"]
        problem = rules.join_problem(left, body.amount_ngn, rules.min_share_ngn(gb["total_ngn"], lim["min_pct"]),
                                     len(people), lim["hi"])
        if problem:
            raise HTTPException(status_code=409 if len(people) >= lim["hi"] else 422, detail=problem)
        ts = db.now_iso()
        delivery = body.fulfilment == "delivery"
        people.append({"name": body.name, "fulfilment": body.fulfilment, "address": body.address if delivery else "",
                       "lga": body.lga if delivery else "", "remark": "", "amount_ngn": body.amount_ngn,
                       "meat_kg": rules.share_meat_kg(gb["meat_total_kg"], body.amount_ngn, gb["total_ngn"]),
                       "joined": True, "joined_at": ts, "phone": body.phone})
        conn.execute("UPDATE group_buys SET participants = ?, shares = ?, updated_at = ? WHERE id = ?",
                     [db.dumps(people), len(people), ts, gb["id"]])
        group_buy = one(conn, "SELECT * FROM group_buys WHERE id = ?", [gb["id"]], "Split not found.")
        return {"group_buy": group_buy, "share": len(people), "metrics": compute_metrics(conn)}


@app.post("/api/group-buys/{code}/pay")
def pay_group_share(code: str, body: SharePaymentIn):
    """Demo payment for one share of a split (no money moves): marks that person as paid."""
    with db.transaction() as conn:
        gb = one(conn, "SELECT * FROM group_buys WHERE code = ?", [code.upper()], f"Split {code} not found.")
        people = gb["participants"]
        if body.share > len(people):
            raise HTTPException(status_code=422, detail=f"This split has {len(people)} shares.")
        person = people[body.share - 1]
        if person.get("paid"):
            raise HTTPException(status_code=409, detail=f"{person['name']}'s share is already paid.")
        amount = rules.share_amount_ngn(gb, body.share)
        ts = db.now_iso()
        ref = f"PAY-{gb['code'][4:]}-{body.share}"
        person.update(paid=True, paid_at=ts, pay_ref=ref, pay_method=body.method, paid_ngn=amount)
        conn.execute("UPDATE group_buys SET participants = ?, updated_at = ? WHERE id = ?", [db.dumps(people), ts, gb["id"]])
        group_buy = one(conn, "SELECT * FROM group_buys WHERE id = ?", [gb["id"]], "Split not found.")
        return {"group_buy": group_buy, "payment": {"ref": ref, "share": body.share, "amount_ngn": amount, "method": body.method,
                                                     "name": person["name"], "paid_at": ts},
                "metrics": compute_metrics(conn)}


@app.get("/api/ai-bookings")
def list_ai_bookings():
    with db.session() as conn:
        return {"ai_bookings": fetch_ai_bookings(conn)}


@app.post("/api/ai-bookings", status_code=201)
def create_ai_booking(body: AiBookingIn):
    if body.preferred_date < db.lagos_today():
        raise HTTPException(status_code=422, detail="Preferred date cannot be in the past.")
    with db.transaction() as conn:
        stud = one(conn, "SELECT * FROM studs WHERE id = ?", [body.stud_id], f"Stud {body.stud_id} not found.")
        if stud["booking_type"] == "session":
            if body.female_count > stud["straws_available"]:
                raise HTTPException(status_code=409, detail=f"Only {stud['straws_available']} straws are banked. Reduce the number of does or join the next collection.")
            conn.execute("UPDATE studs SET straws_available = straws_available - ? WHERE id = ?", [body.female_count, stud["id"]])
        else:
            conn.execute("UPDATE studs SET waitlist_count = waitlist_count + 1 WHERE id = ?", [stud["id"]])
        ts = db.now_iso()
        booking_id = insert(conn, "ai_bookings", {
            "stud_id": stud["id"], "stud_name": stud["name"], "booking_type": stud["booking_type"],
            "breeder_name": body.breeder_name, "phone": body.phone, "female_count": body.female_count,
            "preferred_date": body.preferred_date.isoformat(), "farm_location": body.farm_location, "notes": body.notes,
            "status": "Pending", "created_at": ts, "updated_at": ts,
        })
        booking = set_ref(conn, "ai_bookings", booking_id, f"AIB-{2040 + booking_id}")
        stud = db.row_to_dict(conn.execute("SELECT * FROM studs WHERE id = ?", [stud["id"]]).fetchone())
        return {"booking": booking, "stud": stud, "metrics": compute_metrics(conn)}


@app.patch("/api/ai-bookings/{booking_id}")
def update_ai_booking(booking_id: int, body: StatusIn):
    result = _set_status("ai_bookings", "ai_bookings", booking_id, body, "AI booking")
    return {"booking": result["record"], "metrics": result["metrics"]}


@app.get("/api/wholesale")
def list_wholesale():
    with db.session() as conn:
        return {"wholesale": fetch_wholesale(conn)}


@app.post("/api/wholesale", status_code=201)
def create_wholesale(body: WholesaleIn):
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        zone = zone_lookup(meta, body.delivery_zone)
        if zone["id"] != "collect" and len(body.delivery_address) < 5:
            raise HTTPException(status_code=422, detail="Please enter the farm's delivery address.")
        lines = []
        for line in body.lines:
            product = one(conn, "SELECT * FROM agro_products WHERE id = ?", [line.product_id], f"Product {line.product_id} not found.")
            unit_price = rules.volume_price(product["price_ngn"], rules.volume_pct(meta, line.units))
            lines.append({"product_id": product["id"], "name": product["name"], "units": line.units,
                          "unit_price_ngn": unit_price, "line_total_ngn": unit_price * line.units})
        items_total = sum(line["line_total_ngn"] for line in lines)
        ts = db.now_iso()
        inquiry_id = insert(conn, "wholesale_inquiries", {
            "business_name": body.business_name, "contact_name": body.contact_name, "phone": body.phone,
            "email": body.email, "delivery_zone": zone["id"], "delivery_address": "" if zone["id"] == "collect" else body.delivery_address,
            "frequency": body.frequency, "lines": db.dumps(lines),
            "items_total_ngn": items_total, "delivery_fee_ngn": zone["fee_ngn"], "est_monthly_ngn": items_total + zone["fee_ngn"],
            "notes": body.notes, "status": "Pending", "created_at": ts, "updated_at": ts,
        })
        inquiry = set_ref(conn, "wholesale_inquiries", inquiry_id, f"WHL-{3106 + inquiry_id}")
        return {"inquiry": inquiry, "metrics": compute_metrics(conn)}


@app.patch("/api/wholesale/{inquiry_id}")
def update_wholesale(inquiry_id: int, body: StatusIn):
    result = _set_status("wholesale_inquiries", "wholesale", inquiry_id, body, "Wholesale inquiry")
    return {"inquiry": result["record"], "metrics": result["metrics"]}


@app.patch("/api/maternity/{record_id}")
def advance_maternity(record_id: str, body: MaternityPatch | None = None):
    with db.transaction() as conn:
        stages = db.get_meta(conn).get("maternity_stages", [])
        record = one(conn, "SELECT * FROM maternity WHERE id = ? OR tag_id = ?", [record_id, record_id],
                     f"Maternity record {record_id} not found.")
        if record["stage_index"] >= len(stages) - 1:
            raise HTTPException(status_code=409, detail=f"{record['tag_id']} has already completed the maternity cycle.")
        next_index = record["stage_index"] + 1
        ts = db.now_iso()
        history = record["history"] + [{"stage": stages[next_index], "at": ts}]
        conn.execute("UPDATE maternity SET stage_index = ?, stage = ?, history = ?, updated_at = ? WHERE id = ?",
                     [next_index, stages[next_index], db.dumps(history), ts, record["id"]])
        updated = db.row_to_dict(conn.execute("SELECT * FROM maternity WHERE id = ?", [record["id"]]).fetchone())
        return {"record": updated, "metrics": compute_metrics(conn)}


@app.patch("/api/agro-stock/{product_id}")
def adjust_stock(product_id: str, body: StockPatch):
    with db.transaction() as conn:
        product = one(conn, "SELECT * FROM agro_products WHERE id = ?", [product_id], f"Product {product_id} not found.")
        new_stock = product["stock"] + body.delta
        if new_stock < 0:
            raise HTTPException(status_code=409, detail=f"Cannot remove {abs(body.delta)}: only {product['stock']} × {product['name']} in stock.")
        reason = body.reason or ("Front desk sale" if body.delta < 0 else "Restock received")
        ts = db.now_iso()
        conn.execute("UPDATE agro_products SET stock = ? WHERE id = ?", [new_stock, product_id])
        conn.execute("INSERT INTO stock_movements (product_id, delta, reason, stock_after, created_at) VALUES (?,?,?,?,?)",
                     [product_id, body.delta, reason, new_stock, ts])
        updated = db.row_to_dict(conn.execute("SELECT * FROM agro_products WHERE id = ?", [product_id]).fetchone())
        return {"product": updated, "movement": fetch_movements(conn, 1)[0], "metrics": compute_metrics(conn)}


# --------------------------------------------------------------- Buy & Raise

@app.get("/api/raise-plans")
def list_raise_plans():
    with db.session() as conn:
        return {"raise_plans": fetch_all(conn, "raise_plans")}


@app.post("/api/raise-plans", status_code=201)
def create_raise_plan(body: RaisePlanIn):
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        q = rules.raise_quote(meta, body.starter_id, body.plan_id, body.months)
        if q is None:
            raise HTTPException(status_code=422, detail="Choose a starter animal, a 6, 12, 18 or 24-month timeline and a care plan.")
        ts = db.now_iso()
        plan_id = insert(conn, "raise_plans", {
            "starter_id": q["starter"]["id"], "starter_name": q["starter"]["name"], "months": body.months,
            "plan_id": q["plan"]["id"], "plan_name": q["plan"]["name"], "monthly_fee_ngn": q["monthly_fee_ngn"],
            "starter_price_ngn": q["starter_price_ngn"], "paid_today_ngn": q["paid_today_ngn"], "total_ngn": q["total_ngn"],
            "start_weight_kg": q["start_weight_kg"], "projected_weight_kg": q["projected_weight_kg"],
            "target_date": rules.add_months(db.lagos_today(), body.months).isoformat(),
            "customer_name": body.customer_name, "phone": body.phone, "email": body.email, "notes": body.notes,
            "channel": body.channel, "status": "Pending", "created_at": ts, "updated_at": ts,
        })
        plan = set_ref(conn, "raise_plans", plan_id, f"RSP-{5000 + plan_id}")
        return {"raise_plan": plan, "metrics": compute_metrics(conn)}


@app.patch("/api/raise-plans/{plan_id}")
def update_raise_plan(plan_id: int, body: StatusIn):
    result = _set_status("raise_plans", "raise_plans", plan_id, body, "Buy & Raise plan")
    return {"raise_plan": result["record"], "metrics": result["metrics"]}


# ------------------------------------------------------- Sports & Arena

def event_lookup(meta: dict, event_id: str) -> dict:
    for event in meta.get("sports", {}).get("events", []):
        if event["id"] == event_id:
            return event
    raise HTTPException(status_code=422, detail="Please choose one of the listed arena events.")


@app.get("/api/sport-bookings")
def list_sport_bookings():
    with db.session() as conn:
        return {"sport_bookings": fetch_all(conn, "sport_bookings")}


@app.post("/api/sport-bookings", status_code=201)
def create_sport_booking(body: SportBookingIn):
    today = db.lagos_today()
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        sports = meta.get("sports", {})
        row = {"booking_type": body.booking_type, "name": body.name, "phone": body.phone, "notes": body.notes,
               "status": "Pending", "event_id": "", "event_name": "", "event_date": None, "weight_class": "",
               "ram_name": body.ram_name, "ram_weight_kg": body.ram_weight_kg, "seats": 0, "seat_tier": "",
               "session_type": "", "session_date": None, "session_slot": "", "amount_ngn": 0}
        if body.booking_type in ("entry", "spectator"):
            event = event_lookup(meta, body.event_id)
            if event["date"] < today.isoformat():
                raise HTTPException(status_code=422, detail=f"{event['name']} has already taken place.")
            row.update(event_id=event["id"], event_name=event["name"], event_date=event["date"])
            if body.booking_type == "entry":
                if len(body.ram_name) < 2:
                    raise HTTPException(status_code=422, detail="Please enter your ram's name.")
                cls = rules.weight_class_for(meta, body.ram_weight_kg)
                if cls is None:
                    raise HTTPException(status_code=422, detail="Arena fights start at 45kg. Enter your ram's weighed-in weight (45kg or more).")
                cap = event["classes"][cls["id"]]
                taken = cap["taken"] + conn.execute(
                    "SELECT COUNT(*) FROM sport_bookings WHERE booking_type = 'entry' AND event_id = ? AND weight_class = ?",
                    [event["id"], cls["id"]]).fetchone()[0]
                if taken >= cap["capacity"]:
                    raise HTTPException(status_code=409, detail=f"{cls['label']} ({cls['range']}) is full for {event['name']}. Try another event date.")
                row.update(weight_class=cls["id"], amount_ngn=event["entry_fee_ngn"])
                if body.package_services:
                    known = {s["id"] for s in sports.get("hospitality_services", [])}
                    unknown = [s for s in body.package_services if s not in known]
                    if unknown:
                        raise HTTPException(status_code=422, detail="Please choose package services from the list.")
                    if body.package_nights < 1:
                        raise HTTPException(status_code=422, detail="Choose at least 1 night for the fight-week package.")
                    handlers = body.package_handlers if "lodging" in body.package_services else 0
                    if "lodging" in body.package_services and handlers < 1:
                        raise HTTPException(status_code=422, detail="Handler accommodation needs at least 1 handler.")
                    quote = rules.hospitality_quote(meta, 1, handlers, body.package_nights, body.package_services)
                    row.update(package={"services": [l["service"] for l in quote["lines"]], "nights": body.package_nights,
                                        "handlers": handlers, "lines": quote["lines"]},
                               package_ngn=quote["est_total_ngn"], amount_ngn=event["entry_fee_ngn"] + quote["est_total_ngn"])
            else:
                tier = next((t for t in sports.get("seat_tiers", []) if t["id"] == body.seat_tier), None)
                if tier is None:
                    raise HTTPException(status_code=422, detail="Please choose a seat type.")
                if body.seats < 1:
                    raise HTTPException(status_code=422, detail="Please choose at least 1 seat.")
                cap = event["seats"][tier["id"]]
                sold = cap["sold"] + conn.execute(
                    "SELECT COALESCE(SUM(seats), 0) FROM sport_bookings WHERE booking_type = 'spectator' AND event_id = ? AND seat_tier = ?",
                    [event["id"], tier["id"]]).fetchone()[0]
                if sold + body.seats > cap["capacity"]:
                    raise HTTPException(status_code=409, detail=f"Only {max(0, cap['capacity'] - sold)} {tier['label'].lower()} seats left for {event['name']}.")
                row.update(ram_name="", ram_weight_kg=0, seats=body.seats, seat_tier=tier["id"], amount_ngn=tier["price_ngn"] * body.seats)
        else:
            session = next((s for s in sports.get("gym_sessions", []) if s["id"] == body.session_type), None)
            if session is None:
                raise HTTPException(status_code=422, detail="Please choose a gym session type.")
            if len(body.ram_name) < 2:
                raise HTTPException(status_code=422, detail="Please enter your ram's name.")
            if body.session_date is None or body.session_date < today:
                raise HTTPException(status_code=422, detail="Session date cannot be in the past.")
            if body.session_slot not in sports.get("gym_slots", []):
                raise HTTPException(status_code=422, detail="Please choose one of the listed gym times.")
            row.update(session_type=session["id"], session_date=body.session_date.isoformat(), session_slot=body.session_slot,
                       amount_ngn=session["price_ngn"])
        ts = db.now_iso()
        row.update(created_at=ts, updated_at=ts)
        if "package" in row:
            row["package"] = db.dumps(row["package"])
        booking_id = insert(conn, "sport_bookings", row)
        booking = set_ref(conn, "sport_bookings", booking_id, f"SPT-{6000 + booking_id}")
        return {"booking": booking, "metrics": compute_metrics(conn)}


@app.patch("/api/sport-bookings/{booking_id}")
def update_sport_booking(booking_id: int, body: StatusIn):
    result = _set_status("sport_bookings", "sport_bookings", booking_id, body, "Sports booking")
    return {"booking": result["record"], "metrics": result["metrics"]}


@app.get("/api/challenges")
def list_challenges():
    with db.session() as conn:
        return {"challenges": fetch_all(conn, "challenges")}


@app.post("/api/challenges", status_code=201)
def create_challenge(body: ChallengeIn):
    today = db.lagos_today()
    if not today + timedelta(days=1) <= body.proposed_date <= today + timedelta(days=180):
        raise HTTPException(status_code=422, detail="Propose a fight date between tomorrow and 6 months from now.")
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        contender = next((c for c in meta.get("sports", {}).get("contenders", []) if c["id"] == body.contender_id), None)
        if contender is None:
            raise HTTPException(status_code=404, detail=f"Contender {body.contender_id} not found.")
        classes = {c["id"]: c for c in meta["sports"]["weight_classes"]}
        mine = rules.weight_class_for(meta, body.challenger_weight_kg)
        theirs = classes[contender["class"]]
        if mine is None or mine["id"] != theirs["id"]:
            raise HTTPException(status_code=422, detail=f"{contender['name']} fights at {theirs['label']} ({theirs['range']}). Your ram must weigh in within that class.")
        ts = db.now_iso()
        challenge_id = insert(conn, "challenges", {
            "contender_id": contender["id"], "contender_name": contender["name"], "weight_class": theirs["id"],
            "challenger_ram": body.challenger_ram, "challenger_owner": body.challenger_owner,
            "challenger_weight_kg": body.challenger_weight_kg, "proposed_date": body.proposed_date.isoformat(),
            "phone": body.phone, "notes": body.notes, "status": "Pending", "created_at": ts, "updated_at": ts,
        })
        challenge = set_ref(conn, "challenges", challenge_id, f"CHL-{7000 + challenge_id}")
        return {"challenge": challenge, "metrics": compute_metrics(conn)}


@app.patch("/api/challenges/{challenge_id}")
def update_challenge(challenge_id: int, body: StatusIn):
    result = _set_status("challenges", "challenges", challenge_id, body, "Challenge")
    return {"challenge": result["record"], "metrics": result["metrics"]}


@app.get("/api/hospitality")
def list_hospitality():
    with db.session() as conn:
        return {"hospitality": fetch_all(conn, "hospitality_bookings")}


@app.post("/api/hospitality", status_code=201)
def create_hospitality(body: HospitalityIn):
    if body.arrival_date < db.lagos_today():
        raise HTTPException(status_code=422, detail="Arrival date cannot be in the past.")
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        sports = meta.get("sports", {})
        if body.country not in sports.get("countries", []):
            raise HTTPException(status_code=422, detail="Please choose the team's country.")
        known = {s["id"] for s in sports.get("hospitality_services", [])}
        services = [s for s in dict.fromkeys(body.services) if s in known]
        if not services:
            raise HTTPException(status_code=422, detail="Choose at least one service.")
        quote = rules.hospitality_quote(meta, body.rams, body.handlers, body.nights, services)
        if not quote["lines"]:
            raise HTTPException(status_code=422, detail="Add at least one handler for Handler Accommodation, or choose another service.")
        ts = db.now_iso()
        hsp_id = insert(conn, "hospitality_bookings", {
            "team_name": body.team_name, "country": body.country, "contact_name": body.contact_name, "phone": body.phone,
            "email": body.email, "arrival_date": body.arrival_date.isoformat(), "nights": body.nights, "rams": body.rams,
            "handlers": body.handlers, "services": db.dumps(services), "lines": db.dumps(quote["lines"]),
            "est_total_ngn": quote["est_total_ngn"], "notes": body.notes, "status": "Pending", "created_at": ts, "updated_at": ts,
        })
        booking = set_ref(conn, "hospitality_bookings", hsp_id, f"HSP-{8000 + hsp_id}")
        return {"booking": booking, "metrics": compute_metrics(conn)}


@app.patch("/api/hospitality/{booking_id}")
def update_hospitality(booking_id: int, body: StatusIn):
    result = _set_status("hospitality_bookings", "hospitality", booking_id, body, "Hospitality booking")
    return {"booking": result["record"], "metrics": result["metrics"]}


# ---------------------------------------------------------- staff reports

@app.get("/api/reports")
def list_reports(role: str | None = None):
    """All reports, or with ?role=<id> only the ones that role may read (its inbox)."""
    with db.session() as conn:
        reports = fetch_all(conn, "staff_reports")
        if role:
            reads = roles_by_id(db.get_meta(conn)).get(role, {}).get("reads", [])
            reports = [r for r in reports if r["role"] in reads]
        return {"reports": reports}


@app.post("/api/reports", status_code=201)
def create_report(body: ReportIn):
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        role = roles_by_id(meta).get(body.role)
        if role is None or not role.get("reports_to"):
            raise HTTPException(status_code=422, detail="Reports are submitted by staff roles (the Owner receives them).")
        options = meta.get("report_options", {})
        if body.shift not in options.get("shifts", []):
            raise HTTPException(status_code=422, detail="Please choose the shift this report covers.")
        if body.flag not in options.get("flags", []):
            raise HTTPException(status_code=422, detail="Please choose a status: On track, Needs attention or Urgent.")
        ts = db.now_iso()
        report_id = insert(conn, "staff_reports", {
            "role": role["id"], "author": role["holder"], "title": body.title, "summary": body.summary, "shift": body.shift,
            "flag": body.flag, "recipients": db.dumps(role["reports_to"]), "reviewed": 0, "reviewed_by": "",
            "reviewed_at": None, "created_at": ts, "updated_at": ts,
        })
        report = set_ref(conn, "staff_reports", report_id, f"RPT-{9000 + report_id}")
        return {"report": report, "metrics": compute_metrics(conn)}


@app.patch("/api/reports/{report_id}")
def review_report(report_id: int, body: ReportPatch):
    with db.transaction() as conn:
        roles = roles_by_id(db.get_meta(conn))
        report = one(conn, "SELECT * FROM staff_reports WHERE id = ?", [report_id], f"Report {report_id} not found.")
        reviewer = roles.get(body.reviewer)
        if reviewer is None or report["role"] not in reviewer.get("reads", []):
            raise HTTPException(status_code=403, detail="Only a manager above the author can review this report.")
        ts = db.now_iso()
        conn.execute("UPDATE staff_reports SET reviewed = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?",
                     [int(body.reviewed), reviewer["id"] if body.reviewed else "", ts if body.reviewed else None, ts, report_id])
        updated = db.row_to_dict(conn.execute("SELECT * FROM staff_reports WHERE id = ?", [report_id]).fetchone())
        return {"report": updated, "metrics": compute_metrics(conn)}


# --------------------------------------------------------------------- CRM

@app.get("/api/crm")
def crm():
    with db.session() as conn:
        return compute_crm(conn)


@app.post("/api/crm/campaign", status_code=201)
def create_campaign(body: CampaignIn):
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        audience = next((a for a in meta.get("campaign_audiences", []) if a["id"] == body.audience), None)
        if audience is None:
            raise HTTPException(status_code=422, detail="Choose who receives the offer.")
        if body.channel == "Email" and len(body.subject) < 3:
            raise HTTPException(status_code=422, detail="Please add an email subject line.")
        recipients = rules.campaign_recipients(compute_crm(conn)["customers"], audience["id"], body.channel)
        if not recipients:
            raise HTTPException(status_code=409, detail=f"No {audience['label'].lower()} have {'an email address' if body.channel == 'Email' else 'a phone number'} on file.")
        ts = db.now_iso()
        campaign_id = insert(conn, "crm_campaigns", {
            "channel": body.channel, "audience": audience["id"], "audience_label": audience["label"], "subject": body.subject,
            "message": body.message, "offer": body.offer, "recipients_count": len(recipients),
            "recipient_names": db.dumps([c["name"] for c in recipients]), "created_at": ts,
        })
        campaign = set_ref(conn, "crm_campaigns", campaign_id, f"CMP-{100 + campaign_id}")
        return {"campaign": campaign, "metrics": compute_metrics(conn)}


@app.post("/api/reset")
def reset_demo():
    """Restore the seeded dataset (used by the 'Reset Demo Data' control in Suprema Command)."""
    counts = seeder.seed(rebuild=False)
    return {"status": "reset", "counts": counts}


# Static web app: mounted last so every /api/* route above takes precedence.
app.mount("/", StaticFiles(directory=db.PUBLIC_DIR, html=True), name="public")


if __name__ == "__main__":
    import uvicorn

    parser = argparse.ArgumentParser(description="Run the Suprema API + web app.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--reload", action="store_true")
    args = parser.parse_args()
    if args.reload:
        uvicorn.run("main:app", host=args.host, port=args.port, reload=True, app_dir=str(Path(__file__).resolve().parent))
    else:
        uvicorn.run(app, host=args.host, port=args.port)
