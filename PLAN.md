# LinkedIn Agent — Complete A-to-Z Architecture & Implementation Plan

A personal, zero-backend **Chrome Extension (Manifest V3)** that turns daily LinkedIn posting into a consistent habit. At your configured daily time in **`Africa/Lagos` (WAT, UTC+1)**, the extension wakes up, opens LinkedIn alongside an AI Assistant workspace, analyzes your image(s) with **Gemini**, drafts a tailored LinkedIn post, and prepares LinkedIn's composer so you only have to review and click **Post**.

---

## A. Vision, Core Principles & Non-Goals

### Core Objectives
1. **Scheduled Daily Consistency:** Activate automatically on configured weekdays and time (default **Monday–Friday, 09:00 AM `Africa/Lagos`**) whenever Chrome is open, regardless of the computer's OS timezone setting.
2. **Smart Non-Intrusive Behavior:** Skip weekends, skip days where you already posted, and gracefully skip missed sessions (e.g., opening Chrome at 11:00 AM) unless configured otherwise.
3. **Multimodal AI Drafting:** Analyze uploaded, pasted, or pre-queued images (screenshots, project demos, photos, diagrams) with Gemini to write engaging, ready-to-edit LinkedIn posts.
4. **Human-in-the-Loop Publishing:** Never publish autonomously. Always require explicit user approval in the Assistant UI and leave the final LinkedIn **Post** click to you.
5. **100% Local-First (Zero Backend):** Store all settings, schedules, drafts, and queued images inside Chrome (`chrome.storage.local` + `IndexedDB`).

### Explicit Non-Goals (v1 Scope Guardrails)
* No external database (no PostgreSQL, MongoDB, Firebase, or Supabase).
* No backend server, cloud cron jobs, or user authentication/accounts.
* No SaaS billing, subscriptions, or multi-user management.
* No autonomous headless posting, auto-commenting, or LinkedIn profile scraping.

> **Important:** Keeping LinkedIn publishing strictly human-approved protects both your content quality (zero unreviewed AI text) and your LinkedIn account standing against anti-automation detection.

---

## B. Technology Stack

| Layer | Choice | Purpose |
| :--- | :--- | :--- |
| **Extension Platform** | Chrome Extension **Manifest V3** | Service worker background lifecycle, alarms, side panel, and content scripts |
| **Language** | **TypeScript 5.x** | Strict type safety across storage schemas, message passing, and alarm logic |
| **UI Framework** | **React 19 + Tailwind CSS** | Shared UI powering the Assistant Tab, Chrome Side Panel, and Settings page |
| **Build Tooling** | **Vite** (Multi-entry MV3 config) | Fast bundling of React pages, background service worker, and content scripts |
| **AI SDK & Model** | **`@google/genai`** (`gemini-4-hydrogen`) | Official Google Gen AI SDK (`interactions.create`) for multimodal image analysis & post writing |
| **Settings & State** | **`chrome.storage.local`** & **`chrome.storage.session`** | Persistent schedule/history (`local`) and ephemeral trigger locks (`session`) |
| **Binary Image Store** | **`IndexedDB`** | Local storage for queued/draft image blobs without hitting `chrome.storage` JSON limits |
| **Scheduler** | **`chrome.alarms`** + **`Intl.DateTimeFormat`** | Persistent browser timers paired with dependency-free `Africa/Lagos` timezone math |

---

## C. End-to-End System Architecture

### Execution Flow
1. **User Saves Settings (`09:00`, `Africa/Lagos`, Mon–Fri)** → Persisted in `chrome.storage.local`.
2. **Alarm Calculation** → `scheduler.ts` computes the exact UTC timestamp (`when`) for the next valid `Africa/Lagos` activation slot and registers `chrome.alarms.create('daily-linkedin-agent', { when })`.
3. **Wakeup Events (`chrome.alarms.onAlarm` or `chrome.runtime.onStartup`)** → Acquires an ephemeral concurrency lock in `chrome.storage.session` and runs `evaluateSchedule()`:
   * **Before `09:00`:** Ensures today's `09:00` alarm exists and exits silently.
   * **Between `09:00` and `09:30` (Grace Window):** If today hasn't triggered or completed yet, sets `lastTriggeredDate = today`, schedules tomorrow's alarm, and launches the LinkedIn + Assistant workflow.
   * **After `09:30` (Missed Window):** If `skipMissedSessions === true` (default), logs `skipped_missed`, schedules tomorrow's alarm, and exits without interrupting you. If `false`, runs the missed session immediately.
