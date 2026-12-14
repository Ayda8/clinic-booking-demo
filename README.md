# Sarv Clinic · مطب سرو

**A Persian, right-to-left appointment-booking prototype for a fictional internal medicine clinic.** Designed and built by [Aida Kabiri](https://github.com/Ayda8).

> This is a portfolio demo. It does not book real appointments or collect, store, or send patient information.

## Preview

![Sarv Clinic desktop preview, showing the Persian booking form with a selected date and time](docs/sarv-preview.webp)

## Try it

Download the repository and open `index.html`. No dependencies, build step, backend, or external requests are needed to run it.

1. Choose a day and see the available sample times.
2. Select a time and review the exact appointment details.
3. Confirm the demo appointment, then start over to try another date.

## Design and engineering

- Responsive RTL interface with an original calendar illustration, a locally hosted Persian typeface, and layouts for small screens.
- Localized Persian dates and Tehran time, using the browser’s built-in `Intl.DateTimeFormat`.
- Native radio inputs and keyboard focus styles. Selecting a different day clears the time; confirmation moves focus to the receipt.
- Plain HTML, CSS, and JavaScript. No server, personal data, analytics, or third-party scripts.

## Test

```sh
node --test
```

The tests cover the booking state transitions, guard against invalid day/time combinations, and check confirmation and reset behavior.

## Publish to GitHub Pages

In this repository, go to **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/ (root)**, then save.

Vazirmatn is distributed under the [SIL Open Font License](assets/OFL-Vazirmatn.txt).
