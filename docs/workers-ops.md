# Workers deploy ops

Deploy-time Cloudflare Workers operational facts for this repo: behaviors
that are easy to get wrong.

## Workers build with Vite, cf deploys

Each Worker's only config is its `cloudflare.config.ts`, which imports
`cf/config`. The `cf` CLI deploys every Worker, uploads branch versions,
generates types and syncs secrets. Wrangler is not installed in the repo.

The code Workers (`zero-api`, `zeroapps-api`, `zeroapps-emoji`) build with Vite
and the Cloudflare Vite plugin 2.x, which reads `cloudflare.config.ts` and has no
config-path option. `vite build` cleans and rewrites the Build Output at
`.cloudflare/output/v1/`: a `config.json` plus
`workers/default/{bundle,worker.config.json}` (and `assets` for emoji), with
source maps. `cf deploy --prebuilt` and `cf workers versions create --prebuilt`
ship that output.

- **Missing Build Output fails loudly.** `cf deploy --prebuilt` with no
  `.cloudflare/output` exits with an error. Turbo lists `.cloudflare/output/**`
  as a build output next to `dist/**`, so a cache hit restores it.
- **Types are generated, not committed.** `cf workers types` (the `cf-typegen`
  script) writes `.cloudflare/types/index.d.ts`, which `tsconfig.json` includes.
  Turbo's `lint` and `typecheck` depend on the `cf-typegen` task. The
  generated Durable Object bindings carry no class, so each Worker's
  `src/types.ts` types them with `DurableObjectNamespace<Class>`. The config
  imports the entrypoint `with { type: "cf-worker" }` so the generated types know
  the main module.
- **`.dev.vars` is a pipe, so Vite must not watch it.** The plugin restarts the
  dev server when `.dev.vars` changes, and every read of the `zero vault run`
  pipe changes it, which loops forever. `server.watch.ignored` lists
  `**/.dev.vars`. The plugin never copies `.dev.vars` into the build output.
- **`.sql` imports ship as text modules.** The plugin handles them itself.
  `zero-api`'s `vitest.config.ts` inlines them with its own `text-imports`
  plugin, and `src/text-modules.d.ts` types them.
- **Dynamic imports become separate modules.** Vite splits them into chunks under
  `bundle/assets/`, and `cf` uploads each as an ES module with its source map.
- **`dev` runs `vite dev`.** Port and inspector port live in `vite.config.ts`
  (`server.port`, `cloudflare({ inspectorPort })`). `zero-api` persists local
  state under `ZERO_WORKER_PERSIST_DIR` when it is set; the mobile e2e harness
  runs `vite dev` with it and `ENVIRONMENT=test`.
- **`zeroapps-api` tests use `cloudflare.test.config.ts`.** It mirrors the deploy
  config with fake keys as text bindings, so test values stay out of the deploy
  config.

The assets-only Workers (`zero-web`, `zeroapps-dashboard-web`,
`zeroapps-landing`, `zeroapps-docs`) keep their own builds (Vite SPA or Astro)
and deploy with `cf deploy dist`, which turns `dist` into assets-only Build
Output from `cloudflare.config.ts`. `dist` cannot be combined with
`--prebuilt`. A missing `dist` fails with "Static assets directory not found".

## Force a deploy to fail on a missing secret (`bindings.secret()`)

Declare the secret in `worker.env` of the Worker's `cloudflare.config.ts` as
`NAME: bindings.secret()`. `cf` turns it into a required secret, and the deploy
is rejected if that secret is unset. Without this entry a missing secret ships
and the Worker degrades silently with `env.X` undefined. In local dev, a declared
secret that no `.dev.vars` or environment provides only warns.

**Trap:** `cf deploy --dry-run` does not list secrets. It is enforced at real
deploy. Trust the runtime deploy, not the dry run.

Live examples in this repo:

- `apps/zeroapps-api/cloudflare.config.ts` declares `CLERK_PUBLISHABLE_KEY`,
  `CLERK_SECRET_KEY`, `ENVIRONMENT`, `MASTER_KEY` and `ZERO_API_KEY`, among
  others.
