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
| 7 | Search and shortcuts | ⏳ |
| 8 | Settings | ⏳ |
| 9 | Supabase and sign-in | ⏳ |
| 10 | Sync | ⏳ |
| 11 | PWA | ⏳ |
| 12 | Desktop (Tauri) | ⏳ |
| 13 | Polish | ⏳ |
| 14 | Final automated test | ⏳ |

## Log

- **Phase 1–2**: Project created with `create-vue`. The Dexie schema has `lists`, `items` and `meta`. All writes go through `src/db/repo.ts`. Capture parser, search, merge and backup are covered by 35 unit tests.
- **Phase 3–5**: Glass sidebar with smart-view cards (All / Pinned / Completed / Trash) and lists with open counts. The flat list pane has a capture bar (`#` suggestions, Enter saves and keeps focus). Items have round checkboxes with a tick animation, a collapsed Completed section, a context menu (pin, move, duplicate, delete), drag reordering (SortableJS), touch swipes (right = done, left = delete), and Undo toasts. List create, rename, colour, reorder and delete. Phone layout uses a drawer. The dev server runs on port **1420**, because 5173 was already used by another program on this PC. Checked with Playwright screenshots in light, dark and phone sizes.
  - Bug found and fixed: Enter in `Dune 3 #movies` (new list) selected the suggestion instead of saving.
- **Phase 6**: TipTap v3 editor with headings, bold, italic, bulleted, numbered and check lists, links, inline code and code blocks. The small floating glass toolbar sticks to the top of the note. Title and body auto-save 400 ms after typing and also when the editor closes, when you switch items and when the app is hidden. It opens as the third pane on a computer (≥1024 px), a right sheet on tablets, and full screen on phones. Items in the Trash open read-only with Restore and Delete forever. Changes from another device update the open note unless you are typing in it. Checked: an edit closed instantly with Esc survives a reload.
