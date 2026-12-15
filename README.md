# Sarv Clinic · مطب سرو

**A Persian, right-to-left appointment-booking prototype for a fictional internal medicine clinic.** Designed and built by [Aida Kabiri](https://github.com/Ayda8).

> This is a portfolio demo. It does not book real appointments or collect, store, or send patient information.

## Preview

![Clinician selection page with service icons for internal medicine, follow-up, and lab results](docs/doctor-selection.webp)

![Sarv Clinic homepage with the Free consultation shortcut](docs/home-consultation.webp)

![Reception dashboard showing the daily schedule and booking filters](docs/reception-dashboard.webp)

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

Open [Reception](reception.html) from the home-page footer. The schedule can be filtered by day, physician or free consultation, and booking status. The three counters summarize the selected day and service; the status filter narrows the rows only. In database mode, use **Refresh schedule** after making or cancelling a booking. Static mode uses clearly labeled sample data. This portfolio view displays only times, service names, and occupancy; no patient records or tracking codes are shown. It is not a production staff portal.

### API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/slots?doctor=internal` | List the clinician’s four-day schedule and availability |
| POST | `/api/bookings` | Accept `{"slot_id": 1}`; return a demo reference or a conflict |
| GET | `/api/bookings/{reference}` | Retrieve a stored demo receipt by its random code |
| POST | `/api/bookings/{reference}/reschedule` | Accept `{"slot_id": 2}` and move the booking atomically |
| POST | `/api/bookings/{reference}/cancel` | Accept `{}`, cancel the booking, and free the slot |

## Design and engineering

- Responsive RTL interface with a warm sage-and-cream palette, a decorative wave, a locally hosted Persian typeface, and layouts for small screens.
- Localized Persian dates and Tehran time, using the browser’s built-in `Intl.DateTimeFormat`.
- Native radio inputs and keyboard focus styles. Selecting a different day clears the time; confirmation opens a dedicated receipt page.
- Plain HTML, CSS, and JavaScript on the frontend; Python and SQLite for the optional local demo backend. No personal data, analytics, or third-party scripts.

## Test

```sh
node --test
python -m unittest discover -s test -p 'test_*.py'
```

Tests cover clinician schedules, mock payment failure and success, receipt lookup, input validation, concurrent attempts to book one slot, overlapping clinician schedules, and preservation of existing bookings during migration.

## Publish to GitHub Pages

In this repository, go to **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/ (root)**, then save.

Vazirmatn is distributed under the [SIL Open Font License](assets/OFL-Vazirmatn.txt).
