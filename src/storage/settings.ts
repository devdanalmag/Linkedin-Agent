import type {
  ActivityLogEntry,
  AgentSecrets,
  AgentSettings,
} from '../types';

export const STORAGE_KEYS = {
  SETTINGS: 'agentSettings',
  SECRETS: 'agentSecrets',
  ACTIVITY_LOG: 'activityLog',
} as const;

export const DEFAULT_SETTINGS: AgentSettings = {
  enabled: true,
  activationTime: '09:00',
  timezone: 'Africa/Lagos',
  activeDays: [1, 2, 3, 4, 5], // Monday - Friday
  graceWindowMinutes: 30,
  skipMissedSessions: true,
  openLinkedInAutomatically: true,
  focusTabOnActivation: true,
  autoGeneratePost: true,
  requireApproval: true,
  postTone: 'professional',
  customPersonaPrompt: '',
  preferredModel: 'gemini-4-hydrogen',
  lastTriggeredDate: null,
  lastCompletedDate: null,
};

export const DEFAULT_SECRETS: AgentSecrets = {
  geminiApiKey: '',
};

const MAX_LOG_ENTRIES = 30;

export async function getSettings(): Promise<AgentSettings> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  const stored = result[STORAGE_KEYS.SETTINGS] as Partial<AgentSettings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...(stored ?? {}),
    requireApproval: true, // Always enforced in v1
  };
}

export async function saveSettings(
  patch: Partial<AgentSettings>,
): Promise<AgentSettings> {
  const current = await getSettings();
  const next: AgentSettings = {
    ...current,
    ...patch,
    requireApproval: true,
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: next });
  return next;
}

export async function getSecrets(): Promise<AgentSecrets> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.SECRETS);
  const stored = result[STORAGE_KEYS.SECRETS] as Partial<AgentSecrets> | undefined;
  return {
    ...DEFAULT_SECRETS,
    ...(stored ?? {}),
  };
}

export async function saveSecrets(patch: Partial<AgentSecrets>): Promise<AgentSecrets> {
  const current = await getSecrets();
  const next: AgentSecrets = {
    ...current,
    ...patch,
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.SECRETS]: next });
  return next;
}

export async function getActivityLog(): Promise<ActivityLogEntry[]> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.ACTIVITY_LOG);
  const entries = result[STORAGE_KEYS.ACTIVITY_LOG] as ActivityLogEntry[] | undefined;
  return Array.isArray(entries) ? entries : [];
}

export async function appendActivityLog(entry: ActivityLogEntry): Promise<ActivityLogEntry[]> {
  const existing = await getActivityLog();
  const next = [entry, ...existing].slice(0, MAX_LOG_ENTRIES);
  await chrome.storage.local.set({ [STORAGE_KEYS.ACTIVITY_LOG]: next });
  return next;
}

export function onSettingsChanged(
  callback: (next: AgentSettings, previous?: AgentSettings) => void,
): () => void {
  const listener = (
    changes: { [key: string]: chrome.storage.StorageChange },
    areaName: string,
  ) => {
    if (areaName !== 'local') return;
    const change = changes[STORAGE_KEYS.SETTINGS];
    if (!change?.newValue) return;
    callback(
      { ...DEFAULT_SETTINGS, ...(change.newValue as Partial<AgentSettings>), requireApproval: true },
      change.oldValue
        ? { ...DEFAULT_SETTINGS, ...(change.oldValue as Partial<AgentSettings>), requireApproval: true }
        : undefined,
    );
  };

  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
