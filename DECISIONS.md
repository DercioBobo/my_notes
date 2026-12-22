# Decisions

Choices made while building, where the brief left room. Each one picks the simplest sensible option.

## Setup

- **Scaffold**: official `create-vue` (Vue 3.5, Vite 8, TypeScript 6, Pinia 4, Vue Router 5, Vitest 5, Playwright, ESLint + Oxlint, Prettier). Tailwind CSS v4 through the official `@tailwindcss/vite` plugin.
- **Accent colour**: iOS system blue (`#007AFF` light / `#0A84FF` dark), chosen by you before starting.
- **Icons**: `@lucide/vue` (clean line icons, tree-shaken). The app icon is drawn in `scripts/make-icons.mjs` and rendered to PNG with `sharp` (`npm run icons`).

## Data

- **Everything is an item**, of one of two kinds: a **task** (can be ticked off) or a **note** (no checkbox). Both live in the same lists, search and sync; `kind` is just a field. Changing a ticked-off task into a note un-ticks it. A note never appears in Completed.
- **Inbox is built in.** It has the fixed id `inbox` on every device and is not stored as a row, so two devices can never create two Inboxes. It cannot be renamed, recoloured or deleted.
- **Timestamps are numbers** (milliseconds since 1970), stored as `bigint` in Postgres. Comparing numbers for "most recent edit wins" is simpler and safer than comparing date strings in different formats.
- **`updatedAt` always moves forward** on a local edit (`max(now, previous + 1)`), so a local edit always beats the version it was based on, even if the clock moved back.
- **Reminders** use the `remindAt` column (milliseconds). Tasks and notes can both have one. A ticked-off task's reminder no longer counts (not in Scheduled, no alert).
- **Order**: items have a numeric `sortOrder`. New items get `-createdAt`, so the newest is on top without reading other rows. Dragging sets the value halfway between the two neighbours, so a move writes only one row (good for sync).
- **Pinned items** are shown at the top of their list.
- **Deleting a list** soft-deletes it (tombstone, so the deletion syncs) and moves all its items, including trashed ones, to the Inbox. Items that point to a list that no longer exists (for example, added on another device while offline) are shown in the Inbox.
- **Trash**: an item in the Trash has `deletedAt` set. After 30 days it is deleted for ever automatically (checked at start-up and every hour).
- **Delete forever** wipes the title and body and keeps a tiny tombstone row (`purged = true`) so other devices learn about the deletion. Tombstones are never shown or exported.
- **Import** merges by id with the same "most recent edit wins" rule, so importing the same file twice changes nothing and never creates duplicates.
- **Export** includes everything you can see, including the Trash.

## Sign-in and sync

- **Local-only mode** when `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` is missing: no sign-in screen, no network at all.
- **Secret keys are refused**: if the key is a `service_role` JWT or starts with `sb_secret_`, the app ignores it, logs an error and stays local-only.
- **Offline after first sign-in**: the device remembers the account (id + email) in `localStorage`. The app opens even if the access token has expired and you are offline; sync waits until Supabase can refresh the session. If the session is revoked, the app keeps your local notes and shows "Sign in to sync".
- **Sign out** first tries to sync, warns you if changes would be lost, then **removes all notes from this device** (they stay in your account). This keeps one account's data from mixing with another's.
- **Notes written in local-only mode** are uploaded to your account the first time you sign in, because they are still marked "not synced".
- **Server order**: every accepted write gets a number from a Postgres sequence (`seq`). Devices ask for "everything after the last number I saw", re-reading the last 50 changes each time as a safety margin. This is simpler and safer than comparing clocks.
- **Conflicts**: a `BEFORE INSERT OR UPDATE` trigger skips a write whose `updated_at` is older than the stored one. The same rule runs on the device when pulling. So "most recent edit wins" holds everywhere, at the level of a whole item (not per field).
- **Primary key** is `(user_id, id)`, so the fixed `inbox` id, and anything else, can never collide with another user.
- **Lists with the same name** (made on two devices while offline) are merged after each sync: the oldest list is kept (smaller id on a tie), with its name, colour and place; the others' items move into it and the others are deleted. Every device makes the same choice, so they agree. Names match like `#tags`. Merging is automatic because one device never makes two lists with the same name itself (the list dialog and `#tags` refuse it), so a twin can only come from sync.
- **Realtime** only says "something changed". The device then pulls, so a missed realtime message is never a problem (sync also runs on focus, on reconnect and every 5 minutes).

