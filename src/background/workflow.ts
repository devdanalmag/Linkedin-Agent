import {
  appendActivityLog,
  getSettings,
  saveSettings,
} from '../storage/settings';
import type { AgentSettings, ScheduleStatusSnapshot } from '../types';
import {
  computeNextAlarmUtcMs,
  evaluateScheduleDecision,
  formatUtcInTimezone,
  getZonedParts,
} from './scheduler';
import { getActiveDailyAlarm, scheduleAlarmAt } from './alarms';

const LINKEDIN_FEED_URL = 'https://www.linkedin.com/feed/';
const ASSISTANT_PATH = 'src/ui/assistant/index.html';
const SESSION_LOCK_KEY = 'scheduleEvalLock';
const LOCK_TTL_MS = 10_000;
const NOTIFICATION_ID = 'linkedin-agent-daily-ready';

async function acquireEvalLock(): Promise<boolean> {
  const data = await chrome.storage.session.get(SESSION_LOCK_KEY);
  const existing = data[SESSION_LOCK_KEY] as { lockedAt: number } | undefined;
  const now = Date.now();
  if (existing && now - existing.lockedAt < LOCK_TTL_MS) {
    return false;
  }
  await chrome.storage.session.set({ [SESSION_LOCK_KEY]: { lockedAt: now } });
  return true;
}

async function releaseEvalLock(): Promise<void> {
  await chrome.storage.session.remove(SESSION_LOCK_KEY);
}

export async function updateBadgeForSettings(settings: AgentSettings): Promise<void> {
  const todayStr = getZonedParts(new Date(), settings.timezone).dateStr;
  if (!settings.enabled) {
    await chrome.action.setBadgeText({ text: 'OFF' });
    await chrome.action.setBadgeBackgroundColor({ color: '#64748b' });
    return;
  }
  if (settings.lastCompletedDate === todayStr) {
    await chrome.action.setBadgeText({ text: 'OK' });
    await chrome.action.setBadgeBackgroundColor({ color: '#16a34a' });
    return;
  }
  if (settings.lastTriggeredDate === todayStr) {
    await chrome.action.setBadgeText({ text: '1' });
    await chrome.action.setBadgeBackgroundColor({ color: '#0a66c2' });
    return;
  }
  await chrome.action.setBadgeText({ text: '' });
}

export async function openOrReuseLinkedInTab(focus: boolean): Promise<chrome.tabs.Tab> {
  const existing = await chrome.tabs.query({ url: 'https://www.linkedin.com/*' });
  if (existing.length > 0 && existing[0].id !== undefined) {
    const tab = existing[0];
    if (focus) {
      await chrome.tabs.update(tab.id!, { active: true });
      if (tab.windowId !== undefined) {
        await chrome.windows.update(tab.windowId, { focused: true });
      }
    }
    return tab;
  }

  return chrome.tabs.create({
    url: LINKEDIN_FEED_URL,
    active: focus,
  });
}

export async function openOrReuseAssistantTab(
  focus: boolean,
  queryParams = '',
): Promise<chrome.tabs.Tab> {
  const baseUrl = chrome.runtime.getURL(ASSISTANT_PATH);
  const fullUrl = queryParams ? `${baseUrl}?${queryParams}` : baseUrl;

  const existing = await chrome.tabs.query({ url: `${baseUrl}*` });
  if (existing.length > 0 && existing[0].id !== undefined) {
    const updated = await chrome.tabs.update(existing[0].id, {
      url: fullUrl,
      active: focus,
    });
    if (focus && updated?.windowId !== undefined) {
      await chrome.windows.update(updated.windowId, { focused: true });
    }
    return updated ?? existing[0];
  }

  return chrome.tabs.create({
    url: fullUrl,
    active: focus,
  });
}

