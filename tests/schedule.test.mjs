import test from 'node:test';
import assert from 'node:assert/strict';

// Load TypeScript module directly via Node type-stripping (Node 22+)
const schedule = await import('../src/lib/schedule.ts');

const {
  DEFAULT_HOME_HOURS,
  DEFAULT_STORE_HOURS,
  NEW_YEAR_START_MS,
  NEW_YEAR_MIDNIGHT_MS,
  NEW_YEAR_END_MS,
  getZonedNowParts,
  getTodayWeekdayKey,
  formatTime12h,
  normalizeOperatingHours,
  deriveLegacyOpeningHours,
  isStoreOpenNow,
  buildWeeklyScheduleRows,
  evaluateNewYear2027Schedule,
} = schedule;

test('formatTime12h converts 24h strings accurately', () => {
  assert.equal(formatTime12h('00:00'), '12:00 AM');
  assert.equal(formatTime12h('08:00'), '08:00 AM');
  assert.equal(formatTime12h('12:00'), '12:00 PM');
  assert.equal(formatTime12h('22:30'), '10:30 PM');
  assert.equal(formatTime12h('23:59'), '11:59 PM');
});

test('Day-by-day IST weekday transition simulation (Mon -> Tue -> Wed -> Thu -> Fri -> Sat -> Sun)', () => {
  const days = [
    { iso: '2026-12-28T12:00:00+05:30', key: 'monday', label: 'Monday', date: '28/12/2026' },
    { iso: '2026-12-29T12:00:00+05:30', key: 'tuesday', label: 'Tuesday', date: '29/12/2026' },
    { iso: '2026-12-30T12:00:00+05:30', key: 'wednesday', label: 'Wednesday', date: '30/12/2026' },
    { iso: '2026-12-31T12:00:00+05:30', key: 'thursday', label: 'Thursday', date: '31/12/2026' },
    { iso: '2027-01-01T12:00:00+05:30', key: 'friday', label: 'Friday', date: '01/01/2027' },
    { iso: '2027-01-02T12:00:00+05:30', key: 'saturday', label: 'Saturday', date: '02/01/2027' },
    { iso: '2027-01-03T12:00:00+05:30', key: 'sunday', label: 'Sunday', date: '03/01/2027' },
  ];

  for (const d of days) {
    const ms = Date.parse(d.iso);
    const parts = getZonedNowParts(ms);
    assert.equal(parts.weekdayKey, d.key, `${d.iso} should be ${d.key}`);
    assert.equal(parts.weekdayLabel, d.label);
    assert.equal(parts.formattedDate, d.date);

    const rows = buildWeeklyScheduleRows(DEFAULT_HOME_HOURS, ms);
    const todayRows = rows.filter((r) => r.isToday);
    assert.equal(todayRows.length, 1, `Exactly one row should be marked TODAY for ${d.iso}`);
    assert.equal(todayRows[0].key, d.key, `TODAY row should match ${d.key}`);
    assert.equal(todayRows[0].isOpenNow, true, `Midday should be open for ${d.key}`);
  }
});

test('Exact IST midnight rollover switches day cleanly from Thursday to Friday', () => {
  const beforeMidnight = Date.parse('2026-12-31T23:59:59+05:30'); // 18:29:59 UTC
  const atMidnight = Date.parse('2027-01-01T00:00:00+05:30');     // 18:30:00 UTC

  assert.equal(getTodayWeekdayKey(beforeMidnight), 'thursday');
  assert.equal(getZonedNowParts(beforeMidnight).formattedDate, '31/12/2026');

  assert.equal(getTodayWeekdayKey(atMidnight), 'friday');
  assert.equal(getZonedNowParts(atMidnight).formattedDate, '01/01/2027');
});