## Editor

- **Toolbar**: a small floating glass pill that sticks to the top of the note while you scroll. A selection bubble menu was not used, because on phones it clashes with the system text menu and the keyboard.
- **Auto-save**: 400 ms after you stop typing, plus an immediate save when the editor closes, when you switch items, or when the app goes to the background. There is no Save button.
- **Links** are added through a small inline field in the toolbar. `example.com` becomes `https://example.com`. Clicking a link while editing does not open it (so you can edit it).
- **Enter in the title** jumps to the body. **Esc** closes the editor.
- A plain-text copy of the body (`bodyText`) is saved next to the rich JSON, for search and list previews.
- **"/" menu** (Tiptap Suggestion): opens after a space or at the start of a line (not in `and/or` or URLs, never in code). It closes at the next space, so ordinary typing is never caught; every entry has a one-word name or keyword (`/h2`, `/todo`, `/warning`, `/red`). Esc closes the menu and keeps the `/` as text. ClickUp-only entries (AI, whiteboard, slides, sub-pages, buttons, columns) were left out.
- **Colours** are saved as CSS variables (`var(--note-red)`, `var(--note-red-bg)`), so one note looks right in light and dark mode and on the shared page. From the `/` menu a colour covers the whole line; the toolbar's colour button colours the selection. Like Word and Google Docs, the colour carries on to the next line after Enter.
- **Callout**: a box around blocks with a kind (Info 💡, Warning ⚠️, Success ✅, Important ❗, Note 📝); clicking the icon changes the kind. **Toggle**: Tiptap Details, open/closed is saved in the note; Enter in its title goes into it (our own handler: Tiptap's measures the page, which broke on Android).
- **Tables** have a header row; when the cursor is in one, the toolbar's table button shows row / column actions. Column resizing is off (fiddly on phones).
- **Images** are stored inside the note as data URLs (work offline, sync with the note, need no storage bucket), shrunk first to at most 1600 px and WebP (JPEG on old Safari). Small GIFs/SVGs are kept as they are. Paste, drop or `/image`; drag a corner to resize.

## Layout

- **Three panes on a computer** (≥ 1024 px): glass sidebar, flat list, editor. **Tablets** (768–1023 px): sidebar + list, with the editor as a sheet from the right. **Phones**: one pane; the sidebar is a drawer (☰ button), and the editor and Settings are full screen.
- **Where captured items go** when there is no `#tag`: the list you are looking at, or the Inbox from All / Pinned / Completed / Trash. A small "Saved to Movies – Show" message appears when the item lands in a list you are not looking at.
- **New items appear at the top** (Inbox behaviour). Pinned items stay above the others.
- **Drag to reorder** works inside a list (not in All / Pinned / Completed / Trash, which mix several lists). On touch screens, press and hold to drag.
- **Swipes on phones**: swipe right to tick off, swipe left to delete (with Undo).
- **Confirmations** use the system dialog only for things that can't be undone (delete a list, delete forever, empty Trash, sign out). Everything else has an Undo message or can simply be toggled back.
- **Search** covers titles, notes and list names, but not the Trash.

## PWA (web version)

- **Updates**: a new version shows "A new version is ready – Reload" instead of reloading by itself, so a reload never interrupts typing.
- **History-mode URLs** (`/list/inbox`) on the web, with an `.htaccess` fallback for cPanel. The desktop app uses `#/` URLs because it serves files from a custom protocol.
- **Port 1420** for the dev server, because 5173 was already taken by another program on this PC (1420 is also Tauri's default).

## Desktop (Tauri v2)

- **Installer**: NSIS `setup.exe`, installed per user (no admin rights). MSI was left out to keep the build simple.
- **Quick-capture window**: a second, hidden, transparent, borderless, always-on-top window that is created at start-up and shown or hidden by **Ctrl+Shift+Space** (which toggles). It shares IndexedDB with the main window, so items appear there at once. It also hides when it loses focus, like Spotlight.
- If **Ctrl+Shift+Space is already taken** by another program, the app still starts and logs a warning; only the shortcut is missing.
- **Closing any window hides it.** Quit is in the tray menu. A second launch brings the running app to the front (single instance).
- **Start with Windows** uses the official autostart plugin and passes `--minimized`, so the app starts in the tray without a window.
- **No service worker** inside the desktop app (not needed; files are local).
- **Content-Security-Policy** is left at Tauri's default (`null`) to avoid breaking the Supabase connection and the inline theme script. Adding a strict CSP is a possible next step.

## Push notifications

- **Web Push** (standard VAPID keys, no Firebase or Apple accounts). Each device that turns it on saves its push address in `push_subscriptions` (only its owner can see it). A browser that signs in to another account moves to that account; signing out removes it.
- **Who sends**: `pg_cron` runs every 30 seconds inside Supabase and calls the `send-reminders` Edge Function only when a reminder is due (so it costs almost nothing). The function first claims due reminders in `reminder_pushes`, so each one is pushed once, to all of the user's devices, even if two runs overlap. Reminders more than an hour late are not pushed (the app shows them in red). Addresses the push service reports as gone (404/410) are deleted.
- **Guarding the function**: deployed without the JWT check; the job sends a secret header (kept in Supabase Vault and as a function secret).
- **No double alerts**: the push and the open app use the same notification tag, so one replaces the other. With push on, the app doesn't announce again a reminder that came due more than 2 minutes before it was opened (the push already did).
- **Desktop app**: unchanged (Windows notifications while it runs or is in the tray); push is for phones and browsers.
- **What a push shows**: the title and the first line of the note ("Reminder · …"). It is encrypted between the server and the device.

## Quick capture syntax

- `#name` anywhere in the text (at the start or after a space) chooses the list. Only the **first** tag is used and removed; later tags stay in the text. Matching ignores case, spaces, `-`, `_` and accents. A new list is created from the tag with a capital first letter (`#movies` → "Movies", `#to_watch` → "To watch"). `#inbox` means the Inbox.
- `!` at the end of the title (before ` // ` if there is a body) pins the item. This also applies when it is attached to the last word (`Call bank!`).
- Text after ` // ` becomes the note body. A `!` inside the body is kept as text.
- With no `#tag`, the item goes to the list you are looking at, or to the Inbox when you are in All / Pinned / Completed / Trash.
- If only a tag is typed (`#movies`), nothing is saved.
- **Times without `@`** ("Call mom tomorrow 9am", "Pay rent on Friday", "tomorrow call the bank", "remind me to buy coffee tomorrow 8am") use the same reader as `@`, but carefully, because ordinary words can look like times: the time must be at the end of the title (before any `#tag` or `!`) or at its start; a weekday alone counts only written in full ("friday", or "on fri") and only at the end ("Friday Night Lights" stays a title); "tom" is never tomorrow ("Call Tom"); dates must use "/" ("Release 1.2" is not 1 February); a number alone is never a time ("Meet at 5"). The chip shows what was read and its × keeps the words as text. Only the title is read, never the text after ` // `. `@` wins when both are there. Settings → Reminders → "Read times without @" turns it off. A leading "remind me (to)" is dropped when a time is found.
- In the `#` suggestions, **Tab** completes the highlighted entry. **Enter** completes only when you have partly typed the name of an *existing* list (`#mo` → `#Movies`). If the tag already matches a list exactly, or would create a new list (`Dune 3 #movies` when Movies doesn't exist yet), Enter saves right away. To create a new list whose name starts like an existing one, arrow down to "Create list …" or press Space before Enter.

## Notes and reminders

- **Task or note when capturing**: the switch in the capture bar (remembered per device) decides, unless the text says otherwise: `- ` at the start makes a task, a ` // ` body makes a note. The Notes view always makes notes.
- **`@` for times**, so ordinary words like "tomorrow" in a title are never misread. Only an `@` at the start or after a space counts (`me@example.com` is ignored), and an `@word` that is not a time stays in the text (`ask @john`). Dates are day/month (`20/12`). Defaults: a day without a time is 9:00 (`@tonight` 20:00); a time alone is the next time it comes round; a weekday is the next one; `@today` after 9:00 is the next full hour.
- **Times are shown in the device's own format** (12 or 24 hours, from the system language).
- **Alerts are per device.** Each device remembers which reminders it has shown (item id + time), so a reminder alerts once on each device, and again if its time changes. Reminders missed by more than 12 hours (the app was closed) don't pop up; they are red in Scheduled.
- **No push server (yet)**: the desktop app alerts while running (including in the tray); the web/iPhone app only while it is open. Real iPhone push is on the to-do list.
- **The local database upgrade** (Dexie v2) marks existing items as tasks without marking them as changed, so the upgrade doesn't re-upload everything. On the server, the `kind` column defaults to `task`, so older app versions keep working.

## Today, repeats, snooze, sharing and voice (2026-12-22)

- **Today** = open items due by the end of today (late ones included) plus items added to Today by hand (`plannedOn`, the device's local date). Added items that weren't done drop out the next day and come back as the first suggestion ("Not done on an earlier day"). "Plan your day" suggests up to 6 open tasks: left over, pinned, due tomorrow, newest. Typing in Today adds the item to Today. Completed shows what was done today.
- **Repeating reminders** store their rule with the item (`repeat`: every day / weekday / week on some days / month on a date / year), including the time of day and the time zone it was made in. Every device and the server work the next date out from the rule, so they agree, 09:00 stays 09:00 across daylight saving, and a snooze doesn't shift the schedule. A repeating **task** ticked off moves to its next date (it is never ticked off; "Done. Next: …" with Undo). A repeating **note** moves on by itself once it has rung, on the server too (so the next push comes with the app closed). Removing the reminder stops the repeat; picking another time keeps it (like a snooze). Typed: "every sunday", "every day 8am", "daily", "every weekday 9:30", "monthly", with or without @; a repeat word at the start of a title ("Monthly report") is not read.
- **Snooze** from a notification: "10 min", "Tomorrow" (9:00), "1 hour" (Chrome shows the first two). A pushed reminder carries a token (HMAC of user, item and reminder time, keyed with the cron secret) that lets the `snooze-reminder` function move that one reminder, and only while it is still that reminder, so it works with the app closed and without a sign-in. An open app also gets the snooze directly. iPhone web notifications have no buttons. The in-app reminder message has a "10 min" button.
- **Share → My Notes**: Android, the installed web app. The service worker keeps what was shared (text, link, up to 10 pictures, shrunk like pasted ones) and /share saves it as a note in the Inbox. Not on iPhone or the desktop app (no share targets there).
- **Voice**: the browser's speech recognition (Chrome sends the sound to Google; Safari to Apple). Hidden in the desktop app (WebView2 has no speech service). Spoken times are tidied ("9 a.m." → 9am, "nine o'clock" → 9:00, a spoken "at 9" → 9:00) and then read like typed text, so it needs "Read times without @" on.

## New tasks are only saved; subtasks (2026-12-22)

- Enter opens a new item only when it is a **note** (you usually go on writing a note; a task is usually just its title). The setting is now "Open new notes right away". The hint in the capture bar follows the kind being typed. The + button and the C key follow the same rule: making tasks, they put the cursor in the capture bar (Enter saves the task); making notes (or in the Notes view), they open an empty note. The + in the editor tabs still opens an empty item.
- **Subtasks are the checklist in the note**, not separate items: nothing new to sync, and they stay where they are written. The row shows done/total; when the last box of an open task is ticked, a message offers to tick the task off (it never happens by itself: the list may not be finished).

## Tables and the Tasks card (2026-12-22)

- **Tables have their own controls** (TableControls.vue), besides the toolbar's Table menu: a handle above the current column and one left of the current row open a menu (add before/after, header row on/off, delete row/column/table); thin + bars under and beside the table add a row or a column at the end and put the cursor in it. The current cell is the one under the mouse (computer) or with the cursor (phones). Column edges are dragged to resize (computer only: prosemirror-tables needs a mouse); widths are saved in the note.
- **Tasks card**: open tasks from every list (ticked-off ones in its Completed section). Typing there makes tasks. The cards are now two per row: Today | Scheduled, All | Pinned, Tasks | Notes, Completed | Trash.

## Sorting and shared items (2026-12-22)

- **Sort** (the arrows in a list's header): Last updated (the default), Date created, Title (A–Z, numbers in number order, untitled last), Reminder date (soonest first, then the rest), or Manual. Pinned items stay on top in every order. One choice per device, for lists and All, Pinned, Tasks and Notes; Today, Scheduled, Completed and Trash keep their own order by time. Dragging to reorder works only in Manual (in the other orders a drag would be undone by the sort).
- **Shared items** show a link icon on their row (blue); it opens the share dialog with the link and Copy. The links are loaded when you sign in and again whenever the app comes back to the front (a link may have been made or stopped on another device).

## The + button on phones: a sheet at the bottom (2026-12-22)

- On phones (below 768 px) + opens a sheet at the bottom, just above the keyboard, where the thumb is (the capture bar at the top was a long reach and could hide under the keyboard). Computers keep + and C putting the cursor in the capture bar, which is already in view.
- The sheet holds the same capture bar, so everything typed works the same (#list, !, times, every …, //, the microphone). Its buttons only add those words: Add to Today, 6 PM today, Tomorrow 9 AM, Next Mon 9 AM (one reminder at a time; tap again to take it out), Pin, and List (adds `#`; the list suggestions open above the bar).
- Tasks: Enter saves and the sheet stays, saying what was added. Notes: Enter saves and opens the note. Closes with a swipe down anywhere on it but the text field (pull-to-refresh is off while it is open), a tap outside, Esc, or going to another page.
- The sheet sits above the keyboard on iPhone through the visual viewport; Android already shrinks the page (`interactive-widget=resizes-content`).
- Phones also lose the Code block button on the note toolbar (the inline Code button was already hidden); /code still makes one.

## Reminders on checklist lines (2026-12-22)

- In a note, "@…" at the very end of a checklist line ("Book flights @fri 9am") becomes that line's reminder once the cursor leaves the line (Enter, another line, closing the note). The words go; a chip shows the time, with × to remove it. Ticking the line clears it. Only with "@" (plain words in a note are too easily a date by accident), only at the end of the line, not "every …" (a line's reminder doesn't repeat).
- Settings → Reminders → "Reminders on checklist lines" (on by default, per device) switches the reading of "@…" off; reminders already made keep working.
- Kept in the note itself (attributes of the line: remindAt and an id, rid), so they sync, back up and travel with copy and paste without a new field. A copied line gets a new id.
- They ring like the item's own (in the app, and as a push when it is closed): the line's text as the title, the note's title below. No snooze buttons on them (snooze moves the item's own reminder). The note shows in Scheduled and Today by its earliest reminder, and its row shows the first line reminder ("Book flights · Tomorrow 9:00 AM").
- The server reads them from the note too (jsonpath over the note in my_notes_due_reminders, with a partial index so only notes that have one are read); each is pushed once (key "item#line").

## Calendar (2026-12-22)

- A Calendar page (sidebar, under the cards; /calendar?d=YYYY-MM-DD&m=month|week, an open item at /calendar/<id>). Month or week, weeks start on Monday, the chosen day's items listed beside the grid (computer) or under it (phone). Phones show dots in the grid and start in Week; computers show the titles (month) or time and title (week).
- What is on a day: an item's own reminder (done ones faded), the later times of a repeating one (worked out from the rule, not saved, as far as the calendar shows), reminders on checklist lines ("in Trip"), and items added to that day without a time ("Any time").
- Adding: the capture bar on the page (computer) or + (phone, the add sheet) makes the item in the Inbox with a reminder at 9:00 on the chosen day (today after 9:00: the next whole hour) when the text gives no time; anything typed (#list, @friday 3pm…) still wins.
- Moving (computer): drag an item, or a checklist line's reminder, to another day; it keeps its time, with Undo. Not the later times of a repeating one (they follow the rule) nor "Any time" items. Phones change the date in the item.
- No server change: it is all from what the app already has. Not done: Google Calendar sync, events with an end time (see the calendar subscription link in PROGRESS as a possible next step).

## Passwords

- **Change password** asks for the current password and checks it with a real sign-in before changing, so an unlocked device left open can't change it silently.
- **Reset by link, not code**: the Supabase free plan's built-in email can't be edited, and its default reset email has only a link. The link opens the web app (`/reset-password`), even when you asked from the desktop or iPhone app; you then sign in there with the new password. With a custom SMTP sender, the email could also show a code to type in any app.
- **The reset link is read once at start-up** (`src/lib/recovery.ts`) and removed from the address bar. The tokens are only used when you press "Set new password", so reloading the page doesn't waste the link.
- **One account per device**: a reset link (or request) for an email other than the one this device is signed in with is refused, so two accounts' notes never mix.
- **Minimum 8 characters**, in the app and in Supabase.

## Desktop updates

- **Tauri updater**, signed with a key kept outside the project (`~/.tauri/my-notes.key`). The app only installs updates whose signature matches the public key built into it.
- **Hosted on the website** (`/updates/latest.json` and the installer), not GitHub Releases: the code isn't on GitHub yet and there is no GitHub CLI here, and the website is already deployed from this PC. `releases/updates/` is gitignored but uploaded by `vercel deploy` (`.vercelignore` lists what to leave out, secrets included), and Vercel's build copies it into `dist/updates` after `vite build`. So the installer is never committed to git and never ends up inside the next desktop build. (`vercel build` locally was tried first: it needs symlink rights Windows doesn't give by default.)
- **Only the latest version is offered.** Every older version updates straight to it.
- **Download in the background, restart when you choose**: the message stays 60 seconds, and Settings keeps a **Restart now** button. Installing uses the passive installer (a small progress window, no questions).
- **One version number** in package.json, tauri.conf.json and Cargo.toml; `npm run release` sets all three. Settings shows it.

## New items, code blocks and tabs

- **Enter opens the new item**, because that is what was asked for. Shift+Enter keeps the old "type the next one" flow, and a per-device setting turns opening off. The desktop quick-capture window (Ctrl+Shift+Space) still only saves and hides.
- **The + button saves an empty item first** and opens it, so the normal editor and auto-save are used. If it is closed while still empty, it is deleted for ever (not sent to the Trash).
- **One code block per selection**: TipTap's own command makes one block per paragraph, so `src/lib/codeBlock.ts` replaces it. Lists are cut in two around the selected items. Selecting older, separate blocks and pressing Code block joins them.
- **Tabs live beside the URL**: the address still says which item is shown; the tab store (saved on the device) keeps the others. The tab bar shows from two tabs up, so nothing changes if you don't use tabs. A normal click replaces the current tab; new items get their own tab when several are open.

## Share links

- **One item, one link**, for anyone who has it. The 192-bit token comes after the `#`, so it never reaches the web server's logs.
- **Guests never touch the tables.** They can only call `get_shared_note` and `update_shared_note`, which check the token every time, return only the title, note, type and ticked state, and change only the title and note.
- **Guest edits don't overwrite silently**: a save says which version it started from. If the item changed since, the guest chooses "Show their version" or "Replace it with mine". The owner's own devices keep the usual rule (most recent edit wins), so an owner's edit made before a guest's change arrives replaces it.
- **No live cursors**: the guest page checks for changes every 10 seconds; the owner gets guest edits through the normal realtime sync.
- **In the Trash, a link stops working**; restoring the item makes it work again. Stop sharing deletes the token; sharing again makes a new link.
- **The owner's editor now shows incoming edits even while the cursor is in the note** (unless something typed is waiting to be saved). Before, they were ignored and the next key press overwrote them.
