"""End-to-end API tests: starts the real server on a throwaway database and exercises every route.

    backend\\.venv\\Scripts\\python.exe -m unittest discover -s backend/tests -v

Standard library only (unittest + urllib), so it runs in the same venv as the app.
"""
from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
LAGOS = timezone(timedelta(hours=1))


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class ApiTest(unittest.TestCase):
    base = ""
    proc: subprocess.Popen | None = None
    tmp: tempfile.TemporaryDirectory | None = None

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        port = free_port()
        cls.base = f"http://127.0.0.1:{port}"
        env = {**os.environ, "SUPREMA_DB": str(Path(cls.tmp.name) / "test.db"), "PYTHONIOENCODING": "utf-8"}
        cls.proc = subprocess.Popen([sys.executable, str(BACKEND / "main.py"), "--port", str(port)], cwd=BACKEND, env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                if cls.call("GET", "/api/health")[0] == 200:
                    break
            except OSError:
                pass
            time.sleep(0.15)
        else:
            raise RuntimeError("API did not start")

    @classmethod
    def tearDownClass(cls):
        if cls.proc:
            cls.proc.terminate()
            cls.proc.wait(timeout=10)
        if cls.tmp:
            cls.tmp.cleanup()

    @classmethod
    def call(cls, method: str, path: str, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(cls.base + path, method=method, data=data, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def setUp(self):
        status, body = self.call("POST", "/api/reset")
        self.assertEqual(status, 200, body)
        self.today = datetime.now(LAGOS).date()
        self.tomorrow = (self.today + timedelta(days=1)).isoformat()

    def order(self, **kw):
        body = dict(item_type="animal", item_id="SUP-014", fulfillment="processed", delivery_zone="lekki", delivery_date=self.tomorrow,
                    delivery_slot="8:00 AM – 10:00 AM", customer_name="Test Buyer", customer_phone="0803 555 0100",
                    customer_address="1 Admiralty Way, Lekki")
        body.update(kw)
        return self.call("POST", "/api/orders", body)

    # ------------------------------------------------------------ baseline
    def test_health_and_bootstrap(self):
        status, h = self.call("GET", "/api/health")
        self.assertEqual(h["status"], "ok")
        self.assertEqual(h["dataset"], "2026.12.13")
        status, b = self.call("GET", "/api/bootstrap")
        self.assertEqual(len(b["animals"]), 11)
        self.assertEqual(len(b["agro_products"]), 9)
        self.assertEqual(b["meta"]["tagline"], "Genetics • Livestock • Sports")
        self.assertEqual([r["id"] for r in b["meta"]["command_roles"]], ["owner", "manager", "supervisor", "receptionist", "geneticist", "farm_worker"])
        self.assertEqual(b["metrics"]["revenue_ngn"], 368000 + 57000 + 307000 + 80000 + 205000 + 387000 + 401280)

    def test_dashboard_carries_every_collection(self):
        status, d = self.call("GET", "/api/dashboard")
        for key, n in {"raise_plans": 3, "sport_bookings": 4, "challenges": 2, "hospitality": 2, "reports": 5, "crm_customers": 8, "crm_campaigns": 1}.items():
            self.assertEqual(len(d[key]), n, key)
        self.assertEqual(d["metrics"]["holds_active"], 1)
        self.assertEqual(d["metrics"]["reports_unreviewed"], 3)
        hsp = {h["ref"]: h for h in d["hospitality"]}
        self.assertEqual(hsp["HSP-8001"]["est_total_ngn"], 3 * 4 * (15000 + 6000 + 8000 + 10000) + 2 * 4 * 25000)

    # ------------------------------------------------------------- orders
    def test_order_rules(self):
        status, r = self.order()
        self.assertEqual(status, 201, r)
        self.assertEqual(r["order"]["total_ngn"], 380000 + 15000 + 8000)
        self.assertEqual(r["order"]["order_type"], "standard")
        oid = r["order"]["id"]
        self.assertEqual(self.order()[0], 409, "double reservation must be refused")
        self.assertEqual(self.call("PATCH", f"/api/orders/{oid}", {"status": "Lost"})[0], 422)
        self.assertEqual(self.call("PATCH", f"/api/orders/{oid}", {"status": "Completed"})[0], 200)
        animals = {a["id"]: a["status"] for a in self.call("GET", "/api/bootstrap")[1]["animals"]}
        self.assertEqual(animals["SUP-014"], "Sold")
        self.assertEqual(self.order(item_id="SUP-029", customer_phone="12")[0], 422)
        self.assertEqual(self.order(item_id="SUP-029", quantity=2)[0], 422)
        self.assertEqual(self.order(item_id="SUP-029", delivery_date=(self.today - timedelta(days=1)).isoformat())[0], 422)

    def test_reserve_and_hold(self):
        deadline = (self.today + timedelta(days=20)).isoformat()
        status, r = self.order(item_id="SUP-029", order_type="hold", delivery_date=deadline, fulfillment="live", delivery_zone="collect", customer_address="")
        self.assertEqual(status, 201, r)
        o = r["order"]
        self.assertEqual((o["order_type"], o["delivery_date"], o["total_ngn"]), ("hold", deadline, 295000))
        self.assertEqual(o["deposit_ngn"], 59000)  # 20% rounded up to the next ₦1,000
        self.assertEqual(r["metrics"]["holds_active"], 2)
        too_far = (self.today + timedelta(days=51)).isoformat()
        self.assertEqual(self.order(item_id="SUP-041", order_type="hold", delivery_date=too_far)[0], 422)
        self.assertEqual(self.order(item_id="SUP-041", order_type="hold", delivery_date=self.today.isoformat())[0], 422)
        self.assertEqual(self.order(item_type="agro", item_id="AGR-001", order_type="hold", delivery_date=deadline)[0], 422)

    def test_volume_pricing(self):
        cases = [("AGR-001", 3, 10000, 0), ("AGR-001", 6, 9500, 5), ("AGR-001", 12, 8800, 12), ("AGR-001", 60, 8000, 20), ("EQP-104", 5, 25175, 5)]
        for pid, qty, unit, pct in cases:
            status, r = self.order(item_type="agro", item_id=pid, quantity=qty, delivery_zone="collect", customer_address="")
            self.assertEqual(status, 201, r)
            self.assertEqual((r["order"]["unit_price_ngn"], r["order"]["discount_pct"]), (unit, pct), (pid, qty))
            self.assertEqual(r["order"]["total_ngn"], unit * qty)
        self.assertEqual(self.order(item_type="agro", item_id="EQP-101", quantity=50, delivery_zone="collect", customer_address="")[0], 409)

    def test_wholesale_adds_up(self):
        body = {"business_name": "Test Co-op", "contact_name": "Ade", "phone": "0803 555 0102", "delivery_zone": "lga-ikorodu",
                "delivery_address": "5 Ebute Road, Ikorodu", "frequency": "One-off",
                "lines": [{"product_id": "AGR-001", "units": 50}, {"product_id": "EQP-103", "units": 12}]}
        status, r = self.call("POST", "/api/wholesale", body)
        self.assertEqual(status, 201, r)
        inq = r["inquiry"]
        self.assertEqual(inq["items_total_ngn"], 50 * 8000 + 12 * 33440)
        self.assertEqual(inq["est_monthly_ngn"], inq["items_total_ngn"] + inq["delivery_fee_ngn"])
        self.assertEqual(sum(line["line_total_ngn"] for line in inq["lines"]), inq["items_total_ngn"])
        self.assertEqual(inq["delivery_fee_ngn"], 9000)
        self.assertEqual(self.call("POST", "/api/wholesale", {**body, "lines": [{"product_id": "AGR-001", "units": 5}]})[0], 422)
        self.assertEqual(self.call("POST", "/api/wholesale", {**body, "delivery_address": ""})[0], 422, "doorstep delivery needs an address")
        status, r = self.call("POST", "/api/wholesale", {**body, "delivery_zone": "collect", "delivery_address": ""})
        self.assertEqual((status, r["inquiry"]["delivery_fee_ngn"], r["inquiry"]["delivery_address"]), (201, 0, ""))

    def test_lga_doorstep_fees(self):
        """Fees come silently from the LGA's tier; older zone ids still work for existing orders."""
        cases = [("lga-eti-osa", 8000), ("lga-lagos-mainland", 6000), ("lga-apapa", 7000), ("lga-alimosho", 9000), ("lga-epe", 12000)]
        meta = self.call("GET", "/api/bootstrap")[1]["meta"]
        self.assertEqual(sum(1 for z in meta["delivery_zones"] if z.get("lga")), 20)
        for i, (zone, fee) in enumerate(cases):
            status, r = self.order(item_type="agro", item_id="AGR-001", quantity=1, delivery_zone=zone, customer_address=f"{i} Test Street")
            self.assertEqual(status, 201, r)
            self.assertEqual((r["order"]["delivery_fee_ngn"], r["order"]["total_ngn"], r["order"]["delivery_zone_name"]), (fee, 10000 + fee, next(z["name"] for z in meta["delivery_zones"] if z["id"] == zone)))
        self.assertEqual(self.order(item_type="agro", item_id="AGR-001", delivery_zone="lga-atlantis")[0], 422)
        self.assertEqual(self.order(item_type="agro", item_id="AGR-001", delivery_zone="lga-ikeja", customer_address="")[0], 422)
        self.assertEqual(self.order(item_type="agro", item_id="AGR-001", delivery_zone="lekki")[0], 201, "legacy zone ids stay valid")

    def test_stock_and_maternity(self):
        status, r = self.call("PATCH", "/api/agro-stock/AGR-001", {"delta": -1, "reason": "Pen A · Farm Worker"})
        self.assertEqual(r["product"]["stock"], 239)
        self.assertEqual(self.call("PATCH", "/api/agro-stock/EQP-101", {"delta": -999})[0], 409)
        status, r = self.call("PATCH", "/api/maternity/MAT-01", {"action": "advance"})
        self.assertEqual(r["record"]["stage_index"], 1)
        self.assertIn("metrics", r)

    # ---------------------------------------------------------- Share-a-Ram
    def test_group_buy_with_account_and_remarks(self):
        parts = [{"name": f"Friend {i}", "address": f"{i} Allen Avenue, Ikeja", "remark": "Call at gate" if i == 1 else ""} for i in range(4)]
        organiser = {"name": "Ada Obi", "phone": "0811 555 0177", "email": "ada@example.com", "save_account": True}
        status, r = self.call("POST", "/api/group-buys", {"animal_id": "SUP-063", "shares": 4, "participants": parts, "organiser": organiser})
        self.assertEqual(status, 201, r)
        gb = r["group_buy"]
        self.assertTrue(r["account_saved"])
        self.assertEqual((gb["per_person_ngn"], gb["organiser_email"]), (82500, "ada@example.com"))
        self.assertEqual(gb["participants"][1]["remark"], "Call at gate")
        crm = self.call("GET", "/api/crm")[1]
        ada = next(c for c in crm["customers"] if c["name"] == "Ada Obi")
        self.assertTrue(ada["has_account"])
        self.assertEqual(ada["total_spend_ngn"], 82500)
        legacy = [{"name": f"Friend {i}", "address": "2 Allen Avenue", "gift_note": "Hi"} for i in range(2)]
        status, r = self.call("POST", "/api/group-buys", {"animal_id": "SUP-077", "shares": 2, "participants": legacy})
        self.assertEqual(r["group_buy"]["participants"][0]["remark"], "Hi", "legacy gift_note is accepted")
        self.assertEqual(self.call("POST", "/api/group-buys", {"animal_id": "SUP-041", "shares": 4, "participants": parts[:2]})[0], 422)

    def test_group_buy_any_size_2_to_10(self):
        def people(n):
            return [{"name": f"Friend {i}", "address": f"{i} Allen Avenue, Ikeja", "lga": "Ikeja"} for i in range(n)]
        status, r = self.call("POST", "/api/group-buys", {"animal_id": "SUP-029", "shares": 7, "participants": people(7)})
        self.assertEqual(status, 201, r)
        gb = r["group_buy"]
        self.assertEqual((gb["per_person_ngn"], gb["organiser_share_ngn"]), (42142, 42148))
        self.assertEqual(gb["per_person_ngn"] * 6 + gb["organiser_share_ngn"], 295000, "the group pays exactly the animal's price")
        status, r = self.call("POST", "/api/group-buys", {"animal_id": "SUP-041", "shares": 10, "participants": people(10)})
        self.assertEqual((status, r["group_buy"]["per_person_ngn"], r["group_buy"]["organiser_share_ngn"]), (201, 21000, 21000))
        for n in (1, 11):
            self.assertEqual(self.call("POST", "/api/group-buys", {"animal_id": "SUP-063", "shares": n, "participants": people(n)})[0], 422, n)
        bad = people(3); bad[2]["lga"] = "Atlantis"
        self.assertEqual(self.call("POST", "/api/group-buys", {"animal_id": "SUP-063", "shares": 3, "participants": bad})[0], 422)

    def test_group_buy_custom_shares_open_and_join(self):
        # SUP-052: ₦340,000, 74kg goat at 46% dressing = 34.0kg of meat; 10% minimum = ₦34,000.
        def body(amounts, open_ngn=0, **extra):
            parts = [{"name": f"Friend {i}", "address": f"{i} Allen Avenue, Ikeja", "lga": "Ikeja", "amount_ngn": a} for i, a in enumerate(amounts)]
            return {"animal_id": "SUP-052", "shares": len(parts), "participants": parts, "split_mode": "custom", "open_ngn": open_ngn, **extra}
        for bad in (body([170000, 20000], 150000), body([170000, 102000]), body([170000, 150000], 20000), body([340000])):
            self.assertEqual(self.call("POST", "/api/group-buys", bad)[0], 422, bad)
        self.assertEqual(self.call("POST", "/api/group-buys", {**body([170000, 170000]), "split_mode": "equal", "open_ngn": 34000})[0], 422,
                         "only custom splits leave part open")
        no_address = body([170000, 68000], 102000)
        no_address["participants"][1].update(address="", lga="")
        self.assertEqual(self.call("POST", "/api/group-buys", no_address)[0], 422, "a delivery needs an address")
        ok = body([170000, 68000], 102000, organiser={"name": "Bola Ade", "phone": "0803 555 0191"})
        ok["participants"][0].update(fulfilment="pickup", address="", lga="")
        status, r = self.call("POST", "/api/group-buys", ok)
        self.assertEqual(status, 201, r)
        gb = r["group_buy"]
        code = gb["code"]
        self.assertEqual((gb["split_mode"], gb["open_ngn"], gb["meat_total_kg"], gb["organiser_share_ngn"]), ("custom", 102000, 34.0, 170000))
        self.assertEqual([(p["amount_ngn"], p["meat_kg"], p["fulfilment"]) for p in gb["participants"]],
                         [(170000, 17.0, "pickup"), (68000, 6.8, "delivery")])
        self.assertEqual(gb["participants"][0]["address"], "", "pickup keeps no address")
        opened = datetime.strptime(gb["open_until"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        self.assertAlmostEqual((opened - datetime.now(timezone.utc)).total_seconds() / 3600, 48, delta=0.1)

        stranger = {"name": "Kemi Lawal", "phone": "0809 555 0123", "amount_ngn": 68000, "address": "5 Awolowo Road, Ikoyi", "lga": "Eti-Osa"}
        self.assertEqual(self.call("POST", f"/api/group-buys/{code}/join", {**stranger, "amount_ngn": 20000})[0], 422, "below the minimum")
        self.assertEqual(self.call("POST", f"/api/group-buys/{code}/join", {**stranger, "amount_ngn": 80000})[0], 422, "leaves a sliver")
        self.assertEqual(self.call("POST", f"/api/group-buys/{code}/join", {**stranger, "address": ""})[0], 422)
        status, r = self.call("POST", f"/api/group-buys/{code}/join", stranger)
        self.assertEqual((status, r.get("share")), (201, 3), r)
        kemi = r["group_buy"]["participants"][2]
        self.assertEqual((kemi["amount_ngn"], kemi["meat_kg"], kemi["joined"], r["group_buy"]["shares"]), (68000, 6.8, True, 3))
        self.assertEqual(self.call("POST", f"/api/group-buys/{code}/join", {**stranger, "amount_ngn": 40000})[0], 422, "more than is open")
        last = {"name": "Tunde Bello", "phone": "0812 555 0155", "amount_ngn": 34000, "fulfilment": "pickup"}
        self.assertEqual(self.call("POST", f"/api/group-buys/{code.lower()}/join", last)[0], 201)
        self.assertEqual(self.call("POST", f"/api/group-buys/{code}/join", last)[0], 409, "the split is full")

        self.assertEqual(self.call("POST", f"/api/group-buys/{code}/pay", {"share": 3, "method": "card"})[1]["payment"]["amount_ngn"], 68000)
        self.assertEqual(self.call("POST", f"/api/group-buys/{code}/pay", {"share": 1, "method": "ussd"})[1]["payment"]["amount_ngn"], 170000)
        gb = next(g for g in self.call("GET", "/api/group-buys")[1]["group_buys"] if g["code"] == code)
        self.assertEqual(sum(p["amount_ngn"] for p in gb["participants"]), 340000, "the group pays exactly the price")
        crm = self.call("GET", "/api/crm")[1]["customers"]
        self.assertEqual(next(c for c in crm if c["name"] == "Kemi Lawal")["total_spend_ngn"], 68000, "joiners reach the CRM")
        self.assertEqual(next(c for c in crm if c["name"] == "Bola Ade")["total_spend_ngn"], 170000)

    # ---------------------------------------------------------- Buy & Raise
    def test_raise_plan(self):
        body = {"starter_id": "RS-BAL", "months": 12, "plan_id": "champion", "customer_name": "Test Raiser", "phone": "0803 555 0144", "email": "t@example.com"}
        status, r = self.call("POST", "/api/raise-plans", body)
        self.assertEqual(status, 201, r)
        p = r["raise_plan"]
        self.assertEqual(p["ref"], "RSP-5004")
        self.assertEqual((p["paid_today_ngn"], p["total_ngn"], p["projected_weight_kg"]), (148000, 456000, 71.7))
        self.assertEqual(p["target_date"][:7], f"{self.today.year + 1}-{self.today.month:02d}")
        self.assertEqual(self.call("POST", "/api/raise-plans", {**body, "months": 9})[0], 422)
        self.assertEqual(self.call("POST", "/api/raise-plans", {**body, "email": "not-an-email"})[0], 422)
        self.assertEqual(self.call("PATCH", f"/api/raise-plans/{p['id']}", {"status": "Active"})[1]["raise_plan"]["status"], "Active")

    # ------------------------------------------------------- Sports & Arena
    def test_fight_slots_fill_up(self):
        entry = {"booking_type": "entry", "event_id": "EVT-01", "ram_name": "Iron Gate", "ram_weight_kg": 76, "name": "Test Stable", "phone": "0803 555 0170"}
        status, r = self.call("POST", "/api/sport-bookings", entry)
        self.assertEqual(status, 201, r)
        self.assertEqual((r["booking"]["weight_class"], r["booking"]["amount_ngn"]), ("heavy", 25000))
        status, r = self.call("POST", "/api/sport-bookings", entry)
        self.assertEqual(status, 409, "heavyweight has 8 slots, 6 pre-booked + 1 seeded + 1 test")
        self.assertEqual(self.call("POST", "/api/sport-bookings", {**entry, "ram_weight_kg": 40})[0], 422)
        self.assertEqual(self.call("POST", "/api/sport-bookings", {**entry, "ram_weight_kg": 55.5})[1]["booking"]["weight_class"], "light")

    def test_fight_week_package(self):
        entry = {"booking_type": "entry", "event_id": "EVT-02", "ram_name": "Eko Warrior", "ram_weight_kg": 64, "name": "Test Stable", "phone": "0803 555 0173"}
        pkg = {**entry, "package_services": ["stabling", "feeding", "vet", "gym", "lodging"], "package_nights": 2, "package_handlers": 1}
        status, r = self.call("POST", "/api/sport-bookings", pkg)
        self.assertEqual(status, 201, r)
        b = r["booking"]
        # 2 nights x (15,000 + 6,000 + 8,000 + 10,000 per ram + 25,000 per handler) = 128,000, plus the 30,000 entry fee
        self.assertEqual((b["package_ngn"], b["amount_ngn"]), (128000, 158000))
        self.assertEqual((b["package"]["nights"], b["package"]["handlers"], len(b["package"]["lines"])), (2, 1, 5))
        status, r = self.call("POST", "/api/sport-bookings", {**entry, "ram_name": "No Extras"})
        self.assertEqual((status, r["booking"]["package_ngn"], r["booking"]["amount_ngn"]), (201, 0, 30000), "the package is optional")
        self.assertEqual(self.call("POST", "/api/sport-bookings", {**pkg, "package_services": ["spa"]})[0], 422)
        self.assertEqual(self.call("POST", "/api/sport-bookings", {**pkg, "package_nights": 0})[0], 422)
        self.assertEqual(self.call("POST", "/api/sport-bookings", {**pkg, "package_handlers": 0})[0], 422, "lodging needs a handler")

    def test_split_share_payments(self):
        people = [{"name": f"Friend {i}", "address": f"{i} Allen Avenue, Ikeja", "lga": "Ikeja"} for i in range(7)]
        status, r = self.call("POST", "/api/group-buys", {"animal_id": "SUP-014", "shares": 7, "participants": people})
        self.assertEqual(status, 201, r)
        code = r["group_buy"]["code"]
        self.assertTrue(r["share_url"].endswith(f"#/split/{code}"))
        status, r = self.call("POST", f"/api/group-buys/{code}/pay", {"share": 3, "method": "card"})
        self.assertEqual(status, 200, r)
        self.assertEqual((r["payment"]["amount_ngn"], r["payment"]["ref"]), (54285, f"PAY-{code[4:]}-3"))
        self.assertTrue(r["group_buy"]["participants"][2]["paid"])
        self.assertFalse(r["group_buy"]["participants"][0].get("paid", False))
        self.assertEqual(self.call("POST", f"/api/group-buys/{code}/pay", {"share": 3, "method": "card"})[0], 409, "already paid")
        status, r = self.call("POST", f"/api/group-buys/{code.lower()}/pay", {"share": 1, "method": "transfer"})
        self.assertEqual((status, r["payment"]["amount_ngn"]), (200, 54290), "the organiser's share covers the rounding")
        self.assertEqual(self.call("POST", f"/api/group-buys/{code}/pay", {"share": 8, "method": "card"})[0], 422)
        self.assertEqual(self.call("POST", f"/api/group-buys/{code}/pay", {"share": 2, "method": "cash"})[0], 422)
        self.assertEqual(self.call("POST", "/api/group-buys/SUP-ZZZZ/pay", {"share": 1, "method": "card"})[0], 404)

    def test_spectators_and_gym(self):
        seats = {"booking_type": "spectator", "event_id": "EVT-01", "name": "Fans", "phone": "0803 555 0171", "seats": 4, "seat_tier": "ringside"}
        status, r = self.call("POST", "/api/sport-bookings", seats)
        self.assertEqual((status, r["booking"]["amount_ngn"]), (201, 60000))
        self.assertEqual(self.call("POST", "/api/sport-bookings", {**seats, "seats": 20})[0], 409, "only 7 ringside seats remain")
        gym = {"booking_type": "gym", "session_type": "treadmill", "session_date": self.tomorrow, "session_slot": "7:00 AM", "ram_name": "Kabiyesi", "name": "Owner", "phone": "0803 555 0172"}
        status, r = self.call("POST", "/api/sport-bookings", gym)
        self.assertEqual((status, r["booking"]["amount_ngn"], r["booking"]["ref"]), (201, 12000, "SPT-6006"))
        self.assertEqual(self.call("POST", "/api/sport-bookings", {**gym, "session_slot": "3:00 AM"})[0], 422)

    def test_challenge_weight_class(self):
        body = {"contender_id": "CT-02", "challenger_ram": "Eko Boy", "challenger_owner": "Test Stable", "challenger_weight_kg": 62,
                "proposed_date": (self.today + timedelta(days=21)).isoformat(), "phone": "0803 555 0173"}
        status, r = self.call("POST", "/api/challenges", body)
        self.assertEqual((status, r["challenge"]["weight_class"], r["challenge"]["status"]), (201, "middle", "Pending"))
        self.assertEqual(self.call("POST", "/api/challenges", {**body, "challenger_weight_kg": 80})[0], 422)
        self.assertEqual(self.call("POST", "/api/challenges", {**body, "proposed_date": self.today.isoformat()})[0], 422)
        self.assertEqual(self.call("POST", "/api/challenges", {**body, "contender_id": "CT-99"})[0], 404)

    def test_hospitality_quote(self):
        body = {"team_name": "Lomé Camp", "country": "Togo", "contact_name": "Kodjo", "phone": "+228 90 55 01 77", "arrival_date": self.tomorrow,
                "nights": 4, "rams": 2, "handlers": 2, "services": ["stabling", "vet", "lodging"]}
        status, r = self.call("POST", "/api/hospitality", body)
        self.assertEqual(status, 201, r)
        self.assertEqual(r["booking"]["est_total_ngn"], 2 * 4 * (15000 + 8000) + 2 * 4 * 25000)
        self.assertEqual(self.call("POST", "/api/hospitality", {**body, "country": "France"})[0], 422)
        self.assertEqual(self.call("POST", "/api/hospitality", {**body, "services": ["lodging"], "handlers": 0})[0], 422)

    # -------------------------------------------------------------- reports
    def test_reports_route_up_and_get_reviewed(self):
        status, r = self.call("POST", "/api/reports", {"role": "farm_worker", "title": "Shift summary", "summary": "All pens fed and cleaned.", "shift": "Full day", "flag": "On track"})
        self.assertEqual(status, 201, r)
        rep = r["report"]
        self.assertEqual((rep["recipients"], rep["author"], rep["reviewed"]), (["supervisor"], "Musa Ibrahim", False))
        inbox = self.call("GET", "/api/reports?role=supervisor")[1]["reports"]
        self.assertIn(rep["id"], [x["id"] for x in inbox])
        self.assertNotIn("manager", {x["role"] for x in inbox}, "supervisors do not read manager reports")
        self.assertEqual(self.call("PATCH", f"/api/reports/{rep['id']}", {"reviewed": True, "reviewer": "receptionist"})[0], 403)
        status, r = self.call("PATCH", f"/api/reports/{rep['id']}", {"reviewed": True, "reviewer": "supervisor"})
        self.assertEqual((r["report"]["reviewed"], r["report"]["reviewed_by"]), (True, "supervisor"))
        self.assertEqual(self.call("POST", "/api/reports", {"role": "owner", "title": "Hello", "summary": "Owners receive reports.", "shift": "Full day"})[0], 422)
        self.assertEqual(self.call("POST", "/api/reports", {"role": "manager", "title": "Weekly", "summary": "Everything is fine.", "shift": "Lunch"})[0], 422)

    # ------------------------------------------------------------------ CRM
    def test_crm_tiers_and_campaign(self):
        crm = self.call("GET", "/api/crm")[1]
        by_name = {c["name"]: c for c in crm["customers"]}
        self.assertEqual(by_name["Alhaji Musa Dantata"]["tier"], "vip_gold")
        self.assertEqual(by_name["Alhaji Musa Dantata"]["total_spend_ngn"], 1180000 + 387000)
        self.assertEqual(by_name["Dr. Ngozi Eze"]["tier"], "loyal_silver")
        self.assertEqual(by_name["Aisha Bello"]["tier"], "new")
        self.assertEqual(crm["summary"]["vip_gold"], sum(1 for c in crm["customers"] if c["total_spend_ngn"] >= 500000))
        spends = [c["total_spend_ngn"] for c in crm["customers"]]
        self.assertEqual(spends, sorted(spends, reverse=True))
        status, r = self.call("POST", "/api/crm/campaign", {"channel": "WhatsApp", "audience": "vip_gold", "message": "Christmas ram gift hamper for you."})
        self.assertEqual(status, 201, r)
        self.assertEqual(r["campaign"]["recipients_count"], crm["summary"]["vip_gold"])
        self.assertEqual(self.call("POST", "/api/crm/campaign", {"channel": "Email", "audience": "all", "message": "Hello everyone at Suprema."})[0], 422, "email needs a subject")
        status, r = self.call("POST", "/api/crm/campaign", {"channel": "Email", "audience": "raise_subscribers", "subject": "Update", "message": "Your animal is growing."})
        self.assertEqual((status, r["campaign"]["ref"]), (201, "CMP-103"))

    def test_reset_restores_baseline(self):
        self.order()
        self.call("POST", "/api/raise-plans", {"starter_id": "RS-UDA", "months": 6, "plan_id": "standard", "customer_name": "X Y", "phone": "0803 555 0199"})
        self.call("POST", "/api/reset")
        d = self.call("GET", "/api/dashboard")[1]
        self.assertEqual((len(d["orders"]), len(d["raise_plans"])), (7, 3))
        self.assertEqual(self.call("POST", "/api/raise-plans", {"starter_id": "RS-UDA", "months": 6, "plan_id": "standard", "customer_name": "X Y", "phone": "0803 555 0199"})[1]["raise_plan"]["ref"], "RSP-5004")

    def test_static_files(self):
        for path in ["/", "/index.html", "/app.js", "/lightbox.js", "/seed_data.js", "/assets/img/sup-014.jpg", "/vendor/three-0.149.0.min.js"]:
            with urllib.request.urlopen(self.base + path, timeout=15) as r:
                self.assertEqual(r.status, 200, path)


class ShareRulesTest(unittest.TestCase):
    """Custom Share-a-Ram rules on their own (public/app.js mirrors them in Rules)."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, str(BACKEND))
        import rules
        cls.rules = rules

    def test_minimum_rounds_up(self):
        self.assertEqual(self.rules.min_share_ngn(295000, 10), 29500)
        self.assertEqual(self.rules.min_share_ngn(295005, 10), 29501)

    def test_custom_split(self):
        problem = self.rules.custom_split_problem
        self.assertIsNone(problem(450000, [225000, 75000, 75000, 75000], 0, 10, 10))
        self.assertIsNone(problem(450000, [135000], 315000, 10, 10), "one person can open the rest")
        self.assertIn("100%", problem(450000, [225000, 75000], 0, 10, 10))
        self.assertIn("at least 10%", problem(450000, [225000, 44999, 180001], 0, 10, 10))
        self.assertIn("at most 9", problem(100, [10] * 10, 0, 10, 9))

    def test_join(self):
        join = self.rules.join_problem
        self.assertIsNone(join(300000, 100000, 45000, 3, 10))
        self.assertIsNone(join(300000, 300000, 45000, 3, 10))
        self.assertIn("leave at least", join(300000, 280000, 45000, 3, 10))
        self.assertIn("last place", join(300000, 100000, 45000, 9, 10))
        self.assertIsNone(join(300000, 300000, 45000, 9, 10))
        self.assertIn("already has", join(300000, 300000, 45000, 10, 10))
        self.assertIn("full", join(0, 45000, 45000, 3, 10))

    def test_meat_follows_money(self):
        self.assertEqual(self.rules.share_meat_kg(34.0, 68000, 340000), 6.8)
        self.assertEqual(self.rules.share_meat_kg(37.4, 75000, 450000), 6.2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
