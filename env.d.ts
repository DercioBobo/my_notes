/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Public Supabase project URL. Leave empty for local-only mode. */
  readonly VITE_SUPABASE_URL?: string
  /** Public (anon / publishable) Supabase key. Never put the service role key here. */
  readonly VITE_SUPABASE_ANON_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** The app version from package.json (set in vite.config.ts). */
declare const __APP_VERSION__: string
