import base from "@zero/eslint-config";

export default [
  {
    ignores: [".wrangler/**", ".cloudflare/**", "cloudflare.config.ts"],
  },
  ...base,
];