export async function launchDailyWorkflow(
  settings: AgentSettings,
  options: { manual?: boolean; todayDateStr?: string } = {},
): Promise<{ linkedInTabId?: number; assistantTabId?: number }> {
  const todayDateStr =
    options.todayDateStr ?? getZonedParts(new Date(), settings.timezone).dateStr;

  let linkedInTab: chrome.tabs.Tab | undefined;
  if (settings.openLinkedInAutomatically || options.manual) {
    // Open LinkedIn first (in background if Assistant should take foreground focus)
    linkedInTab = await openOrReuseLinkedInTab(false);
  }

  const autoGenerateFlag = settings.autoGeneratePost ? 'auto=1' : 'auto=0';
  const sourceFlag = options.manual ? 'source=manual' : 'source=schedule';
  const assistantTab = await openOrReuseAssistantTab(
    settings.focusTabOnActivation || Boolean(options.manual),
    `${sourceFlag}&${autoGenerateFlag}&date=${encodeURIComponent(todayDateStr)}`,
  );

  if (!settings.focusTabOnActivation && !options.manual) {
    try {
      await chrome.notifications.create(NOTIFICATION_ID, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
        title: 'LinkedIn Agent is ready',
        message: 'Your scheduled LinkedIn session is open. Click to review and draft your post.',
      });
    } catch (err) {
      console.warn('Notification display skipped:', err);
    }
  }

  return {
    linkedInTabId: linkedInTab?.id,
    assistantTabId: assistantTab.id,
  };
}

export async function evaluateAndRunSchedule(
  source: 'alarm' | 'startup' | 'install',
): Promise<void> {
  const locked = await acquireEvalLock();
  if (!locked) {
    return;
  }

  try {
    const settings = await getSettings();
    const now = new Date();
    const decision = evaluateScheduleDecision(settings, now);

    switch (decision.action) {
      case 'disabled': {
        await scheduleAlarmAt(null);
        await updateBadgeForSettings(settings);
        break;
      }
      case 'inactive_day':
      case 'already_completed':
      case 'already_triggered':
      case 'before_window': {
        await scheduleAlarmAt(decision.nextAlarmUtcMs);
        await updateBadgeForSettings(settings);
        break;
      }
      case 'skip_missed': {
        await scheduleAlarmAt(decision.nextAlarmUtcMs);
        const updated = await saveSettings({ lastTriggeredDate: decision.todayDateStr });
        await appendActivityLog({
          date: decision.todayDateStr,
          timestamp: Date.now(),
          outcome: 'skipped_missed',
          note: `${decision.reason} (${source})`,
        });
        await updateBadgeForSettings(updated);
        break;
      }
      case 'trigger_now': {
        await scheduleAlarmAt(decision.nextAlarmUtcMs);
        const updated = await saveSettings({ lastTriggeredDate: decision.todayDateStr });
        await appendActivityLog({
          date: decision.todayDateStr,
          timestamp: Date.now(),
          outcome: 'triggered',
          note: `${decision.reason} (${source})`,
        });
        await updateBadgeForSettings(updated);
        await launchDailyWorkflow(updated, {
          manual: false,
          todayDateStr: decision.todayDateStr,
        });
        break;
      }
    }
  } finally {
    await releaseEvalLock();
  }
}

export async function buildStatusSnapshot(): Promise<ScheduleStatusSnapshot> {
  const settings = await getSettings();
  const now = new Date();
  const zoned = getZonedParts(now, settings.timezone);
  const nextAlarmUtcMs = computeNextAlarmUtcMs(settings, now);
  const activeAlarm = await getActiveDailyAlarm();

  const currentTimeFormatted = new Intl.DateTimeFormat('en-US', {
    timeZone: settings.timezone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(now);

  return {
    todayDateStr: zoned.dateStr,
    currentTimeFormatted,
    timezone: settings.timezone,
    nextAlarmUtcMs,
    nextAlarmFormatted:
      nextAlarmUtcMs !== null
        ? formatUtcInTimezone(nextAlarmUtcMs, settings.timezone)
        : null,
    activeAlarmScheduledTime: activeAlarm?.scheduledTime ?? null,
    isActiveDayToday: settings.activeDays.includes(zoned.weekday),
    completedToday: settings.lastCompletedDate === zoned.dateStr,
    triggeredToday: settings.lastTriggeredDate === zoned.dateStr,
  };
}