test('Open/closed logic handles boundaries, closed days, and overnight schedules', () => {
  // DEFAULT_HOME_HOURS Thursday: 08:00 - 22:00
  assert.equal(isStoreOpenNow(DEFAULT_HOME_HOURS, Date.parse('2026-12-31T07:59:00+05:30')).isOpen, false);
  assert.equal(isStoreOpenNow(DEFAULT_HOME_HOURS, Date.parse('2026-12-31T08:00:00+05:30')).isOpen, true);
  assert.equal(isStoreOpenNow(DEFAULT_HOME_HOURS, Date.parse('2026-12-31T21:59:00+05:30')).isOpen, true);
  assert.equal(isStoreOpenNow(DEFAULT_HOME_HOURS, Date.parse('2026-12-31T22:00:00+05:30')).isOpen, false);

  // Closed day
  const closedThursday = {
    ...DEFAULT_STORE_HOURS,
    thursday: { open: '09:00', close: '22:00', closed: true },
  };
  const closedCheck = isStoreOpenNow(closedThursday, Date.parse('2026-12-31T14:00:00+05:30'));
  assert.equal(closedCheck.isOpen, false);
  assert.equal(closedCheck.statusText, 'Closed today');

  // Overnight schedule: 20:00 - 02:00
  const overnight = {
    ...DEFAULT_STORE_HOURS,
    thursday: { open: '20:00', close: '02:00', closed: false },
  };
  assert.equal(isStoreOpenNow(overnight, Date.parse('2026-12-31T23:30:00+05:30')).isOpen, true);
  assert.equal(isStoreOpenNow(overnight, Date.parse('2026-12-31T01:30:00+05:30')).isOpen, true);
  assert.equal(isStoreOpenNow(overnight, Date.parse('2026-12-31T12:00:00+05:30')).isOpen, false);
});

test('normalizeOperatingHours and deriveLegacyOpeningHours stay synchronized', () => {
  const fromLegacy = normalizeOperatingHours({
    mon_fri: '09:00 AM - 10:00 PM',
    sat_sun: '09:00 AM - 10:30 PM',
  });
  assert.equal(fromLegacy.monday.open, '09:00');
  assert.equal(fromLegacy.monday.close, '22:00');
  assert.equal(fromLegacy.saturday.open, '09:00');
  assert.equal(fromLegacy.saturday.close, '22:30');

  const derived = deriveLegacyOpeningHours(fromLegacy);
  assert.equal(derived.mon_fri, '09:00 AM - 10:00 PM');
  assert.equal(derived.sat_sun, '09:00 AM - 10:30 PM');
});

test('2027 New Year schedule transitions accurately across every phase', () => {
  const before = evaluateNewYear2027Schedule(NEW_YEAR_START_MS - 1000);
  assert.equal(before.phase, 'BEFORE');
  assert.equal(before.isActive, false);
  assert.equal(before.isNewYearLive, false);

  const countdownStart = evaluateNewYear2027Schedule(NEW_YEAR_START_MS);
  assert.equal(countdownStart.phase, 'COUNTDOWN');
  assert.equal(countdownStart.isActive, true);
  assert.equal(countdownStart.isNewYearLive, false);
  assert.equal(countdownStart.countdown.hours, '01');
  assert.equal(countdownStart.countdown.minutes, '00');
  assert.equal(countdownStart.countdown.seconds, '00');

  const finalMinute = evaluateNewYear2027Schedule(NEW_YEAR_MIDNIGHT_MS - 30_000);
  assert.equal(finalMinute.phase, 'FINAL_MINUTE');
  assert.equal(finalMinute.isActive, true);
  assert.equal(finalMinute.isFinalMinute, true);
  assert.equal(finalMinute.countdown.seconds, '30');

  const midnight = evaluateNewYear2027Schedule(NEW_YEAR_MIDNIGHT_MS);
  assert.equal(midnight.phase, 'LIVE');
  assert.equal(midnight.isActive, true);
  assert.equal(midnight.isNewYearLive, true);
  assert.equal(midnight.countdown.totalMs, 0);

  const day2 = evaluateNewYear2027Schedule(Date.parse('2027-01-02T15:00:00+05:30'));
  assert.equal(day2.phase, 'LIVE');
  assert.equal(day2.isActive, true);

  const ended = evaluateNewYear2027Schedule(NEW_YEAR_END_MS);
  assert.equal(ended.phase, 'ENDED');
  assert.equal(ended.isActive, false);
});
