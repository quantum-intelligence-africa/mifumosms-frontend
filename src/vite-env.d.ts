/// <reference types="vite/client" />

interface ImportMetaEnv {
	readonly VITE_CORE_API_URL?: string;
	readonly VITE_API_BASE_URL_OVERRIDE?: string;
	readonly VITE_VOICE_API_URL?: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}

/** Hashes of every text written in the interface, made by uiTexts() in vite.config.ts. */
declare module "virtual:ui-texts" {
  const hashes: string;
  export default hashes;
}
