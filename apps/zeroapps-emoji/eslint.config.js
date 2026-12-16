import base from "@zero/eslint-config";

export default [
  {
    ignores: [".wrangler/**", ".cloudflare/**", "dist/**", "cloudflare.config.ts"],
  },
  ...base,
];