- `apps/zero-api/cloudflare.config.ts` declares `ENVIRONMENT` and
  `ZERO_API_KEY`, among others.

## Removing a custom domain tears down the domain + DNS on deploy

Removing a hostname from `worker.domains` and deploying auto-deletes that
Worker custom domain and its auto-created proxied DNS record. The host goes
NXDOMAIN; other hosts attached to the same worker are unaffected. No manual
Cloudflare delete is needed.

Evidence (Wrangler era; `cf` deploys through the same
`@cloudflare/deploy-helpers`): the `retire-zerovault-domain` task removed
`zerovault.juanibiapina.dev` and deployed (version `05a896d0`, 2026-07-23,
commit `34716c4`). The old host went NXDOMAIN, `vault.apps.juanibiapina.dev`
stayed healthy, and no manual delete was issued.

The config edit is still the source of truth: it stops a future Workers Build
deploy from re-provisioning the domain.

This corrects the earlier "additive / manual delete" claim in
`https://github.com/juanibiapina/zero/blob/574911e0df656ba5923198819c9ec5d061f623c6/docs/plans/drop-old-console-hosts.md`.

The teardown only applies to a domain the Worker still owns. To move a custom
domain to another Worker, reassign it first with
`PUT /accounts/{account_id}/workers/domains` and
`"override_existing_origin": true`; the switch drops no requests. After that, a
deploy of the old Worker without the entry leaves the domain on the new Worker.

## A route beats a custom domain on the same hostname

A zone route (`triggers.fetch({ pattern: "host/path*", zone })`) takes precedence over
a custom domain on the same hostname, and the most specific route wins. That is
how one hostname is split between Workers by path: the custom domain catches
every path, and routes claim the paths that belong to another Worker. A route
pattern matches the whole URL, query string included, so end it with `*`.

## Rename a Worker in place, never through `worker.name` alone

Changing `worker.name` in `cloudflare.config.ts` and deploying creates a second Worker; the
old one keeps its Durable Object data, secrets, custom domains and build
connector. Rename the Worker first with
`PATCH /accounts/{account_id}/workers/workers/{worker_id}` and `{"name": "<new>"}`,
then land the `worker.name` change before anything else deploys. The Worker keeps its
id, Durable Object namespaces and data, secrets, custom domains, routes and
build connector. Durable Object namespace names keep the old prefix (for
example `zerovault-api_OrgDO` under `zeroapps-api`); only the label is stale.

Evidence for this section and the previous two: scratch Workers on 2026-10-05,
deleted afterwards.

## Durable Object classes are declared in `exports`, and only `cf deploy` changes them

`worker.exports` in `cloudflare.config.ts` lists every live Durable Object
class with `exports.durableObject({ storage: "sqlite" })`. On deploy the server
reconciles that map with the Worker's namespaces; no migration tags are sent.
The deploy log prints a "Durable Object exports reconciliation" block listing
what was created, deleted or renamed, and a rejected reconciliation fails the
deploy.

- **Add a class** with a new `exports` entry. **Delete a class** with
  `state: "deleted"`; that deletes its data. A class whose namespace exists but
  has no entry is an error, not a deletion.
- **Change the class set with `cf deploy`, not a version upload.** Cloudflare
  requires a deploy for a version that creates, deletes, renames or transfers a
  class. A branch whose `exports` change the class
  set may get a red **Workers Builds** check on its PR from the preview trigger's
  `cf workers versions create`; the same commit deploys on `main`, where the
  default-branch trigger runs `cf deploy`. Do not "fix" it by switching the
  preview trigger to `deploy`: that is exactly the mistake that would land a
  branch on production (see AGENTS.md). Confirm from the build log that the
  class change is the only failure, and merge.
- **There is no way back to `migrations`.** Once a Worker has been deployed with
  `exports`, later deploys cannot return to the legacy `migrations` array, and
  a rollback cannot cross a class lifecycle change. Roll forward only.

Wrangler era, for reference: `wrangler versions upload` refused any version with
a new `migrations[]` tag (`[code: 10211]`, observed 2026-07-30 on PR #40).
