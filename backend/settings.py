"""Shared calendar and fictional provider schedules."""

from datetime import timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

try:
    TEHRAN = ZoneInfo("Asia/Tehran")
except ZoneInfoNotFoundError:  # Python on Windows may lack the IANA database.
    TEHRAN = timezone(timedelta(hours=3, minutes=30))

# The second time in each demo schedule is seeded as occupied.
DOCTORS = {
    "consult": ("08:00", "08:10", "08:20", "08:30"),
    "internal": ("09:00", "09:20", "10:00", "10:40"),
    "followup": ("14:00", "14:20", "15:00", "15:40", "10:40"),
    "results": ("17:20", "17:40", "18:00", "18:40"),
}
