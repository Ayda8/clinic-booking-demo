"""SQLite storage, migrations and atomic appointment operations."""

from contextlib import contextmanager, closing
from datetime import datetime, timedelta
from pathlib import Path
import secrets
import sqlite3

if __package__:
    from .settings import DOCTORS, TEHRAN
else:
    from settings import DOCTORS, TEHRAN

SCHEMA = Path(__file__).with_name("schema.sql")


class Unavailable(Exception):
    pass


class UnknownSlot(Exception):
    pass


class UnknownBooking(Exception):
    pass


class Unmodifiable(Exception):
    pass


def migrate_legacy_slots(conn):
    # SQLite requires a table rebuild to replace the old UNIQUE constraint.
    # Keep slot IDs so active and cancelled booking references stay valid.
    conn.execute("PRAGMA foreign_keys = OFF")
    try:
        with conn:
            conn.execute("BEGIN IMMEDIATE")
            columns = conn.execute("PRAGMA table_info(slots)")
            if any(column["name"] == "provider_id" for column in columns):
                return
            conn.execute("""CREATE TABLE slots_new (
                id INTEGER PRIMARY KEY,
                provider_id TEXT NOT NULL,
                visit_date TEXT NOT NULL,
                visit_time TEXT NOT NULL,
                UNIQUE (provider_id, visit_date, visit_time)
            )""")
            # These are the original demo's fixed provider windows, not the current schedule.
            conn.execute("""INSERT INTO slots_new (id, provider_id, visit_date, visit_time)
                SELECT id, CASE
                    WHEN visit_time >= '08:00' AND visit_time < '09:00' THEN 'consult'
                    WHEN visit_time >= '09:00' AND visit_time < '12:00' THEN 'internal'
                    WHEN visit_time >= '12:00' AND visit_time < '17:00' THEN 'followup'
                    WHEN visit_time >= '17:00' AND visit_time < '24:00' THEN 'results'
                END, visit_date, visit_time FROM slots""")
            conn.execute("DROP TABLE slots")
            conn.execute("ALTER TABLE slots_new RENAME TO slots")
            if conn.execute("PRAGMA foreign_key_check").fetchone() is not None:
                raise sqlite3.IntegrityError("Slot migration would leave invalid booking references")
    finally:
        conn.execute("PRAGMA foreign_keys = ON")


class Store:
    def __init__(self, path, today=lambda: datetime.now(TEHRAN).date()):
        self.path = Path(path)
        self.today = today
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as conn:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.executescript(SCHEMA.read_text(encoding="utf-8"))
            migrate_legacy_slots(conn)

    @contextmanager
    def connect(self):
        with closing(sqlite3.connect(self.path, timeout=5)) as conn:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON")
            with conn:
                yield conn

    def slots(self, doctor="internal"):
        times = DOCTORS[doctor]
        today = self.today()
        dates = [today + timedelta(days=n) for n in range(1, 5)]
        with self.connect() as conn:
            for day in dates:
                stamp = day.isoformat()
                for time in times:
                    added = conn.execute(
                        """INSERT INTO slots (provider_id, visit_date, visit_time) VALUES (?, ?, ?)
                           ON CONFLICT(provider_id, visit_date, visit_time) DO NOTHING""",
                        (doctor, stamp, time),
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
                     AND s.provider_id = ?
                   ORDER BY s.visit_date, s.visit_time""",
                (dates[0].isoformat(), dates[-1].isoformat(), doctor),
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
            """SELECT s.id AS slot_id, s.visit_date, s.visit_time, s.provider_id AS doctor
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
                    """SELECT s.id AS slot_id, s.visit_date, s.visit_time, s.provider_id AS doctor
                       FROM cancelled_bookings b JOIN slots s ON s.id = b.slot_id
                       WHERE b.reference = ?""",
                    (reference,),
                ).fetchone()
            if row is None:
                return None
            if status == "confirmed" and row["visit_date"] <= self.today().isoformat():
                status = "past"
            return dict(row, reference=reference, status=status)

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
            candidate = conn.execute("SELECT visit_date, provider_id FROM slots WHERE id = ?", (target,)).fetchone()
            if (candidate is None or candidate["provider_id"] != row["doctor"]
                    or not today.isoformat() < candidate["visit_date"] <= (today + timedelta(days=4)).isoformat()):
                raise UnknownSlot
            if target == row["slot_id"]:
                return
            if conn.execute("SELECT 1 FROM bookings WHERE slot_id = ?", (target,)).fetchone():
                raise Unavailable
            conn.execute("UPDATE bookings SET slot_id = ? WHERE reference = ?", (target, reference))
