# Changelog

User-facing changes to Zero Vault and the console, most recent first. Zero Errors was removed on 2026-12-21.

Agent (Zero assistant) changes live in `apps/agent-api/CHANGELOG.md`, which ships in-product as Zero's Changelog topic.

- 2026-12-21: `zero` 0.8.0 drops the `zero errors` commands. Update with `npm i -g @zeroapps/cli@0.8.0`, or run `pnpm dlx @zeroapps/cli@0.8.0`.

- 2026-12-21: The dashboard sidebar no longer shows a product list that only held Vault. Projects and API keys now sit in the same sidebar on every page, including API keys. The zeroapps.dev link preview and the docs no longer mention other Zero products.

- 2026-12-21: Remove ZeroErrors. The Errors pages in the dashboard, the `zero errors` commands, the `/errors/v1` API and the Errors docs are gone, and stored issues are deleted. Your API key, ZeroVault and `zero vault` work as before.

- 2026-08-15: One project directory can now use a different organization than the rest of your machine. Run `zero login --context <name>` in it, pick that organization in the browser, then `zero context use <name>`: from then on `zero` commands there reach that organization, and everywhere else keeps your usual sign-in. Both sign-ins live side by side, an exported `ZERO_API_KEY` no longer redirects a bound directory to the wrong organization (only `--api-key` still overrides it), and if the project's sign-in is revoked, commands stop and say so instead of quietly using another organization. `zero whoami` names the context that answered, `zero context list` shows what each context carries, and `zero logout` ends the sign-in the current directory uses.

- 2026-08-15: `zero vault run` starts a command with an environment's secrets and writes no file to disk, so a laptop or a CI job no longer keeps a plaintext `.env` lying around after the work is done. Run `zero vault run -p demo -e production -- node server.js`, and your command reads the secrets as ordinary environment variables. For a tool that insists on a dotenv file, such as `wrangler dev` reading `.dev.vars`, add `--mount .dev.vars`: the file it reads is a pipe that exists only while the command runs. The command exits with your command's exit code, refuses to set a variable name that could hijack the process, and a multiline secret such as a private key now survives both `--mount` and `zero vault secrets download -f env`, which used to mangle it. Downloading to a file still works and is now the fallback, not the recommendation.

- 2026-08-14: A GitHub Actions job can now read your secrets with its OIDC token, so the repository stores no `ZERO_API_KEY`. Run `zero ci trust add --repo owner/repo`, add `permissions: id-token: write` to the job, and delete the secret. The exchanged token expires after 15 minutes. A trust record can require a git ref or an environment. The `pull_request`, `pull_request_target` and `workflow_run` events are refused unless you allow each one, because they run code that nobody reviewed. See "GitHub Actions with OIDC" in the docs.

- 2026-08-14: When a `zero` command fails, you get one line saying why instead of a page of stack trace, and a rejected key or sign-in tells you how to fix it. The exit code is 75 when the API was down or unreachable and 1 when it refused you, so a script can tell "try again later" apart from "this will never work". Set `ZERO_DEBUG=1` if you want the stack trace.

- 2026-08-14: You can sign in to the command line with your browser. Run `zero login`, approve it in your Zero account, and pick the organization you want. Every `zero` command then works on that machine with no `ZERO_API_KEY`. The sign-in is yours and that machine's, so `zero logout` ends it without touching anyone else's access, and `zero whoami` says which one answered. API keys still work the same way and still win when you set one. On a machine with no browser, forward the port and run `zero login --port 8976`.

- 2026-08-14: The command line tool is now `zero` and covers both products: `zero vault ...` for secrets, `zero errors ...` for issues (report an error, list, inspect, resolve, reopen or delete an issue), and `zero keys` for the one key that works everywhere. Install it with `npx @zeroapps/cli`. This replaces `zv`, which is gone: the old command, its `ZEROVAULT_API_KEY` and `ZEROVAULT_API_URL` variables, and its saved contexts no longer work, so export `ZERO_API_KEY` (and `ZERO_API_URL` without the `/vault` suffix if you set one) and re-add any contexts with `zero context add`.

- 2026-08-14: You can now mark a ZeroErrors issue resolved, or reopen it, with your API key instead of only from the dashboard, so a script or a deploy step can close out a bug it just fixed. Resolved issues keep their history and counts, drop off the open list, and come back on their own if the same error is reported again.

- 2026-07-28: The zeroapps.dev home page is now plain black on white, the same as the dashboard: the orange is gone, there is one clear "Create an API key" button instead of two, and each product is just its name, what it does, and where to go next. It also loads a little lighter, and its text now meets contrast requirements everywhere.

