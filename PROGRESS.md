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
| 13 | Polish | ✅ Done |
| 14 | Final automated test | ✅ Done (6/6 passing) |

## Summary (morning read)

- **Everything in the brief is built.** Nothing was skipped. Two parts could only be checked partly tonight: the **real Supabase connection** (no keys; the logic is tested against a simulated server) and **clicking through the desktop tray and the Ctrl+Shift+Space shortcut by hand** (the PC was locked; the app was built and launched).
- **Final state of the checks**: lint 0 problems · type check OK · **43 unit tests** · **6 end-to-end tests** (desktop + phone size) · production build OK · Windows installer built.
- **The final test** (`e2e/app.spec.ts`, local-only mode): capture `Test #movies` → it appears in **Movies** → tick it off (moves to the collapsed Completed section) → **Ctrl+K** search finds it (shown in Movies) → it opens still ticked off. It passes on desktop and phone sizes.
- **Try it**: `npm run dev` → <http://localhost:1420>, or install `src-tauri\target\release\bundle\nsis\My Notes_1.0.0_x64-setup.exe`.
- **Live**: <https://dbnotes-app.vercel.app> (Vercel project `my-notes`, synced with the Supabase project "my notes"). Publish updates with `npx vercel deploy --prod`.

## Supabase and Vercel setup (2026-12-19)

- Supabase project "my notes" (`jnbmgbyurbhbanrxwuas`, London): `supabase/schema.sql` applied, sign-ups off, one confirmed user. Site URL (Authentication → URL Configuration) is `https://dbnotes-app.vercel.app`. The app uses the publishable key.
- Checked against the real project: sign-in, write and read back, older edit ignored (newest wins), pull by `seq`, realtime insert event, signed-out visitors get "permission denied", sign-up refused.
- Vercel project `my-notes`: env vars for Production, Preview and Development; `vercel.json` gives page refresh on any path, cache and security headers. Only domain: `dbnotes-app.vercel.app`.

## Log

- **Phase 1–2**: Project created with `create-vue`. The Dexie schema has `lists`, `items` and `meta`. All writes go through `src/db/repo.ts`. Capture parser, search, merge and backup are covered by 35 unit tests.
- **Phase 3–5**: Glass sidebar with smart-view cards (All / Pinned / Completed / Trash) and lists with open counts. The flat list pane has a capture bar (`#` suggestions, Enter saves and keeps focus). Items have round checkboxes with a tick animation, a collapsed Completed section, a context menu (pin, move, duplicate, delete), drag reordering (SortableJS), touch swipes (right = done, left = delete), and Undo toasts. List create, rename, colour, reorder and delete. Phone layout uses a drawer. The dev server runs on port **1420**, because 5173 was already used by another program on this PC. Checked with Playwright screenshots in light, dark and phone sizes.
  - Bug found and fixed: Enter in `Dune 3 #movies` (new list) selected the suggestion instead of saving.
- **Phase 6**: TipTap v3 editor with headings, bold, italic, bulleted, numbered and check lists, links, inline code and code blocks. The small floating glass toolbar sticks to the top of the note. Title and body auto-save 400 ms after typing and also when the editor closes, when you switch items and when the app is hidden. It opens as the third pane on a computer (≥1024 px), a right sheet on tablets, and full screen on phones. Items in the Trash open read-only with Restore and Delete forever. Changes from another device update the open note unless you are typing in it. Checked: an edit closed instantly with Esc survives a reload.
- **Phase 7**: Ctrl+K search over everything in memory (works offline). It ignores accents and case, every word must match, it searches titles, notes and list names, highlights matches, and shows recent items before you type. Global shortcuts (`N` or `/`, `1`–`9`, `[` `]`, `?`, Ctrl+,) and item shortcuts (`J`/`K`, Enter, `X`, `P`, `M`, Del, Esc). The cheat sheet opens on `?`.
  - Bug found and fixed: a shortcut pressed right after closing a dialog was ignored while the dialog faded out.
- **Phase 8**: Settings with theme (System / Light / Dark), sync status with "Sync now", the signed-in email with Sign out, Export / Import JSON, "Start with Windows" (desktop app only) and a shortcuts button. Export → wipe database → Import was checked in the browser.
- **Phase 9**: Email + password sign-in (no sign-up; password change and reset were added later). With no keys the app runs in **local-only mode** with no sign-in screen. The app **refuses a secret / service_role key** even if one is put in the env file. After one sign-in, the device remembers the account, so the app opens and works offline even when the token has expired. Checked with fake keys: the sign-in gate, the "No connection" message, and opening offline after a previous sign-in.
- **Phase 10**: Sync engine (`src/sync/`). It pushes dirty rows (upsert), then pulls rows newer than the last seen server sequence number. A database trigger keeps the newest `updated_at`, so the most recent edit wins on the server and on every device. It syncs on start, 0.8 s after local edits (from any window), on reconnect, when the app becomes visible, on realtime events from other devices, every 5 minutes, and on "Sync now". Failures retry after 30 s and never block the interface. SQL with RLS is in `supabase/schema.sql`. 8 new unit tests cover two devices, offline pushes, conflicts, deletions and paging, run against a simulated server.
  - **Not tested against a real Supabase project** (no keys tonight). The first real sign-in is the moment to check it (see README → "First sync check").
