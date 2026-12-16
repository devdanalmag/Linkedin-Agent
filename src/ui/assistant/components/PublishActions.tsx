import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { copyImageBlobToClipboard } from '../../../services/images';

interface PublishActionsProps {
  text: string;
  imageBlob: Blob | null;
  completedToday: boolean;
  isPreparing: boolean;
  onPrepareLinkedIn: () => void;
  onOpenLinkedInOnly: () => void;
  onMarkCompleted: () => void;
}

export function PublishActions({
  text,
  imageBlob,
  completedToday,
  isPreparing,
  onPrepareLinkedIn,
  onOpenLinkedInOnly,
  onMarkCompleted,
}: PublishActionsProps) {
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const handleCopyText = async () => {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 2000);
    } catch {
      setCopyError('Clipboard write blocked by browser.');
    }
  };

  const handleCopyImage = async () => {
    if (!imageBlob) return;
    setCopyError(null);
    try {
      await copyImageBlobToClipboard(imageBlob);
      setCopiedImage(true);
      window.setTimeout(() => setCopiedImage(false), 2000);
    } catch {
      setCopyError('Could not copy image to clipboard.');
    }
  };

  const hasText = text.trim().length > 0;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
      <div className="flex items-start gap-2 rounded-xl bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800 border border-emerald-200/70">
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
        <span>
          <strong>Human-in-the-loop:</strong> Approving opens LinkedIn's composer with your draft pre-filled—you always make the final <strong>Post</strong> click.
        </span>
      </div>

      <button
        type="button"
        disabled={!hasText || isPreparing}
        onClick={onPrepareLinkedIn}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0A66C2] px-4 py-3 text-sm font-semibold text-white shadow-xs hover:bg-[#004182] disabled:opacity-50 transition"
      >
        {isPreparing ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Preparing LinkedIn Composer...
          </>
        ) : (
          <>
            <Send className="h-4 w-4" />
            Approve & Prepare on LinkedIn
          </>
        )}
      </button>

      {/* Bulletproof Fallbacks */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={!hasText}
          onClick={handleCopyText}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition"
        >
          {copiedText ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copiedText ? 'Copied!' : 'Copy Text'}
        </button>

        <button
          type="button"
          disabled={!imageBlob}
          onClick={handleCopyImage}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition"
        >
          {copiedImage ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <ImageIcon className="h-3.5 w-3.5" />
          )}
          {copiedImage ? 'Copied!' : 'Copy Image'}
        </button>

        <button
          type="button"
          onClick={onOpenLinkedInOnly}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          LinkedIn
        </button>
      </div>

      {copyError && <p className="text-xs text-red-600">{copyError}</p>}

      <button
        type="button"
        onClick={onMarkCompleted}
        disabled={completedToday}
        className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
          completedToday
            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
            : 'border border-emerald-600 bg-white text-emerald-700 hover:bg-emerald-50'
        }`}
      >
        <CheckCircle2 className="h-4 w-4" />
        {completedToday ? 'Marked as Posted Today' : 'Mark Today as Posted'}
      </button>
    </div>
  );
}
