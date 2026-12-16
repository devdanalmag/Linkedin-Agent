import {
  appendActivityLog,
  getSettings,
  saveSettings,
  STORAGE_KEYS,
} from '../storage/settings';
import type { AgentSettings, ExtensionMessage } from '../types';
import { DAILY_ALARM_NAME, syncAlarmWithSettings } from './alarms';
import { getZonedParts } from './scheduler';
import {
  buildStatusSnapshot,
  evaluateAndRunSchedule,
  launchDailyWorkflow,
  openOrReuseAssistantTab,
  openOrReuseLinkedInTab,
  updateBadgeForSettings,
} from './workflow';

// Open the Side Panel automatically whenever the user clicks the toolbar icon
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error('Failed to set sidePanel behavior:', err));

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const settings = await getSettings();
    await saveSettings(settings);
    await syncAlarmWithSettings(settings);
    await updateBadgeForSettings(settings);
  } catch (err) {
    console.error('onInstalled initialization failed:', err);
  }
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    await evaluateAndRunSchedule('startup');
  } catch (err) {
    console.error('onStartup schedule evaluation failed:', err);
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== DAILY_ALARM_NAME) return;
  try {
    await evaluateAndRunSchedule('alarm');
  } catch (err) {
    console.error('onAlarm handler failed:', err);
  }
});

chrome.notifications.onClicked.addListener(async () => {
  try {
    await openOrReuseAssistantTab(true);
  } catch (err) {
    console.error('Notification click failed:', err);
  }
});

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== 'local') return;
  const change = changes[STORAGE_KEYS.SETTINGS];
  if (!change?.newValue) return;

  const prev = change.oldValue as Partial<AgentSettings> | undefined;
  const next = await getSettings();

  const scheduleChanged =
    !prev ||
    prev.enabled !== next.enabled ||
    prev.activationTime !== next.activationTime ||
    prev.timezone !== next.timezone ||
    JSON.stringify(prev.activeDays) !== JSON.stringify(next.activeDays);

  try {
    if (scheduleChanged) {
      await syncAlarmWithSettings(next);
    }
    await updateBadgeForSettings(next);
  } catch (err) {
    console.error('Failed to re-sync alarm after settings update:', err);
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case 'GET_STATUS': {
          const status = await buildStatusSnapshot();
          sendResponse({ ok: true, status });
          break;
        }
        case 'SYNC_ALARM': {
          const settings = await getSettings();
          const scheduled = await syncAlarmWithSettings(settings);
          await updateBadgeForSettings(settings);
          sendResponse({ ok: true, scheduled });
          break;
        }
        case 'TEST_TRIGGER_NOW': {
          const settings = await getSettings();
          const todayDateStr = getZonedParts(new Date(), settings.timezone).dateStr;
          await appendActivityLog({
            date: todayDateStr,
            timestamp: Date.now(),
            outcome: 'manual_trigger',
            note: 'Triggered manually from extension UI.',
          });
          const tabs = await launchDailyWorkflow(settings, {
            manual: true,
            todayDateStr,
          });
          sendResponse({ ok: true, tabs });
          break;
        }
        case 'MARK_COMPLETED_TODAY': {
          const settings = await getSettings();
          const todayDateStr = getZonedParts(new Date(), settings.timezone).dateStr;
          const updated = await saveSettings({
            lastCompletedDate: todayDateStr,
            lastTriggeredDate: todayDateStr,
          });
          await syncAlarmWithSettings(updated, { excludeToday: true });
          await appendActivityLog({
            date: todayDateStr,
            timestamp: Date.now(),
            outcome: 'completed',
            note: 'Marked daily LinkedIn post as completed.',
          });
          await updateBadgeForSettings(updated);
          const status = await buildStatusSnapshot();
          sendResponse({ ok: true, status });
          break;
        }
        case 'RESET_TODAY_STATE': {
          const updated = await saveSettings({
            lastCompletedDate: null,
            lastTriggeredDate: null,
          });
          await syncAlarmWithSettings(updated);
          await updateBadgeForSettings(updated);
          const status = await buildStatusSnapshot();
          sendResponse({ ok: true, status });
          break;
        }
        case 'OPEN_LINKEDIN_TAB': {
          const tab = await openOrReuseLinkedInTab(message.focus ?? true);
          sendResponse({ ok: true, tabId: tab.id });
          break;
        }
        default: {
          sendResponse({ ok: false, error: 'Unhandled message type' });
        }
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.error('Message handler error:', err);
      sendResponse({ ok: false, error: errorMessage });
    }
  })();

  return true; // Keeps message channel open for async sendResponse
});
