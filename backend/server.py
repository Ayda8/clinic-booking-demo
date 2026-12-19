"""A loopback-only HTTP demonstration for Sarv Clinic. No patient data."""
import argparse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit

# Support both python backend/server.py and python -m backend.server.
if __package__:
    from .settings import DOCTORS
    from .storage import Store, Unavailable, UnknownSlot, UnknownBooking, Unmodifiable
else:
    from settings import DOCTORS
    from storage import Store, Unavailable, UnknownSlot, UnknownBooking, Unmodifiable

ROOT = Path(__file__).resolve().parents[1]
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
