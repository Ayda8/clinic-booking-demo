"""A loopback-only SQLite demonstration for Sarv Clinic. No patient data."""
import argparse
from contextlib import contextmanager, closing
from datetime import datetime, timedelta, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import secrets
import sqlite3
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = Path(__file__).with_name("schema.sql")
try:
    TEHRAN = ZoneInfo("Asia/Tehran")
except ZoneInfoNotFoundError:  # Python on Windows may lack the IANA database.
    TEHRAN = timezone(timedelta(hours=3, minutes=30))

# Demo clinicians have disjoint hours, preserving existing slot IDs and bookings.
DOCTORS = {
    "consult": ("08:00", "09:00", ("08:00", "08:10", "08:20", "08:30")),
    "internal": ("09:00", "12:00", ("09:00", "09:20", "10:00", "10:40")),
    "followup": ("12:00", "17:00", ("14:00", "14:20", "15:00", "15:40")),
    "results": ("17:00", "24:00", ("17:20", "17:40", "18:00", "18:40")),
}
PAGES = {"/": "index.html", **{"/" + name + ".html": name + ".html"
         for name in ("index", "doctors", "booking", "payment", "receipt", "manage", "reception")}}
ASSETS = {
    "/assets/reception.js": "text/javascript; charset=utf-8",
    "/assets/manage.js": "text/javascript; charset=utf-8",
    "/assets/journey.js": "text/javascript; charset=utf-8",
    "/assets/payment.js": "text/javascript; charset=utf-8",
    "/assets/site.css": "text/css; charset=utf-8",
    "/assets/booking.js": "text/javascript; charset=utf-8",
    "/assets/mark.svg": "image/svg+xml",
    "/assets/calendar.svg": "image/svg+xml",
    "/assets/vazirmatn-arabic.woff2": "font/woff2",
}


class Unavailable(Exception):
    pass


class UnknownSlot(Exception):
    pass


class UnknownBooking(Exception):
    pass


class Unmodifiable(Exception):
    pass


def doctor_for(time):
    return next(key for key, (start, end, _) in DOCTORS.items() if start <= time < end)



class Store:
    def __init__(self, path, today=lambda: datetime.now(TEHRAN).date()):
        self.path = Path(path)
        self.today = today
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))

    @contextmanager
    def connect(self):
        with closing(sqlite3.connect(self.path, timeout=5)) as conn:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON")
            with conn:
                yield conn

    def slots(self, doctor="internal"):
        start, end, times = DOCTORS[doctor]
        today = self.today()
        dates = [today + timedelta(days=n) for n in range(1, 5)]
        with self.connect() as conn:
            for day in dates:
                stamp = day.isoformat()
                for time in times:
                    added = conn.execute(
                        "INSERT OR IGNORE INTO slots (visit_date, visit_time) VALUES (?, ?)",
                        (stamp, time),
                    )
                    # Seed only new slots; reopening or refreshing never resets bookings.
                    if added.rowcount == 1 and time == times[1]:
                        conn.execute(
                            "INSERT INTO bookings (slot_id, reference, source) VALUES (?, ?, 'seed')",
                            (added.lastrowid, f"SAMPLE-{doctor}-{stamp}"),
                        )
            rows = conn.execute(
                """SELECT s.id, s.visit_date, s.visit_time, b.slot_id IS NULL AS available
                   FROM slots s LEFT JOIN bookings b ON b.slot_id = s.id
                   WHERE s.visit_date BETWEEN ? AND ?
                     AND s.visit_time >= ? AND s.visit_time < ?
                   ORDER BY s.visit_date, s.visit_time""",
                (dates[0].isoformat(), dates[-1].isoformat(), start, end),
            )
            return [dict(row, available=bool(row["available"])) for row in rows]

    def book(self, slot_id):
        today = self.today()
        with self.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            date_range = ((today + timedelta(days=1)).isoformat(),
                          (today + timedelta(days=4)).isoformat())
            known = conn.execute(
                "SELECT 1 FROM slots WHERE id = ? AND visit_date BETWEEN ? AND ?",
                (slot_id, *date_range),
            ).fetchone()
            if known is None:
                raise UnknownSlot
            reference = "SARV-" + secrets.token_hex(8).upper()
            result = conn.execute(
                """INSERT INTO bookings (slot_id, reference, source)
                   VALUES (?, ?, 'demo') ON CONFLICT(slot_id) DO NOTHING""",
                (slot_id, reference),
            )
            if result.rowcount == 0:
                raise Unavailable
            return reference


    def _active(self, conn, reference):
        return conn.execute(
            """SELECT s.id AS slot_id, s.visit_date, s.visit_time
               FROM bookings b JOIN slots s ON s.id = b.slot_id
               WHERE b.reference = ? AND b.source = 'demo'""",
            (reference,),
        ).fetchone()

    def receipt(self, reference):
        with self.connect() as conn:
            row = self._active(conn, reference)
            status = "confirmed"
            if row is None:
                status = "cancelled"
                row = conn.execute(
                    """SELECT s.id AS slot_id, s.visit_date, s.visit_time
                       FROM cancelled_bookings b JOIN slots s ON s.id = b.slot_id
                       WHERE b.reference = ?""",
                    (reference,),
                ).fetchone()
            if row is None:
                return None
            if status == "confirmed" and row["visit_date"] <= self.today().isoformat():
                status = "past"
            return dict(row, doctor=doctor_for(row["visit_time"]), reference=reference, status=status)

    def revise(self, reference, target=None):
        """Cancel (target is None) or move the booking without changing its code."""
        with self.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = self._active(conn, reference)
            if row is None:
                if conn.execute("SELECT 1 FROM cancelled_bookings WHERE reference = ?", (reference,)).fetchone():
                    raise Unmodifiable
                raise UnknownBooking
            today = self.today()
            if row["visit_date"] <= today.isoformat():
                raise Unmodifiable
            if target is None:
                conn.execute("INSERT INTO cancelled_bookings (reference, slot_id) VALUES (?, ?)",
                             (reference, row["slot_id"]))
                conn.execute("DELETE FROM bookings WHERE reference = ?", (reference,))
                return
            candidate = conn.execute("SELECT visit_date, visit_time FROM slots WHERE id = ?", (target,)).fetchone()
            if (candidate is None or doctor_for(candidate["visit_time"]) != doctor_for(row["visit_time"])
                    or not today.isoformat() < candidate["visit_date"] <= (today + timedelta(days=4)).isoformat()):
                raise UnknownSlot
            if target == row["slot_id"]:
                return
            if conn.execute("SELECT 1 FROM bookings WHERE slot_id = ?", (target,)).fetchone():
                raise Unavailable
            conn.execute("UPDATE bookings SET slot_id = ? WHERE reference = ?", (target, reference))


