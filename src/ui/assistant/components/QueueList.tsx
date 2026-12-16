import { useEffect, useState } from 'react';
import { ArrowUpRight, Layers, Trash2 } from 'lucide-react';
import type { DraftItem } from '../../../types';

interface QueueListProps {
  items: DraftItem[];
  onLoadDraft: (item: DraftItem) => void;
  onDeleteDraft: (id: string) => void;
}

function QueueThumbnail({ blob }: { blob: Blob | null }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const objUrl = URL.createObjectURL(blob);
    setUrl(objUrl);
    return () => URL.revokeObjectURL(objUrl);
  }, [blob]);

  if (!url) {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
        <Layers className="h-5 w-5" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt="Queued preview"
      className="h-12 w-12 shrink-0 rounded-lg object-cover border border-slate-200"
    />
  );
}

export function QueueList({ items, onLoadDraft, onDeleteDraft }: QueueListProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
        <Layers className="mx-auto h-7 w-7 text-slate-300 mb-2" />
        <h3 className="text-sm font-semibold text-slate-800">Content Queue is Empty</h3>
        <p className="mt-1 text-xs text-slate-500">
          Drop an image in the Draft tab and click <strong>Save to Queue</strong>. When 09:00 AM arrives, LinkedIn Agent automatically pulls the next item and drafts it for you.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <div
          key={item.id}
          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <QueueThumbnail blob={item.imageBlob} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    item.status === 'queued'
                      ? 'bg-sky-50 text-[#0A66C2]'
                      : item.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {item.status}
                </span>
                <span className="truncate text-xs font-semibold text-slate-800">
                  {item.imageName ?? 'Text-only draft'}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {item.userContextNote || item.finalEditedText || 'Ready for Gemini analysis'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onLoadDraft(item)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0A66C2] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#004182]"
            >
              Load
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteDraft(item.id)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
              aria-label="Delete queued item"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