4. **Assistant & AI Drafting** → Reuses or opens `https://www.linkedin.com/feed/` + opens `assistant.html`. If a queued image exists and `autoGeneratePost` is enabled, Gemini (`gemini-4-hydrogen`) analyzes the image and pre-fills the draft immediately; otherwise, prompts you to drop/paste an image.
5. **Approval & LinkedIn Handoff** → You review/edit the post and click **Approve & Prepare on LinkedIn**. The content script opens LinkedIn's *"Start a post"* modal and fills your caption (with a 1-click clipboard fallback), leaving the final **Post** click to you.

### Solving the Chrome Side Panel Gesture Restriction
Chrome restricts `chrome.sidePanel.open()` to direct user gestures—calling it inside `chrome.alarms.onAlarm` throws an error.
* **Scheduled 09:00 AM Trigger (No User Gesture):** Opens `assistant.html` as an adjacent extension tab next to LinkedIn.
* **Manual Anytime Access (User Gesture):** Registers the exact same `assistant.html` as `side_panel.default_path` with `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`, so clicking the toolbar icon while on LinkedIn opens it inside Chrome's native Side Panel.

---

## D. Data Models & Local Storage Schema

### 1. `chrome.storage.local` — Settings, Secrets & Activity Log

```typescript
// Key: "agentSettings"
export interface AgentSettings {
  enabled: boolean;                    // Master on/off switch (default: true)
  activationTime: string;              // 24h "HH:mm" format (default: "09:00")
  timezone: string;                    // IANA timezone (default: "Africa/Lagos")
  activeDays: number[];                // 0=Sun .. 6=Sat (default: [1, 2, 3, 4, 5])
  graceWindowMinutes: number;          // Late-open tolerance (default: 30)
  skipMissedSessions: boolean;         // Skip if opened after grace window (default: true)
  openLinkedInAutomatically: boolean;  // Auto-open/reuse LinkedIn tab (default: true)
  focusTabOnActivation: boolean;       // Bring tab to foreground vs background+notification (default: true)
  autoGeneratePost: boolean;           // Auto-run Gemini if a queued image exists (default: true)
  requireApproval: boolean;            // Locked to true in v1
  postTone: 'professional' | 'storytelling' | 'technical' | 'concise';
  customPersonaPrompt: string;         // Optional bio/voice instructions for Gemini
  preferredModel: 'gemini-4-hydrogen' | 'gemini-4-neon' | 'gemini-4-carbon';
  lastTriggeredDate: string | null;    // "YYYY-MM-DD" in target timezone
  lastCompletedDate: string | null;    // "YYYY-MM-DD" in target timezone
}

// Key: "agentSecrets" (isolated so settings export/reset never leaks or wipes the key)
export interface AgentSecrets {
  geminiApiKey: string;
}

// Key: "activityLog" (rolling 14-day history for transparency in Settings UI)
export interface ActivityLogEntry {
  date: string;                        // "YYYY-MM-DD" in target timezone
  timestamp: number;                   // UTC epoch ms
  outcome: 'triggered' | 'completed' | 'skipped_missed' | 'manual_trigger';
  note?: string;
}
```

### 2. `chrome.storage.session` — Concurrency Lock
```typescript
export interface SessionLock {
  isEvaluatingSchedule: boolean;
  lockedAt: number;
}
```

### 3. `IndexedDB` (`linkedin-agent-db`) — Image Queue & Active Drafts
```typescript
export interface DraftItem {
  id: string;                          // UUID
  createdAt: number;
  status: 'queued' | 'drafted' | 'completed';
  imageBlob: Blob | null;              // Raw PNG/JPEG/WebP blob
  imageMimeType: string | null;
  imageName: string | null;
  userContextNote: string;             // Optional context note
  generatedHook: string;
  generatedBody: string;
  generatedHashtags: string[];
  finalEditedText: string;             // Full combined post text ready for LinkedIn
}
```

---

## E. Timezone-Safe Scheduling Matrix (`Africa/Lagos`)

`src/background/scheduler.ts` extracts date, weekday, and `HH:mm` strictly via `Intl.DateTimeFormat('en-CA', { timeZone: settings.timezone, ... })` so scheduling stays locked to `Africa/Lagos` even if the computer's OS timezone changes.