def make_server(store, port):
    class Handler(BaseHTTPRequestHandler):
        def respond(self, status, data, kind):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(data)

        def json(self, status, data):
            self.respond(status, json.dumps(data).encode(), "application/json")

        def do_GET(self):
            parsed = urlsplit(self.path)
            path = parsed.path
            if path == "/api/slots":
                doctor = parse_qs(parsed.query).get("doctor", ["internal"])[0]
                if doctor not in DOCTORS:
                    return self.json(HTTPStatus.BAD_REQUEST, {"error": "unknown_doctor"})
                return self.json(HTTPStatus.OK, {"slots": store.slots(doctor)})
            if match := re.fullmatch(r"/api/bookings/(SARV-[A-F0-9]{16})", path):
                receipt = store.receipt(match[1])
                if receipt is None:
                    return self.json(HTTPStatus.NOT_FOUND, {"error": "unknown_booking"})
                return self.json(HTTPStatus.OK, receipt)
            if path in PAGES:
                html = (ROOT / PAGES[path]).read_text(encoding="utf-8")
                html = html.replace("<body>", '<body data-booking-mode="db">', 1)
                return self.respond(HTTPStatus.OK, html.encode(), "text/html; charset=utf-8")
            if path in ASSETS:
                return self.respond(HTTPStatus.OK, (ROOT / path[1:]).read_bytes(), ASSETS[path])
            self.json(HTTPStatus.NOT_FOUND, {"error": "not_found"})

        def do_POST(self):
            path = urlsplit(self.path).path
            action = re.fullmatch(r"/api/bookings/(SARV-[A-F0-9]{16})/(cancel|reschedule)", path)
            if path != "/api/bookings" and action is None:
                return self.json(HTTPStatus.NOT_FOUND, {"error": "not_found"})
            if self.headers.get_content_type() != "application/json":
                return self.json(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, {"error": "expected_json"})
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 512:
                    raise ValueError
                payload = json.loads(self.rfile.read(size))
                cancelling = action is not None and action[2] == "cancel"
                if cancelling:
                    if payload != {}:
                        raise ValueError
                else:
                    if (not isinstance(payload, dict) or set(payload) != {"slot_id"}
                            or type(payload["slot_id"]) is not int
                            or not 0 < payload["slot_id"] < 2**63):
                        raise ValueError
            except (ValueError, UnicodeError):
                return self.json(HTTPStatus.BAD_REQUEST, {"error": "invalid_payload"})
            try:
                if action:
                    store.revise(action[1], None if cancelling else payload["slot_id"])
                    return self.json(HTTPStatus.OK, store.receipt(action[1]))
                reference = store.book(payload["slot_id"])
            except (UnknownSlot, UnknownBooking):
                return self.json(HTTPStatus.NOT_FOUND, {"error": "unknown_booking_or_slot"})
            except Unmodifiable:
                return self.json(HTTPStatus.CONFLICT, {"error": "booking_not_modifiable"})
            except Unavailable:
                return self.json(HTTPStatus.CONFLICT, {"error": "slot_unavailable"})
            self.json(HTTPStatus.CREATED, {"reference": reference})

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=ROOT / ".data" / "sarv.sqlite3")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    with make_server(Store(args.db), args.port) as httpd:
        print(f"Sarv Clinic database demo: http://127.0.0.1:{httpd.server_port}/", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
