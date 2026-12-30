export const IST_TIMEZONE = 'Asia/Kolkata';
export const ATTENDANCE_START_MINUTES = 8 * 60; // 08:00 AM IST
export const ATTENDANCE_END_MINUTES = 15 * 60; // 03:00 PM IST

export type WindowState = 'BEFORE_OPEN' | 'OPEN' | 'CLOSED';

export interface KolkataTimeInfo {
  dateStr: string; // YYYY-MM-DD
  displayDate: string; // e.g. 29 December 2026
  time24: string; // HH:mm
  hour: number;
  minute: number;
  totalMinutes: number;
  windowState: WindowState;
}

export function getKolkataNow(now: Date = new Date()): KolkataTimeInfo {
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const year = dateParts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = dateParts.find((p) => p.type === 'month')?.value ?? '01';
  const day = dateParts.find((p) => p.type === 'day')?.value ?? '01';
  const dateStr = `${year}-${month}-${day}`;

  const rawHour = Number(timeParts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(timeParts.find((p) => p.type === 'minute')?.value ?? '0');
  const totalMinutes = hour * 60 + minute;

  let windowState: WindowState = 'OPEN';
  if (totalMinutes < ATTENDANCE_START_MINUTES) {
    windowState = 'BEFORE_OPEN';
  } else if (totalMinutes >= ATTENDANCE_END_MINUTES) {
    windowState = 'CLOSED';
  }

  return {
    dateStr,
    displayDate: formatDisplayDate(dateStr),
    time24: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    hour,
    minute,
    totalMinutes,
    windowState,
  };
}

export function formatDisplayDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(utcDate);
}

export function formatIstDateFromTimestamp(ts: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ts);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getPastKolkataDates(days: number, endDateStr?: string): string[] {
  const baseStr = endDateStr ?? getKolkataNow().dateStr;
  const [y, m, d] = baseStr.split('-').map(Number);
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1, d - i, 12, 0, 0));
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    dates.push(`${yyyy}-${mm}-${dd}`);
  }
  return dates;
}

export function getMonthKolkataDates(yearMonth: string): string[] {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return [];
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const todayStr = getKolkataNow().dateStr;
  const dates: string[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (dateStr <= todayStr) {
      dates.push(dateStr);
    }
  }
  return dates;
}
