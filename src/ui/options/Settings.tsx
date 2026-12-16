import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  getActivityLog,
  getSecrets,
  getSettings,
  saveSecrets,
  saveSettings,
} from '../../storage/settings';
import type {
  ActivityLogEntry,
  AgentSettings,
  GeminiModelId,
  PostTone,
  ScheduleStatusSnapshot,
} from '../../types';

const DAYS = [
  { id: 1, short: 'Mon', label: 'Monday' },
  { id: 2, short: 'Tue', label: 'Tuesday' },
  { id: 3, short: 'Wed', label: 'Wednesday' },
  { id: 4, short: 'Thu', label: 'Thursday' },
  { id: 5, short: 'Fri', label: 'Friday' },
  { id: 6, short: 'Sat', label: 'Saturday' },
  { id: 0, short: 'Sun', label: 'Sunday' },
];

const TIMEZONES = [
  { value: 'Africa/Lagos', label: 'Africa/Lagos (WAT, UTC+1)' },
  { value: 'UTC', label: 'UTC (GMT+0)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'America/New_York', label: 'America/New_York (ET)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PT)' },
  { value: 'Africa/Johannesburg', label: 'Africa/Johannesburg (SAST, UTC+2)' },
  { value: 'Africa/Nairobi', label: 'Africa/Nairobi (EAT, UTC+3)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST, UTC+4)' },
];

const TIME_PRESETS = ['08:00', '09:00', '10:00', '12:00', '16:00'];

const MODEL_OPTIONS: Array<{ value: GeminiModelId; label: string; desc: string }> = [
  {
    value: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Recommended)',
    desc: 'Fast, balanced multimodal vision & crisp post writing',
  },
  {
    value: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    desc: 'Frontier intelligence with fast end-to-end completion',
  },
  {
    value: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    desc: 'Deepest reasoning for complex technical breakdowns',
  },
];

const TONE_OPTIONS: Array<{ value: PostTone; label: string }> = [
  { value: 'professional', label: 'Professional' },
  { value: 'storytelling', label: 'Storytelling' },
  { value: 'technical', label: 'Technical' },
  { value: 'concise', label: 'Concise' },
];