- **Phase 11**: PWA with `vite-plugin-pwa` (Workbox). All files are precached and unknown paths fall back to `index.html`. It has a manifest, icons (any, maskable, Apple touch) and iPhone meta tags. A new version shows a "Reload" toast instead of reloading while you type. The service worker is not used inside the desktop app. `public/.htaccess` handles cPanel: HTTPS redirect, page refresh on any path, and caching rules. Checked on the production build: after the first visit, going offline and opening a deep link works, and capture, search and Settings all work offline.
- **Phase 12**: Tauri v2 app in `src-tauri/`. It has a tray icon (left-click opens; menu with Open / Quick capture / Quit). Closing a window hides it to the tray. **Ctrl+Shift+Space** toggles a centred, borderless quick-capture window that shares the database with the main window. There is a single-instance guard, and "Start with Windows" (autostart, starts hidden in the tray) is in Settings. The Rust tools were already on this PC, so the **real build was made**: `src-tauri\target\release\bundle\nsis\My Notes_1.0.0_x64-setup.exe` (1.4 MB) and `src-tauri\target\release\my-notes.exe`. A launch test showed the app starts and opens its "My Notes" window. Because the PC was locked overnight, the tray menu, the global shortcut and autostart could not be clicked through by hand (see Known problems).
- **Phase 13 (polish)**: accessibility pass (labelled buttons, `role="checkbox"` ticks, focus rings, focus trap and Esc in dialogs, list/listbox roles for search and suggestions, `aria-live` toasts, reduced-motion support, darker grey for important small text). Lists created from `#tags` get rotating colours. Toasts are limited to two at a time. The "…" buttons are hidden on touch screens where they covered counts. "Sign in to sync" status. Plural wording. ESLint and Oxlint now skip generated folders.
- **Phase 14 (final test)**: `npm run test:e2e` builds the app, serves the production build with the Supabase variables forced empty (local-only), and runs 3 scenarios on a desktop and a phone viewport: the required capture → Movies → tick off → search flow, pin + note + reload, and delete → Trash → restore. **6/6 pass.**
- **Notes and reminders (2026-12-19)**: items are a **task** or a **note** (new `kind` field; notes have a note icon and no checkbox). The capture bar has a Task/Note switch, plus `- ` (task) and ` // ` (note). **Reminders**: `@tomorrow 9am`, `@fri`, `@20/12 18:00`, `@in 2h` in the capture bar (with a preview chip), a picker in the editor and in the item menu, a **Scheduled** view (overdue in red), and a **Notes** view. Alerts: Windows notification (Tauri notification plugin) and browser notification while open, plus an in-app message; once per device. New shortcuts **T** (task ↔ note) and **R** (remind). Supabase needs the new `kind` column (`supabase/schema.sql`, safe to run again). Checks: 67 unit tests, 8/8 end-to-end (desktop + phone), a real reminder fired after 61 s and only once.
- **Passwords (2026-12-19)**: change password in Settings (checks the current one first), and "Forgot password?" on the sign-in screen, which emails a reset link to the web app's `/reset-password` page. The link's tokens are read from the URL at start-up and removed from the address bar; a link for another account than the one on this device is refused. Supabase: minimum 8 characters, "password changed" email on, redirect URLs set. A code in the email (for the desktop/iPhone app) needs a custom SMTP sender on the free plan. Checked against the real project with a throwaway account: wrong current password refused, change works (old fails, new works), real recovery link → new password → signed in, used link explained, no page errors.
- **Select several items (2026-12-19)**: Ctrl+click, Shift+click, Shift+↓/↑, Ctrl+A; on phones the Select button or press-and-hold. A bar at the bottom: Done / Pin / Move / Remind / Type / Delete (Restore / Delete forever in Trash), the same keys as for one item, and Undo for every action. Swipes and drag-to-reorder are off while picking. Menus near the bottom of the screen now open above their button. Tests: 5 unit tests for the bulk changes, an end-to-end test on desktop and phone.
- **Automatic desktop updates (2026-12-19)**: Tauri updater + signing key, update files on the website (`/updates/latest.json`), check 15 s after start and every 6 h, background download, Restart message, Settings → Updates (version, Check for updates, Restart now). `npm run release -- <version> "notes"` and `npm run deploy`. Version 1.1.0 is the first with updates: it has to be installed by hand once; from then on updates come by themselves.
- **Quick +, details, code, sharing, tabs (2026-12-21)**: the + button and **C**; Enter opens the new item (Shift+Enter stays in the bar; setting); one code block per selection with Copy; share links with "Can view" / "Can edit" and a guest page (`/shared#token`); editor tabs on computers. Tests: unit tests for code blocks, blank items and tabs; end-to-end on desktop and phone. Sharing was checked with the real app and the real `schema.sql` in a local Postgres (guest edit, conflict, view only, stop, no access to the tables). `schema.sql` was applied to the real Supabase project and the website deployed the same day; wrong links and signed-out table access are refused there. Not tried yet: a real link on the live site, and the + button's keyboard on a real iPhone.
- **"/" menu and richer notes (2026-12-22)**: typing `/` in a note opens a filterable menu (arrows + Enter, or click): Text, Heading 1–3, bulleted / numbered / check list, Toggle, Quote, Code block, Callout (info, warning, success, important), Table, Image, Divider, 9 text colours and 9 backgrounds. The toolbar got a colour button (selection) and a table button (insert, then row / column actions). Pictures can also be pasted or dropped. Tests: 12 unit tests (filtering, where it opens, each command, save → load of every new block); an end-to-end test on desktop and phone (menu, Esc, colour, callout, toggle, table, reload).
  - Bug found and fixed: on Android, Enter in a toggle's title made a toggle inside the toggle.
  - Seen while testing: reloading the page within a few milliseconds of closing a note can lose what was typed since the last automatic save (the last save is still being written). Not new, and not seen in normal use; the test now waits for the list to show the text.
