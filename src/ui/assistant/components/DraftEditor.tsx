import { Loader2, RefreshCw, Sparkles, Wand2 } from 'lucide-react';
import type { PostTone } from '../../../types';

const TONES: Array<{ value: PostTone; label: string }> = [
  { value: 'professional', label: 'Professional' },
  { value: 'storytelling', label: 'Storytelling' },
  { value: 'technical', label: 'Technical' },
  { value: 'concise', label: 'Concise' },
];

const REFINEMENTS = [
  { label: 'Shorter', instruction: 'Make the post tighter and under 120 words while keeping the core insight.' },
  { label: 'More technical', instruction: 'Add sharper concrete engineering/builder depth while staying clear.' },
  { label: 'Punchier hook', instruction: 'Rewrite the 3 hooks to be bolder and stop scrolling without clickbait.' },
  { label: 'More conversational', instruction: 'Make the voice warmer, first-person, and natural like talking to a peer.' },
];

interface DraftEditorProps {
  contextNote: string;
  onChangeContextNote: (val: string) => void;
  tone: PostTone;
  onChangeTone: (tone: PostTone) => void;
  hooks: string[];
  selectedHookIndex: number;
  onSelectHook: (index: number) => void;
  finalText: string;
  onChangeFinalText: (val: string) => void;
  imageSummary: string;
  isGenerating: boolean;
  hasApiKey: boolean;
  onGenerate: (refinementInstruction?: string) => void;
  onOpenSettings: () => void;
}

export function DraftEditor({
  contextNote,
  onChangeContextNote,
  tone,
  onChangeTone,
  hooks,
  selectedHookIndex,
  onSelectHook,
  finalText,
  onChangeFinalText,
  imageSummary,
  isGenerating,
  hasApiKey,
  onGenerate,
  onOpenSettings,
}: DraftEditorProps) {
  const charCount = finalText.length;
  const overLimit = charCount > 3000;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
      {!hasApiKey && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
          <span>Add your Gemini API key in Settings to enable AI drafting.</span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
          >
            Add Key
          </button>
        </div>
      )}

      {/* Context Note */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
          Context / Angle (Optional)
        </label>
        <textarea
          rows={2}
          value={contextNote}
          onChange={(e) => onChangeContextNote(e.target.value)}
          placeholder="What should the post highlight? e.g., Shipped our Chrome extension scheduler in Lagos today..."
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0A66C2] focus:outline-none focus:ring-2 focus:ring-[#0A66C2]/20"
        />
      </div>

      {/* Tone + Generate */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {TONES.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => onChangeTone(t.value)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                tone === t.value
                  ? 'bg-[#0A66C2] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onGenerate()}
          disabled={isGenerating}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A66C2] px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[#004182] disabled:opacity-60 transition"
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Drafting...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              {finalText ? 'Regenerate' : 'Generate Post'}
            </>
          )}
        </button>
      </div>

      {imageSummary && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 border border-slate-100">
          <strong className="font-semibold text-slate-700">Gemini Vision saw:</strong> {imageSummary}
        </p>
      )}

      {/* Hook Selector */}
      {hooks.length > 1 && (
        <div className="space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Pick Opening Hook
          </div>
          <div className="space-y-1.5">
            {hooks.map((hook, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectHook(idx)}
                className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition ${
                  idx === selectedHookIndex
                    ? 'border-[#0A66C2] bg-sky-50/70 font-medium text-slate-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {hook}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Editable Post */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Post Draft (Review & Edit Before Approval)
          </label>
          <span
            className={`text-xs font-medium ${
              overLimit ? 'text-red-600 font-semibold' : 'text-slate-400'
            }`}
          >
            {charCount.toLocaleString()} / 3,000
          </span>
        </div>
        <textarea
          rows={10}
          value={finalText}
          onChange={(e) => onChangeFinalText(e.target.value)}
          placeholder="Your drafted LinkedIn post will appear here. You can also write or edit directly..."
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm leading-relaxed text-slate-900 focus:border-[#0A66C2] focus:outline-none focus:ring-2 focus:ring-[#0A66C2]/20"
        />
      </div>

      {/* Quick Refinement Chips */}
      {finalText.trim().length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 mr-1">
            <Wand2 className="h-3.5 w-3.5" />
            Refine:
          </span>
          {REFINEMENTS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={isGenerating}
              onClick={() => onGenerate(chip.instruction)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#0A66C2]/50 hover:bg-sky-50 disabled:opacity-50 transition"
            >
              <RefreshCw className="h-3 w-3" />
              {chip.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