- 2026-07-28: Deleting a project or an environment in ZeroVault, and revoking an API key, now ask for confirmation in the same in-app dialog the rest of the console uses instead of a plain browser popup. The dialog names what is about to be removed and spells out what is lost, tells you when it worked, and if the request fails it stays open and says why instead of failing silently.

- 2026-07-28: You can now delete an error issue in ZeroErrors, from the issues list, the issue page, or the API. Deleting removes the issue and the events shown with it, and there is no undo. If the same error is reported again it comes back as a new issue with a fresh count. Deleting the last issue in a project also clears that project from the console.

- 2026-07-28: API keys now live in their own place in the dashboard sidebar, below the product list, instead of inside ZeroVault. One key still works for both Vault and Errors, and the page now says so. Old links to /vault/keys redirect to /keys.

- 2026-07-28: `zv --version` now prints the CLI's real version instead of the stale `0.2.1` string, and running `zv` with no API key now points at docs.zeroapps.dev/account/api-keys/ instead of the ZeroVault getting-started guide. Both ship in zerovault-cli 0.2.3.

- 2026-07-28: The landing site, dashboard, and CLI now link straight to docs.zeroapps.dev — a Docs link in the landing header and footer, a "Setup guide" on each product card, a Docs link in the dashboard sidebar, contextual getting-started pointers on the empty project, key, and issue screens, and docs URLs in `zv --help` and its no-API-key error.

- 2026-07-28: The ZeroVault and ZeroErrors docs now lead with a platform-neutral path: a new "Loading secrets" guide covers pulling secrets into any process or CI job, and a new "Reporter" guide shows a framework-free error reporter for any runtime. Cloudflare Workers is now one optional platform guide rather than the only documented target.

- 2026-07-27: Dashboard pages that fail to load now show what went wrong with a Retry button instead of spinning forever, and a rare account with no active organization is prompted to create one instead of getting stuck.

- 2026-07-27: ZeroVault and ZeroErrors now ship installable agent skills for coding assistants. Add them with `npx skills add juanibiapina/zero-skills`; see docs.zeroapps.dev/skills/overview.

- 2026-07-27: Zero now has public documentation at docs.zeroapps.dev, with getting-started guides for ZeroVault (storing secrets, the zv CLI, pulling secrets into a Cloudflare Worker) and ZeroErrors (sending your first error and reporting from a Worker).

- 2026-07-27: The Zero landing page loads faster, and unknown URLs now show a proper "Page not found" page instead of the home page.

- 2026-07-26: The Zero landing site now ships a robots.txt, sitemap, and social preview cards, so search engines can crawl and index it and shared links show a rich preview.

- 2026-07-24: Zero now has a public home at zeroapps.com, with links to Vault and Errors.

- 2026-07-24: The previous Vault API address is retired. Use zerovault-cli@0.2.2 or later for the new public API.
- 2026-07-24: The previous ZeroErrors addresses are retired. Send error reports to api.zeroapps.dev/errors/v1/errors.
- 2026-07-24: Vault and Errors now share the Zero dashboard at dash.zeroapps.dev; CLI and error reporting use the new api.zeroapps.dev public API.

- 2026-07-23: ZeroVault's old address (zerovault.juanibiapina.dev) is retired; the vault now lives only at vault.apps.juanibiapina.dev. Upgrade to zerovault-cli@0.2.1 (which defaults to the new host) or set ZEROVAULT_API_URL.
- 2026-07-23: ZeroVault now reports its server errors to ZeroErrors, so vault failures show up in the Errors console.
- 2026-07-23: The ZeroVault CLI now defaults to the canonical host vault.apps.juanibiapina.dev, so you only need ZEROVAULT_API_KEY set; ZEROVAULT_API_URL is optional and only needed to target another instance.
- 2026-07-22: The console sign-in card now reads "Sign in to Zero" (was "ZeroVault"), matching the unified Zero brand.
- 2026-07-22: The old Vault and Errors addresses (vault.juanibiapina.dev, errors.juanibiapina.dev) have been retired; the products now live only at vault.apps.juanibiapina.dev and errors.apps.juanibiapina.dev.
- 2026-07-22: Vault and Errors now live at vault.apps.juanibiapina.dev and errors.apps.juanibiapina.dev, and signing in returns you to the product you came from.
- 2026-07-22: Signing in from Vault or Errors now returns you to the product you came from, instead of always landing on Vault.
- 2026-07-22: The Vault and Errors browser tabs now read "Zero Vault" and "Zero Errors", matching the unified Zero brand.
- 2026-07-22: The errors issues list now hides resolved issues by default, with a "Show resolved" toggle to reveal them.
- 2026-07-22: Resolve or reopen an error issue directly from the issues list, without opening it.
- 2026-07-21: Vault and Errors now share the Zero brand and a product switcher, and live at vault.juanibiapina.dev and errors.juanibiapina.dev.
