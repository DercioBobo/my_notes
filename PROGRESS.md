# Progress

Each phase ends with: lint, type check, unit tests, build, and a git commit.

| # | Phase | Status |
|---|-------|--------|
| 1 | Setup (Vue, Vite, TS, Pinia, Router, Tailwind, Vitest, Playwright) | ✅ Done |
| 2 | Local database (Dexie, repository, merge, backup, tests) | ✅ Done |
| 3 | Layout and design | ⏳ |
| 4 | Quick capture | ⏳ |
| 5 | Lists and items | ⏳ |
| 6 | Editor | ⏳ |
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
