from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import date
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from threading import Barrier, Thread
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import unittest

from backend.server import Store, make_server


def today():
    return date(2026, 12, 14)


class BookingAPI(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "demo.sqlite3"
        self.store = Store(self.path, today)
        self.server = make_server(self.store, 0)
        self.addCleanup(self.server.server_close)
        self.thread = Thread(target=self.server.serve_forever)
        self.thread.start()
        self.addCleanup(self.thread.join)
        self.addCleanup(self.server.shutdown)
        self.base = f"http://127.0.0.1:{self.server.server_port}"

    def request(self, path, payload=None):
        data = None if payload is None else json.dumps(payload).encode()
        target = Request(self.base + path, data=data, headers={"Content-Type": "application/json"})
        try:
            with urlopen(target, timeout=5) as reply:
                return reply.status, json.load(reply)
        except HTTPError as reply:
            with reply:
                return reply.code, json.load(reply)

    def test_seed_validation_and_private_storage(self):
        status, response = self.request("/api/slots")
        self.assertEqual(status, 200)
        rows = response["slots"]
        self.assertEqual(len(rows), 16)
        self.assertEqual(sum(not row["available"] for row in rows), 4)
        occupied = next(row["id"] for row in rows if not row["available"])
        for value in (True, "1", 0, 2**64):
            self.assertEqual(self.request("/api/bookings", {"slot_id": value})[0], 400)
        self.assertEqual(self.request("/api/bookings", {"slot_id": 900000})[0], 404)
        self.assertEqual(self.request("/api/bookings", {"slot_id": occupied})[0], 409)
        self.assertEqual(self.request("/.data/sarv.sqlite3")[0], 404)

    def test_clinicians_have_separate_slots(self):
        schedules = [self.request(f"/api/slots?doctor={doctor}")[1]["slots"]
                     for doctor in ("internal", "followup", "results")]
        self.assertEqual([len(rows) for rows in schedules], [16, 20, 16])
        self.assertEqual(len({slot["id"] for rows in schedules for slot in rows}), 52)
        self.assertEqual(self.request("/api/slots?doctor=unknown")[0], 400)
        for page in ("doctors", "booking", "payment", "receipt", "reception"):
            with urlopen(self.base + "/" + page + ".html") as response:
                self.assertIn(b'data-booking-mode="db"', response.read())

    def test_two_clinicians_can_book_the_same_date_and_time(self):
        day = "2026-12-15"
        providers = ("internal", "followup")
        slots = [next(slot for slot in self.request(f"/api/slots?doctor={doctor}")[1]["slots"]
                      if (slot["visit_date"], slot["visit_time"]) == (day, "10:40"))
                 for doctor in providers]
        first, second = (slot["id"] for slot in slots)
        status, booking = self.request("/api/bookings", {"slot_id": first})
        self.assertEqual(status, 201)
        route = "/api/bookings/" + booking["reference"]
        self.assertEqual(self.request(route)[1]["doctor"], "internal")
        self.assertEqual(self.request(route + "/reschedule", {"slot_id": second})[0], 404)
        status, booking = self.request("/api/bookings", {"slot_id": second})
        self.assertEqual(status, 201)
        self.assertEqual(self.request("/api/bookings/" + booking["reference"])[1]["doctor"], "followup")
        self.assertEqual(self.request("/api/bookings", {"slot_id": first})[0], 409)
        self.assertEqual(self.request("/api/bookings", {"slot_id": second})[0], 409)
        with self.store.connect() as conn:
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute("INSERT INTO slots (provider_id, visit_date, visit_time) VALUES (?, ?, ?)",
                             ("internal", day, "10:40"))

    def test_legacy_database_keeps_active_and_cancelled_receipts(self):
        path = Path(self.temp.name) / "legacy.sqlite3"
        schema = (Path(__file__).resolve().parents[1] / "backend" / "schema.sql").read_text()
        old_schema = schema.replace("    provider_id TEXT NOT NULL,\n", "").replace(
            "UNIQUE (provider_id, visit_date, visit_time)", "UNIQUE (visit_date, visit_time)")
        active = "SARV-0123456789ABCDEF"
        cancelled = "SARV-FEDCBA9876543210"
        with closing(sqlite3.connect(path)) as conn, conn:
            conn.executescript(old_schema)
            conn.executemany("INSERT INTO slots VALUES (?, '2026-12-15', ?)",
                             [(7, "10:40"), (8, "14:00"), (9, "14:20"), (10, "08:00"), (11, "17:20")])
            conn.executemany("INSERT INTO bookings (slot_id, reference, source) VALUES (?, ?, ?)",
                             [(7, active, "demo"), (9, "SAMPLE-followup-2026-12-15", "seed")])
            conn.execute("INSERT INTO cancelled_bookings (reference, slot_id) VALUES (?, 8)", (cancelled,))
        for _ in range(2):
            reopened = Store(path, today)
            self.assertEqual((reopened.receipt(active)["slot_id"], reopened.receipt(active)["doctor"]),
                             (7, "internal"))
            receipt = reopened.receipt(cancelled)
            self.assertEqual((receipt["slot_id"], receipt["doctor"], receipt["status"]),
                             (8, "followup", "cancelled"))
            slots = {slot["visit_time"]: slot for slot in reopened.slots("followup")
                     if slot["visit_date"] == "2026-12-15"}
            self.assertTrue(slots["10:40"]["available"])
            self.assertFalse(slots["14:20"]["available"])
            with reopened.connect() as conn:
                self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])
                self.assertEqual(conn.execute("PRAGMA foreign_keys").fetchone()[0], 1)
                self.assertEqual([row["provider_id"] for row in conn.execute(
                    "SELECT provider_id FROM slots WHERE id IN (10, 11) ORDER BY id")], ["consult", "results"])

    def test_free_consultation_uses_its_own_schedule_and_receipt(self):
        rows = self.request("/api/slots?doctor=consult")[1]["slots"]
        self.assertEqual(len(rows), 16)
        internal = self.request("/api/slots?doctor=internal")[1]["slots"]
        self.assertTrue({row["id"] for row in rows}.isdisjoint(row["id"] for row in internal))
        available = [row for row in rows if row["available"]]
        status, booked = self.request("/api/bookings", {"slot_id": available[0]["id"]})
        self.assertEqual(status, 201)
        route = "/api/bookings/" + booked["reference"]
        self.assertEqual(self.request(route)[1]["doctor"], "consult")
        self.assertEqual(self.request(route+"/reschedule", {"slot_id": internal[0]["id"]})[0], 404)
        self.assertEqual(self.request(route+"/reschedule", {"slot_id": available[1]["id"]})[0], 200)
        self.assertEqual(self.request(route+"/cancel", {})[1]["status"], "cancelled")

    def test_concurrent_bookings_and_persistence(self):
        first = next(row["id"] for row in self.store.slots() if row["available"])
        together = Barrier(2)

        def reserve():
            together.wait(timeout=3)
            return self.request("/api/bookings", {"slot_id": first})

        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(lambda _: reserve(), range(2)))
        self.assertEqual(sorted(status for status, _ in outcomes), [201, 409])
        reference = next(body["reference"] for status, body in outcomes if status == 201)
        self.assertTrue(reference.startswith("SARV-"))
        status, receipt = self.request(f"/api/bookings/{reference}")
        self.assertEqual(status, 200)
        self.assertEqual(receipt["doctor"], "internal")
        self.assertEqual(self.request("/api/bookings/SARV-0000000000000000")[0], 404)
        reopened = Store(self.path, today)
        self.assertFalse(next(row["available"] for row in reopened.slots() if row["id"] == first))
        with reopened.connect() as conn:
            self.assertEqual(conn.execute(
                "SELECT reference FROM bookings WHERE slot_id = ?", (first,)
            ).fetchone()["reference"], reference)

    def test_move_cancel_and_release_slots(self):
        starts = self.store.slots("internal")
        first, second = [row for row in starts if row["available"]][:2]
        taken = next(row for row in starts if not row["available"])
        other = next(row for row in self.store.slots("results") if row["available"])
        status, booked = self.request("/api/bookings", {"slot_id": first["id"]})
        self.assertEqual(status, 201)
        route = "/api/bookings/" + booked["reference"]

        self.assertEqual(self.request(route+"/reschedule", {"slot_id": taken["id"]})[0], 409)
        self.assertEqual(self.request(route+"/reschedule", {"slot_id": other["id"]})[0], 404)
        self.assertEqual(self.request(route)[1]["slot_id"], first["id"])

        status, moved = self.request(route+"/reschedule", {"slot_id": second["id"]})
        self.assertEqual(status, 200)
        self.assertEqual(moved["reference"], booked["reference"])
        self.assertEqual(moved["slot_id"], second["id"])
        self.assertTrue(next(x["available"] for x in self.store.slots() if x["id"]==first["id"]))

        status, cancelled = self.request(route+"/cancel", {})
        self.assertEqual((status, cancelled["status"]), (200, "cancelled"))
        self.assertEqual(self.request(route)[1]["status"], "cancelled")
        self.assertEqual(self.request(route+"/reschedule", {"slot_id": first["id"]})[0], 409)
        self.assertEqual(self.request("/api/bookings", {"slot_id": second["id"]})[0], 201)
        self.assertEqual(self.request(route)[1]["status"], "cancelled")


if __name__ == "__main__":
    unittest.main()