export function Settings() {
  const [settings, setSettings] = useState<AgentSettings>(DEFAULT_SETTINGS);
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState<ScheduleStatusSnapshot | null>(null);
  const [activityLog, setActivityLog] = useState<ActivityLogEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(
    null,
  );

  const loadAll = useCallback(async () => {
    const [loadedSettings, loadedSecrets, loadedLog] = await Promise.all([
      getSettings(),
      getSecrets(),
      getActivityLog(),
    ]);
    setSettings(loadedSettings);
    setApiKey(loadedSecrets.geminiApiKey);
    setActivityLog(loadedLog);

    try {
      const resp = (await chrome.runtime.sendMessage({ type: 'GET_STATUS' })) as {
        ok: boolean;
        status?: ScheduleStatusSnapshot;
      };
      if (resp?.ok && resp.status) {
        setStatus(resp.status);
      }
    } catch {
      // Service worker may be waking up
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const toggleDay = (dayId: number) => {
    setSettings((prev) => {
      const exists = prev.activeDays.includes(dayId);
      const nextDays = exists
        ? prev.activeDays.filter((d) => d !== dayId)
        : [...prev.activeDays, dayId].sort((a, b) => a - b);
      return { ...prev, activeDays: nextDays };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setBanner(null);
    try {
      await saveSettings(settings);
      await saveSecrets({ geminiApiKey: apiKey.trim() });
      await chrome.runtime.sendMessage({ type: 'SYNC_ALARM' });
      await loadAll();
      setBanner({
        type: 'success',
        text: 'Settings saved to Chrome local storage and daily alarm updated.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestTrigger = async () => {
    setBanner(null);
    try {
      await saveSettings(settings);
      await saveSecrets({ geminiApiKey: apiKey.trim() });
      await chrome.runtime.sendMessage({ type: 'TEST_TRIGGER_NOW' });
      setBanner({
        type: 'info',
        text: 'Triggered LinkedIn + Assistant workflow now.',
      });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to trigger workflow.',
      });
    }
  };

  const handleResetToday = async () => {
    await chrome.runtime.sendMessage({ type: 'RESET_TODAY_STATE' });
    await loadAll();
    setBanner({
      type: 'info',
      text: "Reset today's triggered/completed status and re-armed schedule.",
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0A66C2] text-white font-bold text-lg shadow-xs">
              L
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                LinkedIn Agent Settings
              </h1>
              <p className="text-sm text-slate-500">
                Local-first scheduled AI content assistant · Stored in chrome.storage.local
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSettings((s) => ({ ...s, enabled: !s.enabled }))}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
              settings.enabled
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100'
                : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200'
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                settings.enabled ? 'bg-emerald-500' : 'bg-slate-400'
              }`}
            />
            {settings.enabled ? 'Enabled' : 'Paused'}
          </button>
        </header>

        {banner && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
              banner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : banner.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-sky-200 bg-sky-50 text-sky-800'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{banner.text}</span>
          </div>
        )}

        {/* Live Status & Quick Test */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <Clock className="h-3.5 w-3.5 text-[#0A66C2]" />
                Live Scheduler Status
              </div>
              <p className="text-sm text-slate-700">
                Current time ({settings.timezone}):{' '}
                <strong className="font-semibold text-slate-900">
                  {status?.currentTimeFormatted ?? 'Loading...'}
                </strong>
              </p>
              <p className="text-sm text-slate-700">
                Next scheduled run:{' '}
                <strong className="font-semibold text-[#0A66C2]">
                  {settings.enabled
                    ? (status?.nextAlarmFormatted ?? 'Not scheduled')
                    : 'Automation paused'}
                </strong>
              </p>
              {status?.completedToday && (
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" /> Completed for today ({status.todayDateStr})
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleTestTrigger}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A66C2] px-3.5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[#004182] transition"
              >
                <Play className="h-4 w-4" />
                Test Activation Now
              </button>
              <button
                type="button"
                onClick={handleResetToday}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
                title="Clear today's triggered/completed state so you can test the scheduled window again today"
              >
                <RotateCcw className="h-4 w-4" />
                Reset Today
              </button>
            </div>
          </div>
        </section>

        {/* Daily Activation Schedule */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Calendar className="h-5 w-5 text-[#0A66C2]" />
            <h2 className="text-base font-semibold text-slate-900">Daily Activation Schedule</h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Daily Activation Time
              </label>
              <input
                type="time"
                value={settings.activationTime}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, activationTime: e.target.value || '09:00' }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base font-semibold text-slate-900 focus:border-[#0A66C2] focus:outline-none focus:ring-2 focus:ring-[#0A66C2]/20"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {TIME_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, activationTime: preset }))}
                    className={`rounded-lg px-2 py-1 text-xs font-medium transition ${
                      settings.activationTime === preset
                        ? 'bg-[#0A66C2] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Timezone (OS-Independent)
              </label>
              <select
                value={settings.timezone}
                onChange={(e) => setSettings((s) => ({ ...s, timezone: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0A66C2] focus:outline-none focus:ring-2 focus:ring-[#0A66C2]/20"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-slate-500">
                Honors your selected timezone even if your laptop timezone changes.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Posting Days
            </label>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((day) => {
                const active = settings.activeDays.includes(day.id);
                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => toggleDay(day.id)}
                    className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                      active
                        ? 'bg-[#0A66C2] text-white shadow-xs'
                        : 'border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Late-Open Grace Window
              </label>
              <select
                value={settings.graceWindowMinutes}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    graceWindowMinutes: Number.parseInt(e.target.value, 10),
                  }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0A66C2] focus:outline-none"
              >
                <option value={15}>15 minutes after scheduled time</option>
                <option value={30}>30 minutes after scheduled time (Recommended)</option>
                <option value={60}>60 minutes after scheduled time</option>
              </select>
              <p className="mt-1 text-xs text-slate-500">
                Opening Chrome within this window still starts today's workflow.
              </p>
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.skipMissedSessions}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, skipMissedSessions: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0A66C2] focus:ring-[#0A66C2]"
              />
              <div>
                <div className="text-sm font-semibold text-slate-800">
                  Skip missed sessions automatically
                </div>
                <div className="text-xs text-slate-500">
                  If Chrome opens hours late (past the grace window), skip today instead of interrupting you.
                </div>
              </div>
            </label>
          </div>
        </section>

        {/* Automation Preferences */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Bell className="h-5 w-5 text-[#0A66C2]" />
            <h2 className="text-base font-semibold text-slate-900">Automation Preferences</h2>
          </div>

          <div className="space-y-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.openLinkedInAutomatically}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, openLinkedInAutomatically: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0A66C2]"
              />
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Open LinkedIn automatically
                </div>
                <div className="text-xs text-slate-500">
                  Reuses an open LinkedIn tab or opens linkedin.com/feed alongside the Assistant.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.focusTabOnActivation}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, focusTabOnActivation: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0A66C2]"
              />
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Focus the Assistant tab on activation
                </div>
                <div className="text-xs text-slate-500">
                  Uncheck to open quietly in the background and show a desktop notification instead.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoGeneratePost}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, autoGeneratePost: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0A66C2]"
              />
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Generate a post using AI automatically
                </div>
                <div className="text-xs text-slate-500">
                  When a queued image is waiting at activation time, Gemini drafts the post immediately.
                </div>
              </div>
            </label>

            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div>
                <div className="text-sm font-semibold text-emerald-900">
                  Require approval before publishing (Always On)
                </div>
                <div className="text-xs text-emerald-700">
                  LinkedIn Agent prepares your composer draft and lets you perform the final Post click.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Gemini AI Configuration */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Sparkles className="h-5 w-5 text-[#0A66C2]" />
            <h2 className="text-base font-semibold text-slate-900">Gemini AI Writer</h2>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              <KeyRound className="h-3.5 w-3.5" />
              Gemini API Key (Stored Locally Only)
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIza..."
                autoComplete="off"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm font-mono text-slate-900 focus:border-[#0A66C2] focus:outline-none focus:ring-2 focus:ring-[#0A66C2]/20"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Private local prototype mode: saved only in Chrome local storage on this machine, never synced or committed.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Gemini Model
              </label>
              <select
                value={settings.preferredModel}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    preferredModel: e.target.value as GeminiModelId,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#0A66C2] focus:outline-none"
              >
                {MODEL_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                {MODEL_OPTIONS.find((m) => m.value === settings.preferredModel)?.desc}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Default Post Tone
              </label>
              <div className="grid grid-cols-2 gap-2">
                {TONE_OPTIONS.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, postTone: t.value }))}
                    className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      settings.postTone === t.value
                        ? 'bg-[#0A66C2] text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Personal Voice / Bio Context (Optional)
            </label>
            <textarea
              rows={3}
              value={settings.customPersonaPrompt}
              onChange={(e) =>
                setSettings((s) => ({ ...s, customPersonaPrompt: e.target.value }))
              }
              placeholder="e.g., Full-stack software engineer in Lagos building AI productivity tools. Keep posts practical, grounded, and builder-focused."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0A66C2] focus:outline-none focus:ring-2 focus:ring-[#0A66C2]/20"
            />
          </div>
        </section>

        {/* Save Bar */}
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0A66C2] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#004182] disabled:opacity-60 transition"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>

        {/* Recent Activity Log */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Recent Scheduler Activity
          </h2>
          {activityLog.length === 0 ? (
            <p className="text-sm text-slate-500">
              No sessions recorded yet. Use <strong>Test Activation Now</strong> above or wait for your scheduled time.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {activityLog.slice(0, 10).map((entry, idx) => (
                <div
                  key={`${entry.timestamp}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        entry.outcome === 'completed'
                          ? 'bg-emerald-50 text-emerald-700'
                          : entry.outcome === 'skipped_missed'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-sky-50 text-sky-700'
                      }`}
                    >
                      {entry.outcome.replace('_', ' ')}
                    </span>
                    <span className="font-medium text-slate-800">{entry.date}</span>
                    {entry.note && <span className="text-xs text-slate-500">— {entry.note}</span>}
                  </div>
                  <span className="text-xs text-slate-400">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