| Scenario (Assuming 09:00 AM, Mon–Fri, 30m Grace Window) | Extension Behavior |
| :--- | :--- |
| **Chrome opens at 07:00 AM (Mon)** | Does nothing; verifies the 09:00 AM `chrome.alarms` timer is registered. |
| **Chrome is already open at 09:00 AM (Mon)** | Alarm fires at 09:00 AM → Records `lastTriggeredDate` → Opens LinkedIn + Assistant. |
| **Chrome opens at 09:00 AM – 09:30 AM (Mon)** | Startup/overdue alarm sees current time is inside grace window → Starts workflow once. |
| **Chrome opens at 11:00 AM (`skipMissedSessions: true`)** | Overdue alarm fires on startup, sees `11:00 > 09:30`, logs `skipped_missed`, schedules Tue 09:00 AM, opens nothing. |
| **Chrome opens at 11:00 AM (`skipMissedSessions: false`)** | Starts today's missed workflow immediately and schedules Tue 09:00 AM. |
| **You already posted at 08:30 AM (`lastCompletedDate === today`)** | At 09:00 AM, sees today is already completed → Does nothing, schedules Tue 09:00 AM. |
| **Chrome is open at 09:00 AM on Saturday/Sunday** | Sees weekday is inactive → Does nothing, ensures Mon 09:00 AM alarm is set. |
| **You change activation time to 04:00 PM at 10:00 AM** | Clears existing alarm, recalculates 04:00 PM `Africa/Lagos` today (if not yet completed today), and arms new alarm. |
| **You disable automation toggle** | Clears `'daily-linkedin-agent'` alarm immediately; zero background triggers occur. |

---

## F. Chrome Extension Manifest V3 & API Blueprint

| Permission | Exact Responsibility |
| :--- | :--- |
| `alarms` | Wake the ephemeral MV3 service worker at the scheduled daily activation time |
| `storage` | Persist schedule settings, daily completion state, and session locks locally |
| `tabs` | Check if LinkedIn is already open (avoid duplicate tabs) and open LinkedIn + Assistant tabs |
| `scripting` | Inject/communicate with the LinkedIn composer helper when user clicks "Send to LinkedIn" |
| `sidePanel` | Allow opening the Assistant UI inside Chrome's Side Panel via the toolbar icon |
| `notifications` | Optional non-intrusive desktop notification when background activation mode is selected |
| `host_permissions` (`https://www.linkedin.com/*`) | Scoped strictly to LinkedIn (no `<all_urls>` broad access) |

---

## G. Image Discovery & Gemini AI Generation Pipeline

1. **Instant Drop / Paste / File Picker (On-Demand Mode):** Drag-and-drop an image, browse files, or press `Ctrl+V` to paste a screenshot into the Assistant UI at 09:00 AM, add an optional note, and generate.
2. **Pre-Queued Content Inbox (Zero-Friction Morning Mode):** Drop 1–5 upcoming images + notes into the **Queue** tab ahead of time (`IndexedDB`). At 09:00 AM, if `autoGeneratePost` is enabled, the agent pulls the next queued image, calls Gemini, and presents a completed draft immediately.

### Gemini Integration (`src/services/ai.ts`)
* Uses **`@google/genai`** (`client.interactions.create`) with **`gemini-4-hydrogen`**.
* Produces **3 Hook Variations**, **Formatted Post Body**, and **3–5 Hashtags**, plus 1-click refinement chips (*"Shorter"*, *"More technical"*, *"More conversational"*, *"Regenerate"*).

---

## H. LinkedIn Composer Handoff & Approval Flow

1. **Primary — Smart Composer Pre-Fill (`src/content/linkedin.ts`):** Focuses LinkedIn feed, triggers *"Start a post"* via ARIA/semantic selectors, waits for `[role="textbox"][contenteditable="true"]`, inserts approved caption text, and attaches media if supported.
2. **Fallback — Bulletproof 1-Click Clipboard:** Provides **Copy Text** and **Copy Image** buttons + **Open LinkedIn Feed**, ensuring LinkedIn DOM changes never block your daily post.
3. **Completion Lock:** Clicking **"Mark Today as Posted ✓"** records `lastCompletedDate = today` in `Africa/Lagos` and sets the toolbar badge to `✓`.

---

## I. Complete Project Directory Structure

