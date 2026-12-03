/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base absolue de l'API quand le dashboard est hébergé loin d'elle (ex. Vercel). Vide = même origine. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
