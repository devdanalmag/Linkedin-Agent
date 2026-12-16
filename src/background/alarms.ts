import type { AgentSettings } from '../types';
import { computeNextAlarmUtcMs } from './scheduler';

export const DAILY_ALARM_NAME = 'daily-linkedin-agent';

export async function clearDailyAlarm(): Promise<void> {
  await chrome.alarms.clear(DAILY_ALARM_NAME);
}

export async function getActiveDailyAlarm(): Promise<chrome.alarms.Alarm | undefined> {
  return chrome.alarms.get(DAILY_ALARM_NAME);
}

export async function scheduleAlarmAt(whenUtcMs: number | null): Promise<number | null> {
  await clearDailyAlarm();
  if (whenUtcMs === null) {
    return null;
  }

  // Ensure timestamp is strictly in the future by at least 1s
  const safeWhen = Math.max(Date.now() + 1_000, whenUtcMs);
  await chrome.alarms.create(DAILY_ALARM_NAME, { when: safeWhen });
  return safeWhen;
}

export async function syncAlarmWithSettings(
  settings: AgentSettings,
  options: { excludeToday?: boolean } = {},
): Promise<number | null> {
  const nextUtcMs = computeNextAlarmUtcMs(settings, new Date(), options);
  return scheduleAlarmAt(nextUtcMs);
}
