# My Notes

A personal, fast inbox that combines notes and reminders. Open it, type `Dune 3 #movies`, press Enter, and it's saved, even offline. Organise later.

- **Web app / PWA**: installable on iPhone (Add to Home Screen) and in Chrome or Edge. Works offline.
- **Windows app** (Tauri): tray icon, closing hides it to the tray, **Ctrl+Shift+Space** opens quick capture from anywhere, optional start with Windows.
- **Local-first**: everything is saved on the device first. Sync with Supabase runs in the background. The most recent edit wins.
- **Local-only mode**: without Supabase keys the app works fully, with no account.

Each item is a **task** (with a checkbox) or a **note** (no checkbox, for jotting things down). The icon at the left of the capture bar sets the default; while typing, the **Task | Note** chip (or **Alt+N**) changes it for that one item. Press **T** on an item to change it later.

Quick capture syntax:

| Type | Does |
|------|------|
| `#list` | Files it in that list (and creates the list) |
| `!` at the end | Pins it |
| ` // ` | Text after it becomes the note body, and makes it a **note** |
| `- ` at the start | Makes it a **task**, whatever the switch says (`- Call bank // ask about fees`) |
| `@…` | Sets a **reminder**: `@tomorrow 9am`, `@fri`, `@fri 14:00`, `@20/12 18:00`, `@in 2h`, `@tonight`. A chip shows the time before you press Enter. |

Reminders also have a picker in the editor ("Remind me") and in the item menu (**R**). The **Scheduled** view lists them by time; overdue ones are red. They pop up as a Windows notification from the desktop app (also from the tray), and as a browser notification while the web app is open (allow it once in Settings → Reminders). Press `?` in the app for all keyboard shortcuts.

**Select several items** to act on them together: **Ctrl+click** (pick one), **Shift+click** (pick a range) or **Ctrl+A** (everything in view) on a computer. On a phone, tap **Select** at the top, or press and hold an item. A bar at the bottom then marks them done, pins, moves to a list, sets a reminder, switches task ↔ note, or deletes. Each action can be undone from the message that follows.

---

**New items open right away.** Enter saves the line and opens the details, with the cursor in the note; **Esc** goes back to the capture bar. **Shift+Enter** saves without opening, to write several in a row (Settings → New items turns opening off). The round **+** button (or **C**) opens an empty item at once; if you write nothing, it leaves nothing behind.

**Code**: select some lines and press **Code** or **Code block**: they become one block with a **Copy** button.

**Tabs (computer only)**: middle-click an item, press **Shift+Enter** on it, or choose **Open in new tab** in its menu. **Alt+1–9** changes tab.

**Make room (computer only)**: drag the line between the list and the open item (double-click it to reset). The button at the top of the sidebar, or **Ctrl+\**, hides and shows the sidebar. Both are remembered on the device.

**Share by link**: the share button in an open item makes a link for people without an account: **Can view** or **Can edit** (title and note only). **Stop sharing** ends the link at once. This needs Supabase; if you set it up before sharing existed, run `supabase/schema.sql` again (step 2.2).

---

## Contents