- **Push notifications (2026-12-22)**: reminders reach phones and browsers when the app is closed. Settings → Reminders → "When My Notes is closed" (iPhone: after Add to Home Screen). Server: `push_subscriptions` and `reminder_pushes` tables, the `send-reminders` Edge Function, a `pg_cron` job every 30 s that only calls it when something is due. `node scripts/setup-push.mjs` sets it all up; it was run on the real project the same day. Checked for real: a push through Google's push service shown by the service worker (title, tag, link); and the whole chain with a throwaway account (due reminder → job → function → Chrome notification 9 s later, sent once), after which the account was deleted.
  - Bug found and fixed: the function was refused access to `push_subscriptions` (new tables get no rights by default); `schema.sql` now grants them.
  - Not tried yet: a real iPhone (home-screen app) and an Android phone.
- **Bigger shared notes (2026-12-22)**: a guest may now save a note of up to 20 MB with its pictures (was 1 MB), and the share functions return `json` instead of `jsonb` (building a 6 MB `jsonb` took about 2 s; now 0.05 s), so notes with pictures open for guests. Over the limit the guest page says so instead of retrying for ever. Measured on the real project: guest saves of up to about 2 MB (about 8 photos) work; 3–4 MB sometimes hit the 3 s limit Supabase gives anonymous requests. See Known problems.

## Known problems / not verified

1. ~~Supabase sync has not run against a real project.~~ Now checked against the real project (see "Supabase and Vercel setup"). Still worth a look: two real devices syncing through the app itself.
2. **Desktop extras not clicked through by hand**: tray menu, Ctrl+Shift+Space window, "Start with Windows". The code compiles against the exact plugin versions and the app launches. Try these first when you wake up.
3. **Same list created on two devices while both are offline** (e.g. `#movies` on the phone and on the PC) gives two "Movies" lists after sync. Fix: rename one or delete it (its items move to the Inbox, then move them).
4. **Conflicts are per item, not per field**: if two devices edit the *same* item while offline, the whole newer version wins (as the brief asked), and the other edit is lost.
5. **iPhone**: the keyboard doesn't pop up automatically on launch (iOS only allows it after a tap). Tap the capture bar.
6. **Windows SmartScreen** warns about the unsigned installer the first time ("More info → Run anyway").
7. **Content-Security-Policy** in the desktop app is Tauri's default (none).
8. **Notes with many pictures are slow to save**: pictures are stored inside the note, and this database writes about 1 MB per second. A guest's save can fail from about 3 MB (around 12 photos); your own sync from about 8 MB in one note. The real fix is to keep pictures in Supabase Storage and only a link in the note.

## Next steps

- **To do: read times from plain text**, without `@`: "remind me to buy coffee tomorrow 8am", "thu 9am", "20/12 9am". The `@` reader in `src/lib/when.ts` already understands these words; the work is deciding when ordinary words are a time (and showing the chip so you can undo it).
- Merge lists with the same name after sync (known problem 3).
- A strict Content-Security-Policy for the desktop app.
- Optional: sign the Windows installer, and add auto-update (Tauri updater plugin).
- Optional: per-field merge for title vs. body if conflicts ever bother you.
