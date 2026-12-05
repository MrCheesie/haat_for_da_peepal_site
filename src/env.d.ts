/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly NOCODB_URL?: string;
  readonly NOCODB_API_TOKEN?: string;
  readonly NOCODB_TABLE_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
