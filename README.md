# LinkedIn Agent (Chrome Extension — Manifest V3)

A personal, zero-backend Chrome Extension that activates on your daily schedule (`Africa/Lagos`, Monday–Friday at 09:00 AM by default), opens LinkedIn alongside an AI Assistant workspace, analyzes your images with **Gemini** (`@google/genai`, `gemini-4-hydrogen`), drafts a tailored LinkedIn post, and prepares LinkedIn's composer for your human-approved final **Post** click.

## Features
- **OS-Independent Timezone Scheduler (`Africa/Lagos`):** Uses `chrome.alarms` + `Intl.DateTimeFormat` with a configurable late-open grace window (default 30 min) and automatic missed-session skipping.
- **100% Local Storage (No Database / No Backend):** Stores schedule settings, 14-day activity log, and your local Gemini API key in `chrome.storage.local`, and stores queued image assets in `IndexedDB`.
- **Dual UI Surface (Tab + Chrome Side Panel):** Opens as a clean tab on scheduled 9:00 AM activation (bypassing Chrome's side panel gesture restriction) and opens inside Chrome's native Side Panel whenever you click the toolbar icon.
- **Multimodal Gemini Writer:** Drag-and-drop, file-pick, `Ctrl+V` clipboard paste, or pre-queue images in the Queue tab for automatic drafting at 9:00 AM. Includes 3 selectable opening hooks and 1-click tone refinements.
- **Approval-First LinkedIn Handoff:** Pre-fills LinkedIn's *"Start a post"* modal with resilient ARIA selectors plus 1-click **Copy Text** / **Copy Image** fallbacks. Never auto-clicks **Post**.

## Quick Start

1. **Install & Build**
   ```bash
   npm install
   npm run build
   ```
2. **Load into Chrome**
   - Open `chrome://extensions` in Chrome.
   - Turn on **Developer mode** (top right).
   - Click **Load unpacked** and select the `dist/` folder inside this project.
3. **Configure Schedule & Gemini Key**
   - Right-click the extension icon → **Options** (or click the gear icon inside the Side Panel).
   - Confirm your daily activation time (e.g., `09:00`, `Africa/Lagos`, Mon–Fri).
   - Paste your Gemini API key (stored locally only) and click **Save Settings**.
4. **Test Immediately**
   - Click **Test Activation Now** in Settings to verify LinkedIn + Assistant open together right away.
   - Or set the activation time 1–2 minutes ahead, keep Chrome open, and watch the background alarm trigger automatically.

## Scripts
- `npm run build` — Generates PNG icons, typechecks, and bundles `dist/` (UI pages, MV3 service worker, and IIFE LinkedIn content script).
- `npm test` — Runs the Vitest `Africa/Lagos` scheduler test suite.
- `npm run typecheck` — Runs strict TypeScript checks (`tsc --noEmit`).
