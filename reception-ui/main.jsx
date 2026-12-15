import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { REFRESH_MS, nextSevenDays, matchesProvider, dailySchedule, loadSchedule } from './schedule.mjs';

const J = sarvJourney; // Shared provider list and Tehran calendar, loaded before this bundle.
const providers = [...J.doctors.keys()];
const providerLabel = provider => J.doctors.get(provider).free
  ? 'مشاورهٔ رایگان · پذیرش' : J.doctors.get(provider).name;
const digit = n => J.digits(String(n));
const date = day => new Date(day + 'T09:00:00Z');
const formatter = options => new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'Asia/Tehran', ...options
});
const weekday = formatter({weekday: 'long'});
const brief = formatter({day: 'numeric', month: 'long'});
const full = formatter({weekday: 'long', day: 'numeric', month: 'long'});
const clock = formatter({hour: '2-digit', minute: '2-digit'});

function useSchedule() {
  const [schedule, setSchedule] = useState({slots: null, updated: null, error: false, busy: true});
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function sync() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      setSchedule(previous => ({...previous, busy: true}));
      try {
        const slots = await loadSchedule(J, controller.signal);
        if (!controller.signal.aborted) setSchedule({slots, updated: new Date(), error: false, busy: false});
      } catch {
        if (!controller.signal.aborted) setSchedule(previous => ({...previous, error: true, busy: false}));
      } finally {
        pending = false;
      }
    }
    function syncVisible() {
      if (document.visibilityState === 'visible') sync();
    }
    sync();
    if (!J.db) return () => controller.abort();
    const interval = setInterval(syncVisible, REFRESH_MS);
    document.addEventListener('visibilitychange', syncVisible);
    window.addEventListener('focus', syncVisible);
    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', syncVisible);
      window.removeEventListener('focus', syncVisible);
    };
  }, [revision]);
  return {...schedule, refresh};
}

function Week({days, selected, onSelect, slots}) {
  return <div className="reception-week" role="group" aria-label="انتخاب روز از هفت روز آینده">
    {days.map(day => {
      const count = slots ? dailySchedule(slots, day, '').total : null;
      return <button type="button" key={day} aria-pressed={selected === day}
        className="reception-day" onClick={() => onSelect(day)}>
        <strong>{weekday.format(date(day))}</strong>
        <span>{brief.format(date(day))}</span>
        <small>{count === null ? '—' : count ? digit(count) + ' نوبت' : 'بدون برنامه'}</small>
      </button>;
    })}
  </div>;
}

function ScheduleTable({rows}) {
  return <div className="reception-table" id="schedule-table">
    <table aria-labelledby="schedule-title">
      <thead><tr><th scope="col">ساعت</th><th scope="col">پزشک یا خدمت</th><th scope="col">وضعیت</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.provider + ':' + row.id}>
        <td>{digit(row.visit_time)}</td><td>{providerLabel(row.provider)}</td>
        <td><span className={'badge' + (row.available ? '' : ' is-booked')}>{row.available ? 'آزاد' : 'رزروشده'}</span></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function ReceptionDashboard() {
  const {slots, updated, busy, error, refresh} = useSchedule();
  const [day, setDay] = useState('');
  const [provider, setProvider] = useState('');
  const [status, setStatus] = useState('');
  const days = nextSevenDays(J.dateISO(new Date()));
  const selected = days.includes(day) ? day : days[0];
  const providerSlots = slots ? matchesProvider(slots, provider) : null;
  const daily = dailySchedule(providerSlots ?? [], selected, status);
  const message = error ? (slots
    ? 'تازه‌سازی ناموفق بود. آخرین برنامهٔ دریافت‌شده نمایش داده می‌شود.'
    : 'برنامه دریافت نشد. دوباره تازه‌سازی کنید.')
    : !slots ? 'در حال بارگیری برنامه…'
    : !daily.total ? 'برای این روز و خدمت برنامه‌ای ثبت نشده است.'
    : daily.visible.length ? digit(daily.visible.length) + ' نوبت مطابق فیلترها.'
    : 'هیچ نوبتی مطابق وضعیت انتخاب‌شده نیست.';

  return <>
    <section className="panel reception-calendar" aria-labelledby="week-title">
      <div className="reception-toolbar">
        <div><p className="kicker">وقت تهران · {J.db ? 'دیتابیس دمو' : 'نسخهٔ آفلاین'}</p>
          <h2 id="week-title">تقویم هفت روز آینده</h2></div>
        {J.db && <button type="button" className="secondary" id="refresh-schedule"
          disabled={busy} onClick={refresh}>تازه‌سازی برنامه</button>}
      </div>
      <Week days={days} selected={selected} onSelect={setDay} slots={providerSlots}/>
      <p className="sub reception-sync">{J.db
        ? 'در حالت دیتابیس، پنل باز هر ۱۵ ثانیه و هنگام بازگشت به صفحه تازه‌سازی می‌شود.'
        : 'داده‌ها نمونه‌اند؛ رزرو یا لغو در نسخهٔ آفلاین جدول را عوض نمی‌کند.'}
        {J.db && updated && <> آخرین همگام‌سازی: <time dateTime={updated.toISOString()}>{clock.format(updated)}</time>.</>}
      </p>
    </section>
    <div className="reception-metrics" aria-label="خلاصهٔ روز و خدمت انتخاب‌شده">
      {[['total-slots', 'کل زمان‌ها', daily.total], ['booked-slots', 'رزروشده', daily.booked],
        ['free-slots', 'آزاد', daily.free]].map(([id, title, value]) =>
        <div className="panel" key={id}><span>{title}</span><strong id={id}>{slots ? digit(value) : '—'}</strong></div>)}
    </div>
    <section className="panel" aria-labelledby="schedule-title">
      <p className="kicker">جزئیات روز انتخاب‌شده</p>
      <h2 id="schedule-title">برنامهٔ {full.format(date(selected))}</h2>
      <div className="reception-filters">
        <label>پزشک یا خدمت <select id="schedule-provider" value={provider} onChange={event => setProvider(event.target.value)}>
          <option value="">همهٔ خدمات</option>{providers.map(key => <option key={key} value={key}>{providerLabel(key)}</option>)}
        </select></label>
        <label>وضعیت <select id="schedule-status" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">همه</option><option value="booked">رزروشده</option><option value="free">آزاد</option>
        </select></label>
      </div>
      <p className="notice" id="schedule-message" role="status">{message}</p>
      {daily.visible.length > 0 && <ScheduleTable rows={daily.visible}/>}
    </section>
  </>;
}

if (J.db) document.getElementById('mode-label').textContent = 'دموی دیتابیس';
createRoot(document.getElementById('reception-root')).render(<ReceptionDashboard/>);
