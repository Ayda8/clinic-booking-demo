import test from 'node:test';
import assert from 'node:assert/strict';
import {dailySchedule, nextSevenDays, matchesProvider, loadSchedule} from '../reception-ui/schedule.mjs';

const first = '2026-12-31';
const later = '2027-01-01';
const slot = (id, visit_date, visit_time, available) => ({id, visit_date, visit_time, available});

test('rolling calendar has seven Tehran-date keys across a year boundary', () => {
  assert.deepEqual(nextSevenDays('2026-12-30'), [
    first, later, '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06'
  ]);
});

test('provider filters affect summaries, but status filters only affect table rows', () => {
  const data = [
    {...slot(1, first, '10:40', true), provider: 'internal'},
    {...slot(2, first, '09:00', true), provider: 'internal'},
    {...slot(3, first, '09:20', false), provider: 'internal'},
    {...slot(4, first, '10:40', false), provider: 'followup'},
  ];
  const internal = matchesProvider(data, 'internal');
  assert.deepEqual(dailySchedule(internal, first, 'free'), {
    total: 3, booked: 1, free: 2, visible: [data[1], data[0]]
  });
  assert.deepEqual(dailySchedule(data, later, ''), {total: 0, booked: 0, free: 0, visible: []});
});

test('each refresh reads new occupancy and never exposes unrelated API fields', async () => {
  const signal = new AbortController().signal;
  const journey = {db: true, doctors: new Map([['internal', {}]])};
  let rows = [slot(1, first, '10:40', false), slot(2, later, '10:40', true)];
  const request = async (url, options) => {
    assert.equal(url, './api/slots?doctor=internal');
    assert.deepEqual(options, { cache: 'no-store', signal });
    return {ok: true, json: async () => ({slots: rows.map(row => ({...row, reference: 'not-public'}))})};
  };
  let data = await loadSchedule(journey, signal, request);
  assert.equal(dailySchedule(data, first, '').booked, 1);
  assert.equal('reference' in data[0], false);
  rows = [slot(1, first, '10:40', true), slot(2, later, '10:40', false)];
  data = await loadSchedule(journey, signal, request);
  assert.equal(dailySchedule(data, first, '').booked, 0);
  assert.equal(dailySchedule(data, later, '').booked, 1);
  rows[1].available = true;
  assert.equal(dailySchedule(await loadSchedule(journey, signal, request), later, '').booked, 0);
});

test('static sample mode stays offline', async () => {
  const journey = {db: false, doctors: new Map([['consult', {}]]),
    sampleSlots: key => [slot(key, first, '08:00', true)]};
  assert.deepEqual(await loadSchedule(journey, undefined, () => assert.fail('unexpected network request')),
    [{...slot('consult', first, '08:00', true), provider: 'consult'}]);
});