1. [Run it on this PC](#1-run-it-on-this-pc)
2. [Set up Supabase (sync between devices)](#2-set-up-supabase-sync-between-devices)
3. [Add your keys](#3-add-your-keys)
4. [Put the web version online (Vercel, or cPanel)](#4-put-the-web-version-online-vercel-or-cpanel)
5. [Install it on your iPhone](#5-install-it-on-your-iphone)
6. [Build the Windows .exe](#6-build-the-windows-exe)
7. [Back up your data](#7-back-up-your-data)
8. [Useful commands](#8-useful-commands)

---

## 1. Run it on this PC

You need **Node.js 22 or newer** (already installed here, in `C:\Program Files\nodejs`).

```powershell
npm install
npm run dev
```

Open <http://localhost:1420>. Without keys it runs in **local-only mode**: nothing leaves your computer.

> Port 1420 is used because another program on this PC already uses Vite's usual port, 5173.

---

## 2. Set up Supabase (sync between devices)

Do this once. It takes about 10 minutes.

### 2.1 Create the project

1. Go to <https://supabase.com>, sign in and click **New project**.
2. Pick a name (for example `my-notes`), a strong database password (save it in your password manager) and the region closest to you.
3. Wait until the project is ready.

### 2.2 Create the tables, security rules and realtime

1. In the project, open **SQL Editor** → **New query**.
2. Open the file [`supabase/schema.sql`](supabase/schema.sql) from this folder, copy **all** of it, paste it into the editor, and click **Run**.
3. You should see "Success. No rows returned".

This one script:
- creates the `lists`, `items` and `shares` (share links) tables,
- adds the "most recent edit wins" rule,
- turns on **Row Level Security** so only your user can read or write your rows (visitors who aren't signed in get nothing),
- **turns on realtime** for both tables (so other devices update instantly).

You can run it again safely at any time.

> To check realtime: **Database → Publications → supabase_realtime** should list `lists` and `items`.

### 2.3 Turn off sign-ups

1. Go to **Authentication** → **Sign In / Providers** (in some versions: **Authentication → Providers** or **Settings**).
2. Turn **off** "Allow new users to sign up".
3. Keep the **Email** provider **on**. "Confirm email" can stay on; the user you create below is confirmed automatically.

Now nobody can create an account on your project, not even with your public key.

### 2.4 Create your user

1. Go to **Authentication** → **Users** → **Add user** → **Create new user**.
2. Enter your email and a strong password.
3. Tick **Auto Confirm User** (if shown) and click **Create user**.

This email and password are what you type in the app. There's no sign-up.

**Passwords** (at least 8 characters):
- **Change it**: Settings → Sync → **Change password** (type the current one, then the new one twice).
- **Forgot it**: on the sign-in screen, **Forgot password?** → **Email me a reset link**. The link opens the web app's "Choose a new password" page; after saving you are signed in there. In the Windows app or the iPhone home-screen app, then sign in with the new password. The link works once, for 1 hour.
- Supabase emails you when the password changes. Its free built-in email allows only about 2 emails an hour and the wording can't be edited; adding your own email sender (**Authentication → Emails → SMTP**, e.g. Resend or a Gmail app password) lifts both limits.
- The reset link may only send people back to addresses listed in **Authentication → URL Configuration → Redirect URLs** (set to `https://dbnotes-app.vercel.app/**` and `http://localhost:1420/**`). If you move the site, add the new address there.

### 2.5 Copy the two public values

Go to **Project Settings** → **API Keys** (older dashboards: **Project Settings → API**) and copy:

- the **Project URL**, like `https://abcdefgh.supabase.co`
- the **publishable key** (`sb_publishable_…`) **or** the legacy **anon public** key (a long `eyJ…` string)

⚠️ **Never** use the `service_role` / **secret** key (`sb_secret_…`). It bypasses all security. The app refuses to use it anyway, but keep it out of any file.

---

## 3. Add your keys

1. In the project folder, copy `.env.example` to a new file named **`.env.local`**:

   ```powershell
   Copy-Item .env.example .env.local
   ```

2. Open `.env.local` and fill in the two lines:

   ```
   VITE_SUPABASE_URL=https://abcdefgh.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_xxxxxxxx
   ```

3. Restart `npm run dev`. The app now shows a sign-in screen. Sign in with the user from step 2.4.

`.env.local` is ignored by git and is never committed. The keys are built into the app when you run `npm run build` or `npm run tauri build`, so **build again after changing them**.

### First sync check

The sync code is unit-tested against a simulated server but had never talked to your real project when this was written. After signing in:

1. Settings should show **Synced** with "Last synced: just now".
2. In Supabase → **Table Editor** → `items` you should see your items.
3. Open the app in a second browser (or on your phone), sign in, and capture something. It should appear on the first device within a second or two.

If Settings shows a red message such as `relation "public.items" does not exist`, step 2.2 wasn't run. Run `supabase/schema.sql` and press **Sync now**.

Items you created in local-only mode are uploaded to your account on the first sign-in.

### Push notifications (reminders when the app is closed)

Run once (and again after changing `supabase/functions/send-reminders`):

```
node scripts/setup-push.mjs
```

It needs `.supabase-token` (a personal access token from supabase.com → Account → Access Tokens) next to `.env.local`. It makes the push keys (kept in `.env.local`; **back up `VAPID_PRIVATE_KEY`**: with a new key every device must turn pushes on again), deploys the `send-reminders` Edge Function with its secrets, runs `schema.sql`, and schedules a job that checks for due reminders every 30 seconds. Then set **`VITE_VAPID_PUBLIC_KEY`** (printed at the end) on Vercel and deploy. Each device turns it on in **Settings → Reminders → When My Notes is closed**.

To check it: Supabase → **Integrations → Cron** shows the job runs; **Edge Functions → send-reminders → Logs** shows what was sent.

---

## 4. Put the web version online (Vercel, or cPanel)

The live version is on **Vercel**: <https://dbnotes-app.vercel.app>

### On Vercel (current)

The Vercel project is `my-notes`. Its only address is `dbnotes-app.vercel.app`. The two Supabase values from section 3 (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) are already saved in the project's **Settings → Environment Variables**. `vercel.json` handles page refresh on any path, caching and security headers (the same job `.htaccess` does on cPanel).

To publish a new version of the website from this folder:

```powershell
npm run deploy
```

It uploads this folder (`.vercelignore` leaves out secrets and build folders) and Vercel builds it, adding the desktop app's latest update from `releases/updates/` (see section 6) under `/updates/`. `npx vercel deploy --prod` does the same. Deploy from this PC (or wherever `releases/updates/` is): from a copy without it, the site has no desktop update until the next release. The first time on a new PC, run `npx vercel login` and `npx vercel link --project my-notes` first. If you change the Supabase values, change them in Vercel too and deploy again.

### Alternative: a cPanel subdomain

#### 4.1 Build

```powershell
npm run build
```

This makes a `dist` folder with everything the website needs, including a hidden **`.htaccess`** file.

#### 4.2 Create the subdomain and HTTPS

1. In cPanel, open **Domains** (or **Subdomains**) → **Create a New Domain**, for example `notes.yourdomain.com`. Note its **document root**, for example `public_html/notes`.
2. Open **SSL/TLS Status**, tick the new subdomain and click **Run AutoSSL**. Wait until it has a valid certificate.
   HTTPS is **required**: iPhone install, offline mode and secure sign-in only work over `https://`.

#### 4.3 Upload

1. On your PC, open the `dist` folder, select **everything inside it** (not the folder itself) and make a zip, for example `site.zip`. The `.htaccess` file must be included: in Explorer turn on *View → Show → Hidden items*.
2. In cPanel **File Manager**, open the subdomain's document root. Click **Settings** (top right) and tick **Show Hidden Files**.
3. Delete the old files there (if any), then **Upload** `site.zip`, right-click it → **Extract**, and delete the zip.
4. You should now see `index.html`, `sw.js`, `manifest.webmanifest`, the `assets` folder **and** `.htaccess` in that folder.

#### 4.4 What the `.htaccess` does

- **Page refresh works**: any address such as `/list/inbox` is answered with `index.html`, so refreshing or opening a link never gives a 404.
- **HTTPS**: `http://` is redirected to `https://`.
- **Updates arrive**: `index.html` and `sw.js` are never cached for long, and the hashed files in `assets/` are cached for a year.

If refresh still gives a 404, ask your host to enable **mod_rewrite**.

#### 4.5 Updating later

Build again and replace the files in the same way. Open apps show a **"A new version is ready – Reload"** message.

---

## 5. Install it on your iPhone

1. Open **Safari** and go to <https://dbnotes-app.vercel.app> (or your cPanel address).
2. Sign in once (if you set up Supabase).
3. Tap the **Share** button → **Add to Home Screen** → **Add**.
4. Open My Notes from the home screen icon. It opens full-screen, like an app, and **works offline** after the first visit.
5. For reminders when the app is closed: **Settings → Reminders → When My Notes is closed → Turn on**, and allow notifications (iOS 16.4 or later; only from the home-screen app, not a Safari tab).

Tips:
- Use the home-screen app rather than a Safari tab. iOS may clear the storage of websites you haven't opened for a while, but not of home-screen apps. With sync on, your notes are also safe in Supabase.
- On Android or desktop **Chrome/Edge**: open the site and click **Install** in the address bar (or menu → *Install My Notes*).

---

## 6. Build the Windows .exe

Everything needed is already installed on this PC (Rust 1.100, Visual Studio Build Tools with C++, WebView2 comes with Windows 11). On another PC, first install:
- **Rust**: <https://rustup.rs> (default options)
- **Visual Studio Build Tools** with "Desktop development with C++": <https://visualstudio.microsoft.com/visual-cpp-build-tools/>
- **Node.js 22+**

Then, in the project folder:

```powershell
npm install
npm run tauri build
```

The first build takes 5–15 minutes. You get:

- the installer: `src-tauri\target\release\bundle\nsis\My Notes_<version>_x64-setup.exe` (installs for your user only, no admin needed). **Use this one.**
- the plain program: `src-tauri\target\release\my-notes.exe`. A by-product of the build: it runs without installing, but don't keep it open or pinned, because the next build has to replace it.

Run the installer. Then:
- **Tray**: My Notes sits in the tray (click the `^` arrow near the clock if it's hidden). Left-click opens it; right-click shows Open / Quick capture / Quit.
- **Closing the window** hides it to the tray. Use **Quit My Notes** in the tray menu to really exit.
- **Ctrl+Shift+Space** anywhere in Windows opens the small quick-capture window. **Enter** saves and hides it, **Esc** hides it.
- **Start with Windows**: open Settings in the app and turn on *Start with Windows*. It then starts quietly in the tray.

To try the desktop app without building an installer: `npm run tauri dev`.

### Updates (automatic)

The installed app checks <https://dbnotes-app.vercel.app/updates/latest.json> 15 seconds after it starts and every 6 hours. A newer version downloads in the background, then a message offers **Restart**. Settings → Desktop → **Updates** shows the version and has **Check for updates**. Each update is signed, and the app installs only updates signed with your key.

To release a new version (builds, signs, uploads, deploys the website):

```powershell
npm run release -- 1.2.0 "What changed"
```

Then commit the version change. The version must be higher than the last one.

**The signing key** is `C:\Users\Dercio Bobo\.tauri\my-notes.key` (its public half is in `src-tauri/tauri.conf.json`). It is not in the project. **Keep a copy somewhere safe** (a password manager or a USB stick): without it, installed apps can't be updated any more; you would need a new key and a manual reinstall on every PC. Never share it or commit it.

> Windows may show "Windows protected your PC" for an unsigned app you built yourself. Click **More info → Run anyway**.

---

## 7. Back up your data

- **In the app**: Settings → **Export to JSON** saves everything (all lists and items, including the Trash) to a file such as `my-notes-backup-2026-12-19.json`. Keep it in OneDrive, Google Drive or on a USB stick. Doing this once a month is a good habit.
- **Restore**: Settings → **Import from JSON**. Importing merges: newer versions win and nothing is duplicated, so it's always safe.
- **Supabase**: your data also lives in your Supabase database. On the free plan, Supabase doesn't promise backups you can restore yourself, so keep using **Export** as your own backup. For a full database copy you can also use **Database → Backups** (paid plans) or `pg_dump` with the database password.
- **Deleted items** stay in the **Trash** for 30 days, so you can restore them before they're removed.

---

## 8. Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the web app at <http://localhost:1420> |
| `npm run build` | Type check and build the website into `dist/` |
| `npm run check` | Lint, type check, unit tests and build in one go |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright, local-only mode). Run `npx playwright install chromium` once first |
| `npm run tauri dev` | Run the desktop app in development |
| `npm run tauri build` | Build the Windows installer and .exe (unsigned: no auto-update files) |
| `npm run release -- 1.2.0 "notes"` | Release a desktop update: version, signed build, upload, deploy |
| `npm run deploy` | Deploy the website (keeps the desktop update files) |
| `npm run icons` | Re-create all icons from `scripts/make-icons.mjs` (then `npx tauri icon src-tauri/app-icon.png`) |

Project notes: [`DECISIONS.md`](DECISIONS.md) explains the choices made, and [`PROGRESS.md`](PROGRESS.md) lists what is done, known problems and next steps.
