# Sarv Clinic · مطب سرو

**A Persian, right-to-left appointment-booking prototype for a fictional internal medicine clinic.** Designed and built by [Aida Kabiri](https://github.com/Ayda8).

> This is a portfolio demo. It does not book real appointments or collect, store, or send patient information.

## Preview

![Sarv Clinic desktop preview, showing the Persian booking form with a selected date and time](docs/sarv-preview.webp)

## Try it

Download the repository and open `index.html`. No dependencies, build step, backend, or automatic external requests are needed in this static mode.

1. Choose a day and see the available sample times.
2. Select a time and review the exact appointment details.
3. Confirm the demo appointment, then start over to try another date.

## Run the database demo

From the repository folder, run `python backend/server.py` (or `py -3 backend/server.py` on Windows with Python 3.10+). Open **http://127.0.0.1:8000/**. No external Python packages are needed.

- The server seeds four days of fictional appointment times and one unavailable time per day. The seed varies by date and is repeatable.
- The same interface now shows unavailable times, saves a booking in SQLite, and returns a demo reference. Reloading does not free the slot.
- SQLite enforces one booking per slot. Concurrent requests for the same slot produce one successful booking and one `409 Conflict`.
- Data is stored locally in `.data/sarv.sqlite3`. Use `--db path/to/another.sqlite3` for a fresh demo. No patient information is collected.
- This is a local demo server, not a production deployment. GitHub Pages serves only the static mode; it cannot run the Python backend.

### API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/slots` | List the four-day schedule and availability |
| POST | `/api/bookings` | Accept `{"slot_id": 1}`; return a demo reference or a conflict |

## Design and engineering

- Responsive RTL interface with an original AI-generated editorial image of a fictional consultation, a locally hosted Persian typeface, and layouts for small screens.
- Localized Persian dates and Tehran time, using the browser’s built-in `Intl.DateTimeFormat`.
- Native radio inputs and keyboard focus styles. Selecting a different day clears the time; confirmation moves focus to the receipt.
- Plain HTML, CSS, and JavaScript. No server, personal data, analytics, or third-party scripts.

## Test

```sh
node --test
python -m unittest discover -s test -p 'test_*.py'
```

Tests cover booking state, seeded data, request validation, persistence, and concurrent attempts to book one slot.

## Publish to GitHub Pages

In this repository, go to **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/ (root)**, then save.

Vazirmatn is distributed under the [SIL Open Font License](assets/OFL-Vazirmatn.txt).
