"""Suprema Livestock & Genetics: FastAPI backend.

Serves the REST API under /api/* and the web app from ../public on the same origin.

    python main.py                       # http://127.0.0.1:8000
    python main.py --host 0.0.0.0        # expose to tablets/phones on the same Wi-Fi
"""
from __future__ import annotations

import argparse
import math
import secrets
import sys
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, field_validator

sys.path.insert(0, str(Path(__file__).resolve().parent))  # importable from any working directory
import database as db  # noqa: E402
import seed as seeder  # noqa: E402

LAGOS_TZ = timezone(timedelta(hours=1))
SPLIT_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not db.db_exists():
        counts = seeder.seed(rebuild=True)
        print(f"[suprema] Database was empty; seeded {db.DB_PATH.name}: {counts}")
    else:
        with db.session() as conn:
            db.init_schema(conn)  # adds any columns introduced since this database was created
    yield


app = FastAPI(
    title="Suprema Livestock & Genetics API",
    version="1.0.0",
    description="Orders, group-buy splits, AI stud bookings, wholesale restock and herd operations.",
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
    "quantity": "Quantity", "shares": "Shares", "delta": "Stock change", "email": "Email",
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


class OrderIn(Strict):
    item_type: Literal["animal", "agro"]
    item_id: str = Field(min_length=3, max_length=20)
    quantity: int = Field(1, ge=1, le=500)
    fulfillment: Literal["live", "processed"] | None = None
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
    address: str = Field(min_length=3, max_length=200)
    gift_note: str = Field("", max_length=120)


class GroupBuyIn(Strict):
    animal_id: str
    shares: Literal[2, 4, 6, 8]
    participants: list[ParticipantIn]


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
    frequency: Literal["Weekly", "Bi-weekly", "Monthly"] = "Monthly"
    lines: list[WholesaleLineIn] = Field(min_length=1, max_length=10)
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


# ----------------------------------------------------------------- read helpers

def fetch_animals(conn):
    return db.rows_to_dicts(conn.execute("SELECT * FROM animals ORDER BY sort_order"))


def fetch_products(conn):
    return db.rows_to_dicts(conn.execute("SELECT * FROM agro_products ORDER BY sort_order"))


def fetch_studs(conn):
    return db.rows_to_dicts(conn.execute("SELECT * FROM studs ORDER BY sort_order"))


def fetch_maternity(conn):
    return db.rows_to_dicts(conn.execute("SELECT * FROM maternity ORDER BY sort_order"))


def fetch_staff(conn):
    return db.rows_to_dicts(conn.execute("SELECT * FROM staff_roles ORDER BY sort_order"))


def fetch_orders(conn):
    return db.rows_to_dicts(conn.execute("SELECT * FROM orders ORDER BY created_at DESC, id DESC"))


def fetch_group_buys(conn):
    return db.rows_to_dicts(conn.execute("SELECT * FROM group_buys ORDER BY created_at DESC, id DESC"))


def fetch_ai_bookings(conn):
    return db.rows_to_dicts(conn.execute("SELECT * FROM ai_bookings ORDER BY created_at DESC, id DESC"))


def fetch_wholesale(conn):
    return db.rows_to_dicts(conn.execute("SELECT * FROM wholesale_inquiries ORDER BY created_at DESC, id DESC"))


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


def compute_metrics(conn) -> dict:
    meta = db.get_meta(conn)
    orders = fetch_orders(conn)
    today = datetime.now(LAGOS_TZ).date()

    def lagos_date(ts: str) -> date:
        return datetime.strptime(ts, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).astimezone(LAGOS_TZ).date()

    counted = [o for o in orders if o["status"] != "Cancelled"]
    by_channel: dict[str, int] = {}
    for o in counted:
        by_channel[o["channel"]] = by_channel.get(o["channel"], 0) + o["total_ngn"]

    salt = conn.execute("SELECT price_ngn, unit_cost_ngn FROM agro_products WHERE id = 'AGR-001'").fetchone()
    margin = round((salt["price_ngn"] - salt["unit_cost_ngn"]) / salt["price_ngn"] * 100) if salt else 0
    status_counts = {r["status"]: r["n"] for r in conn.execute("SELECT status, COUNT(*) AS n FROM animals GROUP BY status")}

    return {
        "herd": meta.get("herd", {}),
        "fleet": meta.get("fleet", []),
        "revenue_ngn": sum(o["total_ngn"] for o in counted),
        "revenue_today_ngn": sum(o["total_ngn"] for o in counted if lagos_date(o["created_at"]) == today),
        "revenue_by_channel": by_channel,
        "orders_count": len(orders),
        "orders_pending": sum(1 for o in orders if o["status"] == "Pending"),
        "group_buys_count": conn.execute("SELECT COUNT(*) FROM group_buys").fetchone()[0],
        "ai_bookings_count": conn.execute("SELECT COUNT(*) FROM ai_bookings").fetchone()[0],
        "wholesale_count": conn.execute("SELECT COUNT(*) FROM wholesale_inquiries").fetchone()[0],
        "animals_available": status_counts.get("Available", 0),
        "animals_reserved": status_counts.get("Reserved", 0),
        "salt_lick_margin_pct": margin,
        "agro_stock_value_ngn": conn.execute("SELECT COALESCE(SUM(stock * price_ngn), 0) FROM agro_products").fetchone()[0],
    }


def zone_lookup(meta: dict, zone_id: str) -> dict:
    for zone in meta.get("delivery_zones", []):
        if zone["id"] == zone_id:
            return zone
    raise HTTPException(status_code=422, detail=f"Unknown delivery zone '{zone_id}'.")


def status_flow(conn, kind: str) -> list[str]:
    return db.get_meta(conn).get("status_flows", {}).get(kind, [])


# ------------------------------------------------------------------------ routes

@app.get("/api/health")
def health():
    with db.session() as conn:
        animals = conn.execute("SELECT COUNT(*) FROM animals").fetchone()[0]
        orders = conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
    return {"status": "ok", "service": "suprema-api", "version": app.version, "database": db.DB_PATH.name,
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
            "metrics": compute_metrics(conn),
            "server_time": db.now_iso(),
        }


@app.get("/api/orders")
def list_orders():
    with db.session() as conn:
        return {"orders": fetch_orders(conn)}


@app.post("/api/orders", status_code=201)
def create_order(body: OrderIn):
    if body.delivery_date < datetime.now(LAGOS_TZ).date():
        raise HTTPException(status_code=422, detail="Delivery date cannot be in the past.")
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        if body.delivery_slot not in meta.get("delivery_slots", []):
            raise HTTPException(status_code=422, detail="Please choose one of the listed delivery windows.")
        zone = zone_lookup(meta, body.delivery_zone)
        if zone["id"] != "collect" and len(body.customer_address) < 5:
            raise HTTPException(status_code=422, detail="Please enter a Lagos delivery address.")

        processing_fee = 0
        if body.item_type == "animal":
            if body.quantity != 1:
                raise HTTPException(status_code=422, detail="Each animal is unique: quantity must be 1.")
            animal = one(conn, "SELECT * FROM animals WHERE id = ?", [body.item_id], f"Animal {body.item_id} not found.")
            if animal["status"] != "Available":
                raise HTTPException(status_code=409, detail=f"{animal['id']} {animal['name']} has just been reserved. Please choose another animal.")
            quantity, unit_price, item_name = 1, animal["price_ngn"], animal["name"]
            fulfillment = body.fulfillment or "live"
            if fulfillment == "processed":
                processing_fee = int(meta.get("processing_fee_ngn", 15000))
        else:
            product = one(conn, "SELECT * FROM agro_products WHERE id = ?", [body.item_id], f"Product {body.item_id} not found.")
            if product["stock"] < body.quantity:
                raise HTTPException(status_code=409, detail=f"Only {product['stock']} × {product['name']} left in stock.")
            quantity, unit_price, item_name, fulfillment = body.quantity, product["price_ngn"], product["name"], None

        total = unit_price * quantity + processing_fee + zone["fee_ngn"]
        ts = db.now_iso()
        cur = conn.execute(
            """INSERT INTO orders (item_type, item_id, item_name, quantity, unit_price_ngn, fulfillment, processing_fee_ngn,
                   delivery_zone, delivery_zone_name, delivery_fee_ngn, delivery_date, delivery_slot, customer_name,
                   customer_phone, customer_address, notes, channel, total_ngn, status, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'Pending', ?, ?)""",
            [body.item_type, body.item_id, item_name, quantity, unit_price, fulfillment, processing_fee, zone["id"],
             zone["name"], zone["fee_ngn"], body.delivery_date.isoformat(), body.delivery_slot, body.customer_name,
             body.customer_phone, body.customer_address or ("Collect at front desk" if zone["id"] == "collect" else ""),
             body.notes, body.channel, total, ts, ts])
        order_id = cur.lastrowid
        ref = f"ORD-{1000 + order_id}"
        conn.execute("UPDATE orders SET ref = ? WHERE id = ?", [ref, order_id])

        if body.item_type == "animal":
            conn.execute("UPDATE animals SET status = 'Reserved', reserved_by = ? WHERE id = ?", [ref, body.item_id])
        else:
            conn.execute("UPDATE agro_products SET stock = stock - ? WHERE id = ?", [quantity, body.item_id])
            stock_after = conn.execute("SELECT stock FROM agro_products WHERE id = ?", [body.item_id]).fetchone()[0]
            conn.execute("INSERT INTO stock_movements (product_id, delta, reason, stock_after, created_at) VALUES (?,?,?,?,?)",
                         [body.item_id, -quantity, f"{body.channel} sale · {ref}", stock_after, ts])

        order = db.row_to_dict(conn.execute("SELECT * FROM orders WHERE id = ?", [order_id]).fetchone())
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


@app.post("/api/group-buys", status_code=201)
def create_group_buy(body: GroupBuyIn):
    if len(body.participants) != body.shares:
        raise HTTPException(status_code=422, detail=f"Please add exactly {body.shares} participants.")
    with db.transaction() as conn:
        meta = db.get_meta(conn)
        animal = one(conn, "SELECT * FROM animals WHERE id = ?", [body.animal_id], f"Animal {body.animal_id} not found.")
        if animal["status"] != "Available":
            raise HTTPException(status_code=409, detail=f"{animal['id']} {animal['name']} is no longer available for a split.")
        dressing = meta.get("dressing_pct", {}).get(animal["category"], 0.48)
        per_person = math.ceil(animal["price_ngn"] / body.shares)
        meat_share = round(animal["weight_kg"] * dressing / body.shares, 1)

        code = ""
        for _ in range(20):
            code = "SUP-" + "".join(secrets.choice(SPLIT_ALPHABET) for _ in range(4))
            if not conn.execute("SELECT 1 FROM group_buys WHERE code = ?", [code]).fetchone():
                break
        ts = db.now_iso()
        participants = [p.model_dump() for p in body.participants]
        cur = conn.execute(
            """INSERT INTO group_buys (code, animal_id, animal_name, shares, total_ngn, per_person_ngn, meat_share_kg,
                   participants, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?, 'Pending', ?, ?)""",
            [code, animal["id"], animal["name"], body.shares, animal["price_ngn"], per_person, meat_share,
             db.dumps(participants), ts, ts])
        conn.execute("UPDATE animals SET status = 'Reserved', reserved_by = ? WHERE id = ?", [code, animal["id"]])
        group_buy = db.row_to_dict(conn.execute("SELECT * FROM group_buys WHERE id = ?", [cur.lastrowid]).fetchone())
        return {"group_buy": group_buy, "share_url": f"https://suprema.ng/split/{code}", "metrics": compute_metrics(conn)}


@app.patch("/api/group-buys/{group_buy_id}")
def update_group_buy(group_buy_id: int, body: StatusIn):
    result = _set_status("group_buys", "group_buys", group_buy_id, body, "Group-buy")
    return {"group_buy": result["record"], "metrics": result["metrics"]}


@app.get("/api/ai-bookings")
def list_ai_bookings():
    with db.session() as conn:
        return {"ai_bookings": fetch_ai_bookings(conn)}


@app.post("/api/ai-bookings", status_code=201)
def create_ai_booking(body: AiBookingIn):
    if body.preferred_date < datetime.now(LAGOS_TZ).date():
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
        cur = conn.execute(
            """INSERT INTO ai_bookings (stud_id, stud_name, booking_type, breeder_name, phone, female_count, preferred_date,
                   farm_location, notes, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?, 'Pending', ?, ?)""",
            [stud["id"], stud["name"], stud["booking_type"], body.breeder_name, body.phone, body.female_count,
             body.preferred_date.isoformat(), body.farm_location, body.notes, ts, ts])
        booking_id = cur.lastrowid
        conn.execute("UPDATE ai_bookings SET ref = ? WHERE id = ?", [f"AIB-{2040 + booking_id}", booking_id])
        booking = db.row_to_dict(conn.execute("SELECT * FROM ai_bookings WHERE id = ?", [booking_id]).fetchone())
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
        lines = []
        for line in body.lines:
            product = one(conn, "SELECT * FROM agro_products WHERE id = ?", [line.product_id], f"Product {line.product_id} not found.")
            tiers = sorted(product["wholesale"], key=lambda t: t["min_units"])
            unit_price = product["price_ngn"]
            for tier in tiers:
                if line.units >= tier["min_units"]:
                    unit_price = tier["unit_price_ngn"]
            lines.append({"product_id": product["id"], "name": product["name"], "units": line.units,
                          "unit_price_ngn": unit_price, "line_total_ngn": unit_price * line.units})
        items_total = sum(l["line_total_ngn"] for l in lines)
        est = items_total + zone["fee_ngn"]
        ts = db.now_iso()
        cur = conn.execute(
            """INSERT INTO wholesale_inquiries (business_name, contact_name, phone, email, delivery_zone, frequency, lines,
                   items_total_ngn, delivery_fee_ngn, est_monthly_ngn, notes, status, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?, 'Pending', ?, ?)""",
            [body.business_name, body.contact_name, body.phone, body.email, zone["id"], body.frequency, db.dumps(lines),
             items_total, zone["fee_ngn"], est, body.notes, ts, ts])
        inquiry_id = cur.lastrowid
        conn.execute("UPDATE wholesale_inquiries SET ref = ? WHERE id = ?", [f"WHL-{3106 + inquiry_id}", inquiry_id])
        inquiry = db.row_to_dict(conn.execute("SELECT * FROM wholesale_inquiries WHERE id = ?", [inquiry_id]).fetchone())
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
        return {"record": updated}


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