```text
Linkedin-Agent/
├── public/
│   ├── manifest.json               # Manifest V3 declaration
│   └── icons/
│       ├── icon-16.png             # Generated 16x16 PNG
│       ├── icon-48.png             # Generated 48x48 PNG
│       └── icon-128.png            # Generated 128x128 PNG
├── src/
│   ├── background/
│   │   ├── service-worker.ts       # Top-level MV3 event listeners & message router
│   │   ├── scheduler.ts            # Africa/Lagos Intl timezone math & grace-window evaluator
│   │   ├── alarms.ts               # chrome.alarms registration, clearing & status inspection
│   │   └── workflow.ts             # Tab reuse/creation, notification & activation orchestrator
│   ├── content/
│   │   └── linkedin.ts             # Resilient ARIA-based LinkedIn composer opener & text/image filler
│   ├── ui/
│   │   ├── assistant/
│   │   │   ├── index.html          # Entry HTML (used as both 9 AM Tab AND Chrome Side Panel)
│   │   │   ├── main.tsx
│   │   │   ├── App.tsx             # Main Assistant workspace (Draft, Queue, Quick Status)
│   │   │   └── components/
│   │   │       ├── StatusBanner.tsx
│   │   │       ├── ImageDropzone.tsx
│   │   │       ├── DraftEditor.tsx
│   │   │       ├── QueueList.tsx
│   │   │       └── PublishActions.tsx
│   │   └── options/
│   │       ├── index.html          # Dedicated Extension Settings page
│   │       ├── main.tsx
│   │       └── Settings.tsx
│   ├── services/
│   │   ├── ai.ts                   # @google/genai client (gemini-4-hydrogen) multimodal post generator
│   │   ├── images.ts               # Image resizing/base64 conversion & ClipboardItem helpers
│   │   └── linkedin-bridge.ts      # Tab messaging wrapper between Assistant UI and content/linkedin.ts
│   ├── storage/
│   │   ├── settings.ts             # Typed chrome.storage.local CRUD + defaults + change listeners
│   │   └── db.ts                   # Minimal IndexedDB wrapper for queued image blobs & drafts
│   └── types/
│       └── index.ts                # Shared TypeScript interfaces
├── scripts/
│   └── generate-icons.mjs          # Node script to generate crisp 16/48/128 PNG icons
├── PLAN.md                         # Workspace copy of this A-to-Z blueprint
├── package.json
├── tsconfig.json
├── tailwind.config.js
└── vite.config.ts
```

---

## J. Six-Phase Step-by-Step Build & Verification Roadmap

1. **Phase 1 — Extension Foundation & Build Pipeline:** Vite + React + TS + Tailwind setup, generated PNG icons, MV3 `manifest.json`, minimal service worker, Side Panel + Options pages loading cleanly in `chrome://extensions`.
2. **Phase 2 — Storage Layer & Settings UI:** Typed `chrome.storage.local` persistence (`AgentSettings` + `agentSecrets`), schedule form (`09:00`, `Africa/Lagos`, Mon–Fri, grace window), next-run live preview, and 14-day activity log.
3. **Phase 3 — Timezone Scheduler & Background Alarms:** `Intl.DateTimeFormat` timezone engine, `chrome.alarms` sync on save/install/startup, session mutex locking, grace-window missed-session guard, and a **"Test Activation Now"** debug button.
4. **Phase 4 — Automatic LinkedIn & Assistant Activation (Milestone 1):** Smart LinkedIn tab reuse/creation + Assistant workspace launch at scheduled time without duplicate triggers.
5. **Phase 5 — Image Pipeline & Gemini Multimodal Writer:** `IndexedDB` image queue + drag/drop/clipboard paste + `@google/genai` (`gemini-4-hydrogen`) post generator with hook variations and tone chips.
6. **Phase 6 — Approval Workflow, LinkedIn Composer Injection & Completion Lock:** ARIA-based LinkedIn *"Start a post"* pre-fill + 1-click clipboard fallback + **"Mark Today as Posted ✓"** daily completion lock.

---

## K. Security, Privacy & Reliability Checklist

* **API Key Isolation:** Stored only in local `agentSecrets`, masked in UI, excluded from settings exports.
* **Ephemeral SW Safety:** No in-memory state or `setTimeout`; all listeners registered synchronously at top level.
* **Scoped Host Access:** Restricted strictly to `https://www.linkedin.com/*`.
* **Graceful Fallback:** 1-click clipboard copy + feed opener guarantees uninterrupted workflow even if LinkedIn updates its composer DOM.
