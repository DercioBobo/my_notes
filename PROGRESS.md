# Progress

Each phase ends with: lint, type check, unit tests, build, and a git commit.

| # | Phase | Status |
|---|-------|--------|
| 1 | Setup (Vue, Vite, TS, Pinia, Router, Tailwind, Vitest, Playwright) | ✅ Done |
| 2 | Local database (Dexie, repository, merge, backup, tests) | ✅ Done |
| 3 | Layout and design | ✅ Done |
| 4 | Quick capture | ✅ Done |
| 5 | Lists and items | ✅ Done |
| 6 | Editor | ✅ Done |
| 7 | Search and shortcuts | ✅ Done |
| 8 | Settings | ✅ Done |
| 9 | Supabase and sign-in | ✅ Done (tested without a real Supabase project; see below) |
| 10 | Sync | ✅ Done (algorithm tested against a simulated server) |
| 11 | PWA | ✅ Done |
| 12 | Desktop (Tauri) | ✅ Done (installer built; tray/shortcut not tried by hand) |
| 13 | Polish | ⏳ |
| 14 | Final automated test | ⏳ |

## Log

- **Phase 1–2**: Project created with `create-vue`. The Dexie schema has `lists`, `items` and `meta`. All writes go through `src/db/repo.ts`. Capture parser, search, merge and backup are covered by 35 unit tests.
- **Phase 3–5**: Glass sidebar with smart-view cards (All / Pinned / Completed / Trash) and lists with open counts. The flat list pane has a capture bar (`#` suggestions, Enter saves and keeps focus). Items have round checkboxes with a tick animation, a collapsed Completed section, a context menu (pin, move, duplicate, delete), drag reordering (SortableJS), touch swipes (right = done, left = delete), and Undo toasts. List create, rename, colour, reorder and delete. Phone layout uses a drawer. The dev server runs on port **1420**, because 5173 was already used by another program on this PC. Checked with Playwright screenshots in light, dark and phone sizes.
  - Bug found and fixed: Enter in `Dune 3 #movies` (new list) selected the suggestion instead of saving.
- **Phase 6**: TipTap v3 editor with headings, bold, italic, bulleted, numbered and check lists, links, inline code and code blocks. The small floating glass toolbar sticks to the top of the note. Title and body auto-save 400 ms after typing and also when the editor closes, when you switch items and when the app is hidden. It opens as the third pane on a computer (≥1024 px), a right sheet on tablets, and full screen on phones. Items in the Trash open read-only with Restore and Delete forever. Changes from another device update the open note unless you are typing in it. Checked: an edit closed instantly with Esc survives a reload.
- **Phase 7**: Ctrl+K search over everything in memory (works offline). It ignores accents and case, every word must match, it searches titles, notes and list names, highlights matches, and shows recent items before you type. Global shortcuts (`N` or `/`, `1`–`9`, `[` `]`, `?`, Ctrl+,) and item shortcuts (`J`/`K`, Enter, `X`, `P`, `M`, Del, Esc). The cheat sheet opens on `?`.
  - Bug found and fixed: a shortcut pressed right after closing a dialog was ignored while the dialog faded out.
- **Phase 8**: Settings with theme (System / Light / Dark), sync status with "Sync now", the signed-in email with Sign out, Export / Import JSON, "Start with Windows" (desktop app only) and a shortcuts button. Export → wipe database → Import was checked in the browser.
- **Phase 9**: Email + password sign-in (no sign-up, no reset). With no keys the app runs in **local-only mode** with no sign-in screen. The app **refuses a secret / service_role key** even if one is put in the env file. After one sign-in, the device remembers the account, so the app opens and works offline even when the token has expired. Checked with fake keys: the sign-in gate, the "No connection" message, and opening offline after a previous sign-in.
- **Phase 10**: Sync engine (`src/sync/`). It pushes dirty rows (upsert), then pulls rows newer than the last seen server sequence number. A database trigger keeps the newest `updated_at`, so the most recent edit wins on the server and on every device. It syncs on start, 0.8 s after local edits (from any window), on reconnect, when the app becomes visible, on realtime events from other devices, every 5 minutes, and on "Sync now". Failures retry after 30 s and never block the interface. SQL with RLS is in `supabase/schema.sql`. 8 new unit tests cover two devices, offline pushes, conflicts, deletions and paging, run against a simulated server.
  - **Not tested against a real Supabase project** (no keys tonight). The first real sign-in is the moment to check it (see README → "First sync check").
- **Phase 11**: PWA with `vite-plugin-pwa` (Workbox). All files are precached and unknown paths fall back to `index.html`. It has a manifest, icons (any, maskable, Apple touch) and iPhone meta tags. A new version shows a "Reload" toast instead of reloading while you type. The service worker is not used inside the desktop app. `public/.htaccess` handles cPanel: HTTPS redirect, page refresh on any path, and caching rules. Checked on the production build: after the first visit, going offline and opening a deep link works, and capture, search and Settings all work offline.
- **Phase 12**: Tauri v2 app in `src-tauri/`. It has a tray icon (left-click opens; menu with Open / Quick capture / Quit). Closing a window hides it to the tray. **Ctrl+Shift+Space** toggles a centred, borderless quick-capture window that shares the database with the main window. There is a single-instance guard, and "Start with Windows" (autostart, starts hidden in the tray) is in Settings. The Rust tools were already on this PC, so the **real build was made**: `src-tauri\target\release\bundle\nsis\My Notes_1.0.0_x64-setup.exe` (1.4 MB) and `src-tauri\target\release\my-notes.exe`. A launch test showed the app starts and opens its "My Notes" window. Because the PC was locked overnight, the tray menu, the global shortcut and autostart could not be clicked through by hand (see Known problems).
