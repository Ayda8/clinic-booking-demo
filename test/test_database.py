from concurrent.futures import ThreadPoolExecutor
from datetime import date
import json
from pathlib import Path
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
        self.assertTrue(all(len(rows) == 16 for rows in schedules))
        self.assertEqual(len({slot["id"] for rows in schedules for slot in rows}), 48)
        self.assertEqual(self.request("/api/slots?doctor=unknown")[0], 400)
        for page in ("doctors", "booking", "payment", "receipt", "reception"):
            with urlopen(self.base + "/" + page + ".html") as response:
                self.assertIn(b'data-booking-mode="db"', response.read())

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
