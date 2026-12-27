# Sarv Clinic · مطب سرو

![Sarv Clinic — healthcare product case study](docs/branding/hero.svg)

**A Persian, right-to-left appointment-booking prototype for a fictional internal medicine clinic.** Designed and built by [Aida Kabiri](https://github.com/Ayda8).

> This is a portfolio demo. It does not book real appointments or collect, store, or send patient information.

**Tech stack:** [React reception dashboard](reception-ui/main.jsx) · Python · SQLite · HTML, CSS & JavaScript

## Product case study

**Problem:** make a fictional clinic's appointment journey understandable in Persian, from clinician selection to receipt and self-service changes.

**Approach:** a lightweight RTL public interface, a separate React reception dashboard, and an optional local database backend. The demo deliberately avoids patient records and real payments.

**Engineering focus:** atomic reservations, concurrent booking protection, localization, and a dependency-light local setup.

## Product walkthrough

### 01 · Choose a clinician

![Clinician selection page with service icons for internal medicine, follow-up, and lab results](docs/doctor-selection.webp)

### 02 · Explore services and free intake

![Sarv Clinic homepage with the Free consultation shortcut](docs/home-consultation.webp)

### 03 · Reception operations

![React reception dashboard showing the seven-day calendar and booking filters](docs/reception-dashboard.webp)

### 04 · Simulated payment review

![Simulated payment review page for Sarv Clinic](docs/payment-review.webp)

## Try it

Download the repository and open `index.html`. No dependencies, build step, backend, or automatic external requests are needed in this static mode.

1. Pick a fictional clinician in the directory.
2. Choose a day and available time, then review the appointment and example price.
3. Simulate a successful or failed payment. No cards, payment provider, or money are involved.
4. View the demo receipt with its tracking code. Static mode does not save appointments.
5. To try the free 10-minute intake consultation instead, choose **مشاورهٔ رایگان** from the homepage. Pick a slot and confirm directly for a receipt; there is no payment step. This sample call explains clinic services, not medical care.
6. In database mode, enter the code on **Manage appointment** or use the receipt link to view, reschedule, or cancel.

## Run the database demo

From the repository folder, run `python backend/server.py` (or `py -3 backend/server.py` on Windows with Python 3.10+). Open **http://127.0.0.1:8000/**. No external Python packages are needed.

- The server seeds four days of fictional slots for each of the three clinicians and the free intake consultation. Slots belong to an explicit provider and are unique per provider, date, and time. For example, two clinicians can independently offer 10:40. Existing local databases migrate automatically on startup, retaining slot IDs and active and cancelled booking references.
- The same interface now shows unavailable times, saves a booking in SQLite, and returns a demo reference. Reloading does not free the slot.
- SQLite enforces one booking per slot. Concurrent requests for the same slot produce one successful booking and one `409 Conflict`.
- Data is stored locally in `.data/sarv.sqlite3`. Use `--db path/to/another.sqlite3` for a fresh demo. No patient information is collected.
- This is a local demo server, not a production deployment. GitHub Pages serves only the static mode; it cannot run the Python backend.

### Manage an appointment

The local database mode has a self-service page (`manage.html`). A confirmed demo booking can move to an available slot with the same clinician without changing its code. Failed moves preserve the original booking. Cancellation keeps a cancelled receipt and releases the slot. The tracking code grants access in this localhost demo; this is not a production authentication model.

### Reception dashboard

Open [Reception](reception.html) from the home-page footer. Its React dashboard shows the next seven days in the Persian calendar; the demo API still seeds only four days, so the remaining days show no schedule. Pick a day and filter by provider or status. The counters show the selected day's totals for that provider, regardless of status filter.

In local database mode, the dashboard refreshes automatically every 15 seconds while visible and whenever you return to it. After a reservation, reschedule, or cancellation, the updated availability appears without reloading the page. **Refresh schedule** is also available. Static mode shows sample data and does not synchronize bookings. No patient records or tracking codes are shown; this is not a production staff portal.

Visitors do not need Node.js or a CDN. Only the reception page loads the prebuilt React bundle. To rebuild it after editing `reception-ui/`:

```sh
cd reception-ui
npm ci
npm run build
```

### Develop on Windows

Open the repository folder (the one containing `index.html`) in your editor, then run this in its terminal:

```powershell
py -3 backend/server.py
```

Open **http://127.0.0.1:8000/** for the booking flow or **http://127.0.0.1:8000/reception.html** for reception. Leave this terminal running. Editing the public `.html` files or `assets/site.css` only requires a browser refresh.

For React changes, edit `reception-ui/main.jsx` (components) or `reception-ui/schedule.mjs` (calendar and filtering). Install Node.js with npm if you don't have it, then run the following in a second terminal opened at the repository root:

```powershell
cd reception-ui
npm.cmd ci
npm.cmd run build
```

Run `npm.cmd ci` on initial setup and again when `package-lock.json` changes. After each React edit, rebuild and refresh the reception page. Do not edit `assets/reception.js` directly: it is generated. When committing React changes, include the source and the rebuilt bundle so the demo still opens without Node.js.

### API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/slots?doctor=internal` | List the clinician’s four-day schedule and availability |
| POST | `/api/bookings` | Accept `{"slot_id": 1}`; return a demo reference or a conflict |
| GET | `/api/bookings/{reference}` | Retrieve a stored demo receipt by its random code |
| POST | `/api/bookings/{reference}/reschedule` | Accept `{"slot_id": 2}` and move the booking atomically |
| POST | `/api/bookings/{reference}/cancel` | Accept `{}`, cancel the booking, and free the slot |

## System architecture

![Public booking and React reception connect to the Python HTTP API and SQLite persistence in local database mode](docs/branding/architecture.svg)

## Backend structure

The local demo separates its HTTP layer from persistence and shared scheduling settings without adding dependencies:

- `backend/server.py`: HTTP routes, request validation, static assets, and command-line entry point.
- `backend/storage.py`: SQLite connections, migration, slot generation, atomic booking and cancellation.
- `backend/settings.py`: fictional provider schedules and Tehran timezone.
- `backend/schema.sql`: database constraints and tables.

Both `python backend/server.py` and `python -m backend.server` start the same local demo. The public API, database format, and static mode are unchanged.

## Design and engineering

- Responsive RTL interface with a light blue and lilac palette, a decorative wave, a locally hosted Persian typeface, and layouts for small screens.
- Localized Persian dates and Tehran time, using the browser’s built-in `Intl.DateTimeFormat`.
- Native radio inputs and keyboard focus styles. Selecting a different day clears the time; confirmation opens a dedicated receipt page.
- Plain HTML, CSS, and JavaScript for the public booking flow; React for reception; Python and SQLite for the optional local demo backend. No personal data, analytics, or network-loaded dependencies.

## Engineering trade-offs

- **Consistency:** database constraints and atomic writes prevent duplicate reservations; failed reschedules preserve the original booking.
- **Deployment:** static mode is easy to distribute but cannot persist reservations. Local database mode supports persistence without external services.
- **Production boundary:** tracking-code access, fictional schedules and mock payments are deliberate demo constraints, not production healthcare security or compliance guarantees.

## Test

```sh
node --test
python -m unittest discover -s test -p 'test_*.py'
```

Tests cover the reception calendar and filter totals, clinician schedules, mock payment failure and success, receipt lookup, input validation, concurrent attempts to book one slot, overlapping clinician schedules, and preservation of existing bookings during migration.

## Publish to GitHub Pages

In this repository, go to **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/ (root)**, then save.

Vazirmatn is distributed under the [SIL Open Font License](assets/OFL-Vazirmatn.txt).
