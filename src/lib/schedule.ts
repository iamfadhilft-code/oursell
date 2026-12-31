export type WeekdayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export interface DaySchedule {
  open: string; // "HH:MM" 24-hour
  close: string; // "HH:MM" 24-hour
  closed?: boolean;
}

export type OperatingHoursMap = Record<WeekdayKey, DaySchedule>;

export interface LegacyOpeningHours {
  mon_fri: string;
  sat_sun: string;
}

export interface WeeklyScheduleRow {
  key: WeekdayKey;
  label: string;
  shortLabel: string;
  open: string;
  close: string;
  isClosed: boolean;
  rangeLabel: string;
  isToday: boolean;
  isOpenNow: boolean;
}

export interface IstParts {
  year: number;
  month: number;
  day: number;
  weekdayKey: WeekdayKey;
  weekdayLabel: string;
  hour: number;
  minute: number;
  second: number;
  formattedDate: string;
  formattedTime: string;
}

export type NewYearPhase = 'BEFORE' | 'COUNTDOWN' | 'FINAL_MINUTE' | 'LIVE' | 'ENDED';

export interface NewYear2027ScheduleState {
  phase: NewYearPhase;
  isActive: boolean;
  isNewYearLive: boolean;
  isFinalMinute: boolean;
  istDate: string;
  istClock: string;
  countdown: {
    hours: string;
    minutes: string;
    seconds: string;
    totalMs: number;
    isNewYearLive: boolean;
  };
}

export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';

// Exact scheduled 2027 activation window (IST / Asia/Kolkata, UTC+05:30):
// Activates Dec 31, 2026 11:00:00 PM IST -> Midnight Jan 1, 2027 12:00:00 AM IST -> Auto-reverts Jan 3, 2027 12:00:00 AM IST
export const NEW_YEAR_START_MS = Date.parse('2026-12-31T23:00:00+05:30');
export const NEW_YEAR_MIDNIGHT_MS = Date.parse('2027-01-01T00:00:00+05:30');
export const NEW_YEAR_END_MS = Date.parse('2027-01-03T00:00:00+05:30');

export const WEEKDAYS: ReadonlyArray<{ key: WeekdayKey; label: string; shortLabel: string }> = [
  { key: 'monday', label: 'Monday', shortLabel: 'Mon' },
  { key: 'tuesday', label: 'Tuesday', shortLabel: 'Tue' },
  { key: 'wednesday', label: 'Wednesday', shortLabel: 'Wed' },
  { key: 'thursday', label: 'Thursday', shortLabel: 'Thu' },
  { key: 'friday', label: 'Friday', shortLabel: 'Fri' },
  { key: 'saturday', label: 'Saturday', shortLabel: 'Sat' },
  { key: 'sunday', label: 'Sunday', shortLabel: 'Sun' },
];

export const DEFAULT_HOME_HOURS: OperatingHoursMap = {
  monday: { open: '08:00', close: '22:00', closed: false },
  tuesday: { open: '08:00', close: '22:00', closed: false },
  wednesday: { open: '08:00', close: '22:00', closed: false },
  thursday: { open: '08:00', close: '22:00', closed: false },
  friday: { open: '08:00', close: '22:00', closed: false },
  saturday: { open: '08:00', close: '22:30', closed: false },
  sunday: { open: '08:30', close: '22:30', closed: false },
};

export const DEFAULT_STORE_HOURS: OperatingHoursMap = {
  monday: { open: '09:00', close: '22:00', closed: false },
  tuesday: { open: '09:00', close: '22:00', closed: false },
  wednesday: { open: '09:00', close: '22:00', closed: false },
  thursday: { open: '09:00', close: '22:00', closed: false },
  friday: { open: '09:00', close: '22:00', closed: false },
  saturday: { open: '09:00', close: '23:00', closed: false },
  sunday: { open: '10:00', close: '21:00', closed: false },
};

const WEEKDAY_LOOKUP: Record<string, WeekdayKey> = {
  mon: 'monday',
  monday: 'monday',
  tue: 'tuesday',
  tuesday: 'tuesday',
  wed: 'wednesday',
  wednesday: 'wednesday',
  thu: 'thursday',
  thursday: 'thursday',
  fri: 'friday',
  friday: 'friday',
  sat: 'saturday',
  saturday: 'saturday',
  sun: 'sunday',
  sunday: 'sunday',
};

function parseMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return 0;
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return h * 60 + min;
}

export function formatTime12h(hhmm: string): string {
  const total = parseMinutes(hhmm);
  const h24 = Math.floor(total / 60);
  const min = total % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${period}`;
}

export function formatDayRange(day?: DaySchedule): string {
  if (!day || day.closed) return 'Closed';
  return `${formatTime12h(day.open)} - ${formatTime12h(day.close)}`;
}

export function getZonedNowParts(
  nowMs: number = Date.now(),
  timeZone: string = DEFAULT_TIME_ZONE
): IstParts {
  const d = new Date(nowMs);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);

  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;

  const weekdayRaw = (map.weekday || 'monday').toLowerCase();
  const weekdayKey: WeekdayKey = WEEKDAY_LOOKUP[weekdayRaw] || 'monday';
  const weekdayMeta = WEEKDAYS.find((w) => w.key === weekdayKey) || WEEKDAYS[0];

  const year = Number(map.year || 2026);
  const month = Number(map.month || 1);
  const day = Number(map.day || 1);
  const hour = Number(map.hour || 0) % 24;
  const minute = Number(map.minute || 0);
  const second = Number(map.second || 0);

  const formattedDate = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
  const formattedTime = new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(d);

  return {
    year,
    month,
    day,
    weekdayKey,
    weekdayLabel: weekdayMeta.label,
    hour,
    minute,
    second,
    formattedDate,
    formattedTime,
  };
}

export function getTodayWeekdayKey(
  nowMs: number = Date.now(),
  timeZone: string = DEFAULT_TIME_ZONE
): WeekdayKey {
  return getZonedNowParts(nowMs, timeZone).weekdayKey;
}

export function parseRangeStringToDaySchedule(rangeStr?: string): DaySchedule | null {
  if (!rangeStr) return null;
  const clean = rangeStr.trim();
  if (/^closed$/i.test(clean)) return { open: '09:00', close: '22:00', closed: true };
  const parts = clean.split(/\s*[-–—]\s*/);
  if (parts.length !== 2) return null;

  const parse12h = (val: string): string | null => {
    const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(val.trim());
    if (m) {
      let h = Number(m[1]) % 12;
      if (m[3].toUpperCase() === 'PM') h += 12;
      return `${String(h).padStart(2, '0')}:${m[2]}`;
    }
    const m24 = /^(\d{1,2}):(\d{2})$/.exec(val.trim());
    if (m24) {
      return `${String(Number(m24[1])).padStart(2, '0')}:${m24[2]}`;
    }
    return null;
  };

  const open = parse12h(parts[0]);
  const close = parse12h(parts[1]);
  if (!open || !close) return null;
  return { open, close, closed: false };
}

export function normalizeOperatingHours(
  raw: unknown,
  fallback: OperatingHoursMap = DEFAULT_STORE_HOURS
): OperatingHoursMap {
  const result: OperatingHoursMap = { ...fallback };
  if (!raw || typeof raw !== 'object') return result;

  const obj = raw as Record<string, any>;

  // Support legacy { mon_fri, sat_sun } format
  if (typeof obj.mon_fri === 'string' || typeof obj.sat_sun === 'string') {
    const mf = parseRangeStringToDaySchedule(obj.mon_fri);
    const ss = parseRangeStringToDaySchedule(obj.sat_sun);
    if (mf) {
      result.monday = { ...mf };
      result.tuesday = { ...mf };
      result.wednesday = { ...mf };
      result.thursday = { ...mf };
      result.friday = { ...mf };
    }
    if (ss) {
      result.saturday = { ...ss };
      result.sunday = { ...ss };
    }
  }

  for (const { key } of WEEKDAYS) {
    const entry = obj[key];
    if (entry && typeof entry === 'object' && typeof entry.open === 'string' && typeof entry.close === 'string') {
      result[key] = {
        open: entry.open,
        close: entry.close,
        closed: Boolean(entry.closed),
      };
    }
  }

  return result;
}

export function deriveLegacyOpeningHours(hours: OperatingHoursMap): LegacyOpeningHours {
  const mon = hours.monday;
  const sat = hours.saturday;
  return {
    mon_fri: formatDayRange(mon),
    sat_sun: formatDayRange(sat),
  };
}

export function isScheduleOpenAt(day: DaySchedule | undefined, currentMinutes: number): boolean {
  if (!day || day.closed) return false;
  const openMin = parseMinutes(day.open);
  const closeMin = parseMinutes(day.close);
  if (openMin === closeMin) return true; // 24h
  if (closeMin > openMin) {
    return currentMinutes >= openMin && currentMinutes < closeMin;
  }
  // Overnight window (e.g. 20:00 - 02:00)
  return currentMinutes >= openMin || currentMinutes < closeMin;
}

export function isStoreOpenNow(
  rawHours: unknown,
  nowMs: number = Date.now(),
  timeZone: string = DEFAULT_TIME_ZONE,
  fallback: OperatingHoursMap = DEFAULT_STORE_HOURS
): { isOpen: boolean; todayKey: WeekdayKey; todayLabel: string; rangeLabel: string; statusText: string } {
  const hours = normalizeOperatingHours(rawHours, fallback);
  const parts = getZonedNowParts(nowMs, timeZone);
  const currentMinutes = parts.hour * 60 + parts.minute;
  const todaySchedule = hours[parts.weekdayKey];
  const isOpen = isScheduleOpenAt(todaySchedule, currentMinutes);
  const rangeLabel = formatDayRange(todaySchedule);

  return {
    isOpen,
    todayKey: parts.weekdayKey,
    todayLabel: parts.weekdayLabel,
    rangeLabel,
    statusText: todaySchedule?.closed ? 'Closed today' : isOpen ? 'Open now' : 'Closed now',
  };
}

export function buildWeeklyScheduleRows(
  rawHours: unknown,
  nowMs: number = Date.now(),
  timeZone: string = DEFAULT_TIME_ZONE,
  fallback: OperatingHoursMap = DEFAULT_STORE_HOURS
): WeeklyScheduleRow[] {
  const hours = normalizeOperatingHours(rawHours, fallback);
  const parts = getZonedNowParts(nowMs, timeZone);
  const currentMinutes = parts.hour * 60 + parts.minute;

  return WEEKDAYS.map(({ key, label, shortLabel }) => {
    const day = hours[key];
    const isToday = key === parts.weekdayKey;
    const isClosed = Boolean(day?.closed);
    return {
      key,
      label,
      shortLabel,
      open: day?.open || '09:00',
      close: day?.close || '22:00',
      isClosed,
      rangeLabel: formatDayRange(day),
      isToday,
      isOpenNow: isToday ? isScheduleOpenAt(day, currentMinutes) : false,
    };
  });
}

export function evaluateNewYear2027Schedule(nowMs: number = Date.now()): NewYear2027ScheduleState {
  const parts = getZonedNowParts(nowMs, DEFAULT_TIME_ZONE);
  const diffMs = Math.max(0, NEW_YEAR_MIDNIGHT_MS - nowMs);
  const isNewYearLive = nowMs >= NEW_YEAR_MIDNIGHT_MS;
  const isActive = nowMs >= NEW_YEAR_START_MS && nowMs < NEW_YEAR_END_MS;
  const isFinalMinute = isActive && !isNewYearLive && diffMs > 0 && diffMs <= 60_000;

  let phase: NewYearPhase = 'BEFORE';
  if (nowMs >= NEW_YEAR_END_MS) {
    phase = 'ENDED';
  } else if (nowMs >= NEW_YEAR_MIDNIGHT_MS) {
    phase = 'LIVE';
  } else if (isFinalMinute) {
    phase = 'FINAL_MINUTE';
  } else if (nowMs >= NEW_YEAR_START_MS) {
    phase = 'COUNTDOWN';
  }

  const totalSec = Math.floor(diffMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  return {
    phase,
    isActive,
    isNewYearLive,
    isFinalMinute,
    istDate: parts.formattedDate,
    istClock: parts.formattedTime,
    countdown: {
      hours: String(hours).padStart(2, '0'),
      minutes: String(minutes).padStart(2, '0'),
      seconds: String(seconds).padStart(2, '0'),
      totalMs: diffMs,
      isNewYearLive,
    },
  };
}
