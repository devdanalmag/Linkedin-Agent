import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Layers, PenSquare } from 'lucide-react';
import { composeFullPost, generateLinkedInPost } from '../../services/ai';
import { extractImageFromClipboardEvent } from '../../services/images';
import { preparePostInLinkedIn } from '../../services/linkedin-bridge';
import {
  createEmptyDraft,
  deleteDraft,
  getNextQueuedDraft,
  listDrafts,
  saveDraft,
} from '../../storage/db';
import {
  DEFAULT_SETTINGS,
  getSecrets,
  getSettings,
} from '../../storage/settings';
import type {
  AgentSettings,
  DraftItem,
  PostTone,
  ScheduleStatusSnapshot,
} from '../../types';
import { DraftEditor } from './components/DraftEditor';
import { ImageDropzone } from './components/ImageDropzone';
import { PublishActions } from './components/PublishActions';
import { QueueList } from './components/QueueList';
import { StatusBanner } from './components/StatusBanner';

export function App() {
  const [activeTab, setActiveTab] = useState<'draft' | 'queue'>('draft');
  const [settings, setSettings] = useState<AgentSettings>(DEFAULT_SETTINGS);
  const [apiKey, setApiKey] = useState('');
  const [status, setStatus] = useState<ScheduleStatusSnapshot | null>(null);
  const [queueItems, setQueueItems] = useState<DraftItem[]>([]);

  // Active editor state
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [imageName, setImageName] = useState<string | null>(null);
  const [contextNote, setContextNote] = useState('');
  const [tone, setTone] = useState<PostTone>('professional');
  const [hooks, setHooks] = useState<string[]>([]);
  const [selectedHookIndex, setSelectedHookIndex] = useState(0);
  const [body, setBody] = useState('');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [imageSummary, setImageSummary] = useState('');
  const [finalText, setFinalText] = useState('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);

  const autoRanRef = useRef(false);

  const refreshStatusAndQueue = useCallback(async () => {
    const [loadedSettings, loadedSecrets, drafts] = await Promise.all([
      getSettings(),
      getSecrets(),
      listDrafts(),
    ]);
    setSettings(loadedSettings);
    setApiKey(loadedSecrets.geminiApiKey);
    setTone(loadedSettings.postTone);
    setQueueItems(drafts);

    try {
      const resp = (await chrome.runtime.sendMessage({ type: 'GET_STATUS' })) as {
        ok: boolean;
        status?: ScheduleStatusSnapshot;
      };
      if (resp?.ok && resp.status) {
        setStatus(resp.status);
      }
    } catch {
      // ignore if service worker restarting
    }

    return { loadedSettings, loadedSecrets };
  }, []);

  const runGeneration = useCallback(
    async (opts: {
      apiKeyOverride?: string;
      settingsOverride?: AgentSettings;
      imageOverride?: Blob | null;
      noteOverride?: string;
      toneOverride?: PostTone;
      refinementInstruction?: string;
      draftIdOverride?: string | null;
    } = {}) => {
      const activeSettings = opts.settingsOverride ?? settings;
      const activeKey = opts.apiKeyOverride ?? apiKey;
      const activeBlob = opts.imageOverride !== undefined ? opts.imageOverride : imageBlob;
      const activeNote = opts.noteOverride !== undefined ? opts.noteOverride : contextNote;
      const activeTone = opts.toneOverride ?? tone;

      setIsGenerating(true);
      setFeedback(null);

      try {
        const result = await generateLinkedInPost({
          apiKey: activeKey,
          model: activeSettings.preferredModel,
          tone: activeTone,
          customPersonaPrompt: activeSettings.customPersonaPrompt,
          imageBlob: activeBlob,
          userContextNote: activeNote,
          refinementInstruction: opts.refinementInstruction,
          existingDraftText: opts.refinementInstruction ? finalText : undefined,
        });

        setHooks(result.hooks);
        setSelectedHookIndex(0);
        setBody(result.body);
        setHashtags(result.hashtags);
        setImageSummary(result.imageSummary);

        const combined = composeFullPost(result.hooks[0] ?? '', result.body, result.hashtags);
        setFinalText(combined);

        const targetId = opts.draftIdOverride ?? activeDraftId;
        if (targetId) {
          const existing = queueItems.find((q) => q.id === targetId);
          if (existing) {
            await saveDraft({
              ...existing,
              status: 'drafted',
              generatedHooks: result.hooks,
              selectedHookIndex: 0,
              generatedBody: result.body,
              generatedHashtags: result.hashtags,
              finalEditedText: combined,
            });
            setQueueItems(await listDrafts());
          }
        }

        setFeedback({
          type: 'success',
          text: 'Draft ready! Review, edit any wording, then click Approve & Prepare on LinkedIn.',
        });
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to generate post with Gemini.',
        });
      } finally {
        setIsGenerating(false);
      }
    },
    [activeDraftId, apiKey, contextNote, finalText, imageBlob, queueItems, settings, tone],
  );

  // Initial load + optional 9 AM auto-draft from queue
  useEffect(() => {
    void (async () => {
      const { loadedSettings, loadedSecrets } = await refreshStatusAndQueue();

      const params = new URLSearchParams(window.location.search);
      const shouldAuto = params.get('auto') === '1';

      if (shouldAuto && !autoRanRef.current) {
        autoRanRef.current = true;
        const nextQueued = await getNextQueuedDraft();
        if (nextQueued) {
          setActiveDraftId(nextQueued.id);
          setImageBlob(nextQueued.imageBlob);
          setImageName(nextQueued.imageName);
          setContextNote(nextQueued.userContextNote);

          if (loadedSecrets.geminiApiKey.trim()) {
            setFeedback({
              type: 'info',
              text: `Loaded queued asset "${nextQueued.imageName ?? 'Draft'}" and generating today's post...`,
            });
            await runGeneration({
              apiKeyOverride: loadedSecrets.geminiApiKey,
              settingsOverride: loadedSettings,
              imageOverride: nextQueued.imageBlob,
              noteOverride: nextQueued.userContextNote,
              toneOverride: loadedSettings.postTone,
              draftIdOverride: nextQueued.id,
            });
          } else {
            setFeedback({
              type: 'info',
              text: 'Loaded your queued image. Add your Gemini API key in Settings to auto-generate captions.',
            });
          }
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Global Ctrl+V clipboard image paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = extractImageFromClipboardEvent(e);
      if (!file) return;
      setImageBlob(file);
      setImageName(file.name || `screenshot-${new Date().toISOString().slice(11, 19)}.png`);
      setActiveTab('draft');
      setFeedback({ type: 'info', text: 'Image pasted from clipboard.' });
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleSelectHook = (index: number) => {
    setSelectedHookIndex(index);
    const chosenHook = hooks[index] ?? '';
    setFinalText(composeFullPost(chosenHook, body, hashtags));
  };

  const handleSaveToQueue = async () => {
    if (!imageBlob && !contextNote.trim()) return;
    const item = createEmptyDraft({
      status: 'queued',
      imageBlob,
      imageMimeType: imageBlob?.type ?? null,
      imageName: imageName ?? (imageBlob ? 'queued-image.png' : 'Topic note'),
      userContextNote: contextNote,
      finalEditedText: finalText,
    });
    await saveDraft(item);
    setQueueItems(await listDrafts());
    setImageBlob(null);
    setImageName(null);
    setContextNote('');
    setFinalText('');
    setHooks([]);
    setBody('');
    setHashtags([]);
    setImageSummary('');
    setActiveDraftId(null);
    setFeedback({
      type: 'success',
      text: 'Saved to morning queue! It will auto-load on your next scheduled LinkedIn session.',
    });
  };

  const handleLoadFromQueue = (item: DraftItem) => {
    setActiveDraftId(item.id);
    setImageBlob(item.imageBlob);
    setImageName(item.imageName);
    setContextNote(item.userContextNote);
    setHooks(item.generatedHooks);
    setSelectedHookIndex(item.selectedHookIndex);
    setBody(item.generatedBody);
    setHashtags(item.generatedHashtags);
    setFinalText(item.finalEditedText);
    setActiveTab('draft');
    setFeedback({ type: 'info', text: `Loaded "${item.imageName ?? 'draft'}" into editor.` });
  };

  const handleDeleteFromQueue = async (id: string) => {
    await deleteDraft(id);
    if (activeDraftId === id) {
      setActiveDraftId(null);
    }
    setQueueItems(await listDrafts());
  };

  const handlePrepareLinkedIn = async () => {
    setIsPreparing(true);
    setFeedback(null);
    try {
      const result = await preparePostInLinkedIn({
        text: finalText,
        imageBlob,
        imageName,
        imageMimeType: imageBlob?.type ?? null,
      });

      setFeedback({
        type: result.ok ? 'success' : 'info',
        text: result.message,
      });
    } finally {
      setIsPreparing(false);
    }
  };

  const handleOpenLinkedInOnly = async () => {
    await chrome.runtime.sendMessage({ type: 'OPEN_LINKEDIN_TAB', focus: true });
  };

  const handleMarkCompleted = async () => {
    const resp = (await chrome.runtime.sendMessage({
      type: 'MARK_COMPLETED_TODAY',
    })) as { ok: boolean; status?: ScheduleStatusSnapshot };
    if (resp?.ok && resp.status) {
      setStatus(resp.status);
    }
    if (activeDraftId) {
      const existing = queueItems.find((q) => q.id === activeDraftId);
      if (existing) {
        await saveDraft({ ...existing, status: 'completed', finalEditedText: finalText });
        setQueueItems(await listDrafts());
      }
    }
    setFeedback({
      type: 'success',
      text: "Great work! Marked today's LinkedIn session as posted.",
    });
  };

  const queuedCount = queueItems.filter((i) => i.status === 'queued').length;

  return (
    <div className="min-h-screen bg-slate-50 px-3 py-4 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-2xl space-y-4">
        <StatusBanner
          settings={settings}
          status={status}
          onOpenSettings={() => chrome.runtime.openOptionsPage()}
        />

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('draft')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              activeTab === 'draft'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PenSquare className="h-3.5 w-3.5" />
            Draft & Approve
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              activeTab === 'queue'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Queue ({queuedCount})
          </button>
        </div>

        {feedback && (
          <div
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : feedback.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-sky-200 bg-sky-50 text-sky-900'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {activeTab === 'draft' ? (
          <div className="space-y-4">
            <ImageDropzone
              imageBlob={imageBlob}
              imageName={imageName}
              onSelectImage={(file) => {
                setImageBlob(file);
                setImageName(file.name);
              }}
              onClearImage={() => {
                setImageBlob(null);
                setImageName(null);
                setImageSummary('');
              }}
              onAddToQueue={handleSaveToQueue}
              canQueue={Boolean(imageBlob || contextNote.trim())}
            />

            <DraftEditor
              contextNote={contextNote}
              onChangeContextNote={setContextNote}
              tone={tone}
              onChangeTone={setTone}
              hooks={hooks}
              selectedHookIndex={selectedHookIndex}
              onSelectHook={handleSelectHook}
              finalText={finalText}
              onChangeFinalText={setFinalText}
              imageSummary={imageSummary}
              isGenerating={isGenerating}
              hasApiKey={apiKey.trim().length > 0}
              onGenerate={(instruction) => void runGeneration({ refinementInstruction: instruction })}
              onOpenSettings={() => chrome.runtime.openOptionsPage()}
            />

            <PublishActions
              text={finalText}
              imageBlob={imageBlob}
              completedToday={Boolean(status?.completedToday)}
              isPreparing={isPreparing}
              onPrepareLinkedIn={() => void handlePrepareLinkedIn()}
              onOpenLinkedInOnly={() => void handleOpenLinkedInOnly()}
              onMarkCompleted={() => void handleMarkCompleted()}
            />
          </div>
        ) : (
          <QueueList
            items={queueItems}
            onLoadDraft={handleLoadFromQueue}
            onDeleteDraft={(id) => void handleDeleteFromQueue(id)}
          />
        )}
      </div>
    </div>
  );
}
