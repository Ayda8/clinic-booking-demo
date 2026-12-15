export const REFRESH_MS = 15000;

export function nextSevenDays(today) {
  const start = Date.parse(today + 'T00:00:00Z');
  return Array.from({ length: 7 }, (_, i) =>
    new Date(start + (i + 1) * 86400000).toISOString().slice(0, 10));
}

export function matchesProvider(slots, provider) {
  return provider ? slots.filter(row => row.provider === provider) : slots;
}

export function dailySchedule(slots, date, status) {
  const day = slots.filter(row => row.visit_date === date);
  const free = day.filter(row => row.available).length;
  return {
    total: day.length,
    free,
    booked: day.length - free,
    visible: day.filter(row => !status || row.available === (status === 'free'))
      .sort((a, b) => a.visit_time.localeCompare(b.visit_time)),
  };
}

export async function loadSchedule(journey, signal, request = fetch) {
  const groups = await Promise.all([...journey.doctors.keys()].map(async provider => {
    let slots;
    if (journey.db) {
      const response = await request('./api/slots?doctor=' + encodeURIComponent(provider),
        { cache: 'no-store', signal });
      if (!response.ok) throw new Error('Schedule unavailable');
      slots = (await response.json()).slots;
    } else {
      slots = journey.sampleSlots(provider);
    }
    return slots.map(({id, visit_date, visit_time, available}) =>
      ({id, visit_date, visit_time, available, provider}));
  }));
  return groups.flat();
}
