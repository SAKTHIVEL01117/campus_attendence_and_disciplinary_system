const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export interface WorkingCalendarConfig {
  workDays: number[]; // 1=Mon .. 7=Sun (default Mon-Sat: 1..6)
  startHour: number; // IST hour (default 9)
  endHour: number; // IST hour (default 17)
  holidays?: string[]; // YYYY-MM-DD in IST
}

export const DEFAULT_WORKING_CALENDAR: WorkingCalendarConfig = {
  workDays: [1, 2, 3, 4, 5, 6],
  startHour: 9,
  endHour: 17,
  holidays: [],
};

function toIstParts(utcMs: number) {
  const ist = new Date(utcMs + IST_OFFSET_MS);
  const isoDate = ist.toISOString().slice(0, 10);
  const jsDay = ist.getUTCDay(); // 0=Sun..6=Sat
  const weekday = jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
  const hour = ist.getUTCHours();
  return { isoDate, weekday, hour };
}

function isWorkingDay(
  utcMs: number,
  config: WorkingCalendarConfig
): boolean {
  const { isoDate, weekday } = toIstParts(utcMs);
  if (config.holidays?.includes(isoDate)) return false;
  return config.workDays.includes(weekday);
}

/**
 * Adds N working hours from `fromIso` using the configured IST working calendar.
 */
export function addWorkingHours(
  fromIso: string,
  hours: number,
  config: WorkingCalendarConfig = DEFAULT_WORKING_CALENDAR
): string {
  let cursorMs = new Date(fromIso).getTime();
  let remaining = Math.max(0, Math.floor(hours));
  let guard = 0;

  while (remaining > 0 && guard < 24 * 60) {
    cursorMs += 60 * 60 * 1000;
    guard++;
    const { hour } = toIstParts(cursorMs);
    if (
      isWorkingDay(cursorMs, config) &&
      hour >= config.startHour &&
      hour < config.endHour
    ) {
      remaining--;
    }
  }
  return new Date(cursorMs).toISOString();
}

/**
 * Adds N working days from `fromIso` in IST.
 */
export function addWorkingDays(
  fromIso: string,
  days: number,
  config: WorkingCalendarConfig = DEFAULT_WORKING_CALENDAR
): string {
  let cursorMs = new Date(fromIso).getTime();
  let remaining = Math.max(0, Math.floor(days));
  let guard = 0;

  while (remaining > 0 && guard < 365) {
    cursorMs += 24 * 60 * 60 * 1000;
    guard++;
    if (isWorkingDay(cursorMs, config)) {
      remaining--;
    }
  }
  return new Date(cursorMs).toISOString();
}
