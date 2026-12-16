import type { AgentSettings } from '../types';

export interface ZonedDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekday: number; // 0 (Sun) .. 6 (Sat)
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  dateStr: string; // "YYYY-MM-DD"
  minutesSinceMidnight: number;
}

export type ScheduleDecision =
  | { action: 'disabled'; reason: string; nextAlarmUtcMs: null }
  | { action: 'inactive_day'; reason: string; todayDateStr: string; nextAlarmUtcMs: number | null }
  | { action: 'already_completed'; reason: string; todayDateStr: string; nextAlarmUtcMs: number | null }
  | { action: 'already_triggered'; reason: string; todayDateStr: string; nextAlarmUtcMs: number | null }
  | { action: 'before_window'; reason: string; todayDateStr: string; nextAlarmUtcMs: number | null }
  | {
      action: 'trigger_now';
      reason: string;
      todayDateStr: string;
      isMissedRecovery: boolean;
      nextAlarmUtcMs: number | null;
    }
  | { action: 'skip_missed'; reason: string; todayDateStr: string; nextAlarmUtcMs: number | null };

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function parseActivationTime(timeStr: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) {
    return { hour: 9, minute: 0 };
  }
  const hour = Math.max(0, Math.min(23, Number.parseInt(match[1], 10)));
  const minute = Math.max(0, Math.min(59, Number.parseInt(match[2], 10)));
  return { hour, minute };
}

export function getZonedParts(date: Date, timeZone: string): ZonedDateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';

  const year = Number.parseInt(lookup('year'), 10);
  const month = Number.parseInt(lookup('month'), 10);
  const day = Number.parseInt(lookup('day'), 10);
  const hour = Number.parseInt(lookup('hour'), 10) % 24;
  const minute = Number.parseInt(lookup('minute'), 10);
  const second = Number.parseInt(lookup('second'), 10);
  const weekday = WEEKDAY_MAP[lookup('weekday')] ?? 0;

  const dateStr = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return {
    year,
    month,
    day,
    weekday,
    hour,
    minute,
    second,
    dateStr,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

/**
 * Converts a wall-clock date/time in an IANA timezone (e.g. Africa/Lagos)
 * into an exact UTC epoch timestamp in milliseconds.
 */
export function zonedTimeToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  let guess = targetAsUtc;
  for (let i = 0; i < 2; i++) {
    const zoned = getZonedParts(new Date(guess), timeZone);
    const zonedAsUtc = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
      0,
    );
    const offsetMs = zonedAsUtc - guess;
    guess = targetAsUtc - offsetMs;
  }
  return guess;
}

/**
 * Computes the exact UTC timestamp of the next scheduled activation strictly after `now`
 * (or after today if `excludeToday` is true).
 */
export function computeNextAlarmUtcMs(
  settings: AgentSettings,
  now: Date = new Date(),
  options: { excludeToday?: boolean } = {},
): number | null {
  if (!settings.enabled || settings.activeDays.length === 0) {
    return null;
  }

  const { hour, minute } = parseActivationTime(settings.activationTime);
  const today = getZonedParts(now, settings.timezone);

  for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
    if (dayOffset === 0 && options.excludeToday) {
      continue;
    }

    // Step calendar day safely using UTC noon to avoid local DST drift
    const steppedDate = new Date(
      Date.UTC(today.year, today.month - 1, today.day + dayOffset, 12, 0, 0),
    );
    const year = steppedDate.getUTCFullYear();
    const month = steppedDate.getUTCMonth() + 1;
    const day = steppedDate.getUTCDate();
    const weekday = steppedDate.getUTCDay();

    if (!settings.activeDays.includes(weekday)) {
      continue;
    }

    const candidateUtcMs = zonedTimeToUtcMs(
      year,
      month,
      day,
      hour,
      minute,
      settings.timezone,
    );

    if (dayOffset === 0) {
      if (
        settings.lastCompletedDate === today.dateStr ||
        settings.lastTriggeredDate === today.dateStr
      ) {
        continue;
      }
      if (candidateUtcMs <= now.getTime()) {
        continue;
      }
    }

    return candidateUtcMs;
  }

  return null;
}

/**
 * Unified, pure schedule evaluator used by alarms.onAlarm and runtime.onStartup.
 */
export function evaluateScheduleDecision(
  settings: AgentSettings,
  now: Date = new Date(),
): ScheduleDecision {
  if (!settings.enabled || settings.activeDays.length === 0) {
    return {
      action: 'disabled',
      reason: 'Automation is disabled or no active days are selected.',
      nextAlarmUtcMs: null,
    };
  }

  const zonedNow = getZonedParts(now, settings.timezone);
  const todayDateStr = zonedNow.dateStr;

  if (!settings.activeDays.includes(zonedNow.weekday)) {
    return {
      action: 'inactive_day',
      reason: `Today (${todayDateStr}) is not an active posting day.`,
      todayDateStr,
      nextAlarmUtcMs: computeNextAlarmUtcMs(settings, now, { excludeToday: true }),
    };
  }

  if (settings.lastCompletedDate === todayDateStr) {
    return {
      action: 'already_completed',
      reason: `You already completed today's LinkedIn post (${todayDateStr}).`,
      todayDateStr,
      nextAlarmUtcMs: computeNextAlarmUtcMs(settings, now, { excludeToday: true }),
    };
  }

  if (settings.lastTriggeredDate === todayDateStr) {
    return {
      action: 'already_triggered',
      reason: `Today's session (${todayDateStr}) was already triggered.`,
      todayDateStr,
      nextAlarmUtcMs: computeNextAlarmUtcMs(settings, now, { excludeToday: true }),
    };
  }

  const { hour, minute } = parseActivationTime(settings.activationTime);
  const activationUtcMs = zonedTimeToUtcMs(
    zonedNow.year,
    zonedNow.month,
    zonedNow.day,
    hour,
    minute,
    settings.timezone,
  );
  const graceWindowMs = Math.max(1, settings.graceWindowMinutes) * 60_000;
  const nowMs = now.getTime();

  // Allow 15s early jitter tolerance in case chrome.alarms fires a fraction of a second early
  const EARLY_JITTER_MS = 15_000;

  if (nowMs < activationUtcMs - EARLY_JITTER_MS) {
    return {
      action: 'before_window',
      reason: `Current time is before ${settings.activationTime} (${settings.timezone}).`,
      todayDateStr,
      nextAlarmUtcMs: activationUtcMs,
    };
  }

  if (nowMs <= activationUtcMs + graceWindowMs) {
    return {
      action: 'trigger_now',
      reason: `Within activation window (${settings.activationTime} + ${settings.graceWindowMinutes}m).`,
      todayDateStr,
      isMissedRecovery: false,
      nextAlarmUtcMs: computeNextAlarmUtcMs(settings, now, { excludeToday: true }),
    };
  }

  // Past grace window -> missed session
  if (settings.skipMissedSessions) {
    return {
      action: 'skip_missed',
      reason: `Missed today's ${settings.activationTime} window by more than ${settings.graceWindowMinutes} minutes.`,
      todayDateStr,
      nextAlarmUtcMs: computeNextAlarmUtcMs(settings, now, { excludeToday: true }),
    };
  }

  return {
    action: 'trigger_now',
    reason: `Recovering missed ${settings.activationTime} session (skipMissedSessions is off).`,
    todayDateStr,
    isMissedRecovery: true,
    nextAlarmUtcMs: computeNextAlarmUtcMs(settings, now, { excludeToday: true }),
  };
}

export function formatUtcInTimezone(utcMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(utcMs));
}
