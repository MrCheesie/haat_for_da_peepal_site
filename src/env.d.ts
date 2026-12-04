/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly NOCODB_URL?: string;
  readonly NOCODB_API_TOKEN?: string;
  readonly NOCODB_TABLE_ID?: string;
  readonly PUBLIC_CONTACT_NUMBERS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
