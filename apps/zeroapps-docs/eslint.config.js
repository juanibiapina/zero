import base from "@zero/eslint-config";
import astro from "eslint-plugin-astro";

export default [{ ignores: [".astro", ".cloudflare", "cloudflare.config.ts", "vite.preview.config.ts"] }, ...base, ...astro.configs.recommended];
