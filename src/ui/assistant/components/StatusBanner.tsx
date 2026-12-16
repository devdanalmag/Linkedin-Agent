import { CheckCircle2, Clock, Settings as SettingsIcon } from 'lucide-react';
import type { AgentSettings, ScheduleStatusSnapshot } from '../../../types';

interface StatusBannerProps {
  settings: AgentSettings;
  status: ScheduleStatusSnapshot | null;
  onOpenSettings: () => void;
}

export function StatusBanner({ settings, status, onOpenSettings }: StatusBannerProps) {
  return (
    <header className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0A66C2] text-white font-bold text-base">
            L
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold text-slate-900">LinkedIn Agent</h1>
            <p className="truncate text-xs text-slate-500">
              {settings.activationTime} · {settings.timezone}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {status?.completedToday ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Posted Today
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                settings.enabled
                  ? 'bg-sky-50 text-[#0A66C2] ring-1 ring-sky-200'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {settings.enabled ? 'Active' : 'Paused'}
            </span>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition"
            title="Open Settings"
            aria-label="Open Settings"
          >
            <SettingsIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      {status && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
          <span>Now: {status.currentTimeFormatted}</span>
          <span>
            Next run:{' '}
            <strong className="font-semibold text-slate-700">
              {settings.enabled ? (status.nextAlarmFormatted ?? 'Unscheduled') : 'Paused'}
            </strong>
          </span>
        </div>
      )}
    </header>
  );
}
