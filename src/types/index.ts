export type PostTone = 'professional' | 'storytelling' | 'technical' | 'concise';

export type GeminiModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-4-neon'
  | 'gemini-4-carbon';

export interface AgentSettings {
  enabled: boolean;
  activationTime: string; // 24-hour "HH:mm", e.g., "09:00"
  timezone: string; // IANA timezone, e.g., "Africa/Lagos"
  activeDays: number[]; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  graceWindowMinutes: number; // Tolerance window after activationTime (default 30)
  skipMissedSessions: boolean; // Skip if opened past grace window
  openLinkedInAutomatically: boolean;
  focusTabOnActivation: boolean;
  autoGeneratePost: boolean;
  requireApproval: boolean; // Locked to true in v1
  postTone: PostTone;
  customPersonaPrompt: string;
  preferredModel: GeminiModelId;
  lastTriggeredDate: string | null; // "YYYY-MM-DD" in settings.timezone
  lastCompletedDate: string | null; // "YYYY-MM-DD" in settings.timezone
}

export interface AgentSecrets {
  geminiApiKey: string;
}

export type ActivityOutcome =
  | 'triggered'
  | 'completed'
  | 'skipped_missed'
  | 'manual_trigger';

export interface ActivityLogEntry {
  date: string; // "YYYY-MM-DD" in target timezone
  timestamp: number; // UTC epoch ms
  outcome: ActivityOutcome;
  note?: string;
}

export type DraftStatus = 'queued' | 'drafted' | 'completed';

export interface DraftItem {
  id: string;
  createdAt: number;
  status: DraftStatus;
  imageBlob: Blob | null;
  imageMimeType: string | null;
  imageName: string | null;
  userContextNote: string;
  generatedHooks: string[];
  selectedHookIndex: number;
  generatedBody: string;
  generatedHashtags: string[];
  finalEditedText: string;
}

export interface GeneratedPostResult {
  hooks: string[];
  body: string;
  hashtags: string[];
  imageSummary: string;
}

export interface ScheduleStatusSnapshot {
  todayDateStr: string;
  currentTimeFormatted: string;
  timezone: string;
  nextAlarmUtcMs: number | null;
  nextAlarmFormatted: string | null;
  activeAlarmScheduledTime: number | null;
  isActiveDayToday: boolean;
  completedToday: boolean;
  triggeredToday: boolean;
}

export type ExtensionMessage =
  | { type: 'GET_STATUS' }
  | { type: 'SYNC_ALARM' }
  | { type: 'TEST_TRIGGER_NOW'; force?: boolean }
  | { type: 'MARK_COMPLETED_TODAY' }
  | { type: 'RESET_TODAY_STATE' }
  | { type: 'OPEN_LINKEDIN_TAB'; focus?: boolean }
  | {
      type: 'PREPARE_LINKEDIN_COMPOSER';
      payload: {
        text: string;
        imageDataUrl?: string | null;
        imageName?: string | null;
        imageMimeType?: string | null;
      };
    };

export interface ContentScriptResponse {
  ok: boolean;
  stage?: 'filled' | 'opened_only' | 'fallback_needed';
  message: string;
  imageAttached?: boolean;
}
