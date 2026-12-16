import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Layers, Trash2, Upload } from 'lucide-react';

interface ImageDropzoneProps {
  imageBlob: Blob | null;
  imageName: string | null;
  onSelectImage: (file: File) => void;
  onClearImage: () => void;
  onAddToQueue: () => void;
  canQueue: boolean;
}

export function ImageDropzone({
  imageBlob,
  imageName,
  onSelectImage,
  onClearImage,
  onAddToQueue,
  canQueue,
}: ImageDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!imageBlob) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageBlob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageBlob]);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file.type.startsWith('image/')) return;
    onSelectImage(file);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <ImagePlus className="h-3.5 w-3.5 text-[#0A66C2]" />
          Visual Context (Image / Screenshot)
        </div>
        {canQueue && (
          <button
            type="button"
            onClick={onAddToQueue}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200 transition"
            title="Save this image and note to the morning queue"
          >
            <Layers className="h-3.5 w-3.5" />
            Save to Queue
          </button>
        )}
      </div>

      {previewUrl ? (
        <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
          <img
            src={previewUrl}
            alt={imageName ?? 'Selected post visual'}
            className="max-h-56 w-full object-contain bg-slate-900/5"
          />
          <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 border-t border-slate-200">
            <span className="truncate text-xs font-medium text-slate-600">
              {imageName ?? 'Pasted image'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-[#0A66C2] hover:bg-sky-50"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={onClearImage}
                className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                aria-label="Remove image"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
            isDragging
              ? 'border-[#0A66C2] bg-sky-50/70'
              : 'border-slate-300 bg-slate-50/70 hover:border-[#0A66C2]/60 hover:bg-slate-50'
          }`}
        >
          <Upload className="h-6 w-6 text-[#0A66C2] mb-2" />
          <p className="text-sm font-semibold text-slate-800">
            Drop an image, click to browse, or press Ctrl+V
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Screenshots, code demos, charts, or photos · PNG, JPG, WebP
          </p>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
