CREATE TABLE IF NOT EXISTS slots (
    id INTEGER PRIMARY KEY,
    provider_id TEXT NOT NULL,
    visit_date TEXT NOT NULL,
    visit_time TEXT NOT NULL,
    UNIQUE (provider_id, visit_date, visit_time)
);

CREATE TABLE IF NOT EXISTS bookings (
    slot_id INTEGER PRIMARY KEY REFERENCES slots(id),
    reference TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    source TEXT NOT NULL CHECK (source IN ('seed', 'demo'))
);

CREATE TABLE IF NOT EXISTS cancelled_bookings (
    reference TEXT PRIMARY KEY,
    slot_id INTEGER NOT NULL REFERENCES slots(id),
    cancelled_at TEXT NOT NULL DEFAULT (datetime('now'))
);
