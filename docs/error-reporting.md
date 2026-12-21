# Error reporting

The `zero-api` and `zeroapps-api` Workers report their own failures to PostHog
error tracking as `$exception` events, with the Worker name as the event's
`distinct_id` and `service` property. Each Worker has one reporter:
`apps/zero-api/src/reporting/posthog.ts` and
`apps/zeroapps-api/src/reporting/posthog.ts`. Both build the payload with
`reporting/exception-event.ts` and send it with a plain `fetch` to PostHog's
capture API, with no SDK, to keep the bundle and per-request CPU small.

Reports land in PostHog EU, organization **Zero**, project **Zero** (id 410756):
`https://eu.posthog.com/project/410756/error_tracking`. The host and project token
are text bindings in each Worker's `cloudflare.config.ts`. A project token can only write events, so it is public
config, not a secret.

## What gets reported

Report a failure when **the user experienced it** or when **work was permanently
lost**. Everything else is a log line, not an issue.

Not reported, on purpose:

- Rejected user input, such as an invalid timezone. The system worked; the input
  did not qualify.
- A failed attempt that will be retried. Nothing is lost yet. Only the give-up
  reports.
- Durable Object resets (see below).

## Sites

The `site` property names the failure. Ids (`clerk_user_id`) ride along as
properties; no task content or request bodies are ever sent.

| Worker | `site` | Meaning |
|---|---|---|
| both | `http` | An HTTP route threw. `path` names the route. |
| `zero-api` | `transcription` | A voice note's transcription failed on every retry; its queued audio was dropped. |

## Durable Object resets are never reported

Every deploy tears down in-flight Durable Objects with `Durable Object reset
because its code was updated`. That is deploy noise, so `zero-api`'s reporter
filters it itself (`isDurableObjectReset`, `src/do/retry.ts`) rather than at any
one call site. Skipped reports log `error_report_skipped`.

## The `ENVIRONMENT` gate

`zero-api` sends nothing unless `env.ENVIRONMENT === "production"`, so local
runs, unit tests and the mobile e2e harness cannot write into the production
issue list.

- Local: the `dev` script mounts `ENVIRONMENT=development` from ZeroVault
  `zero-api/development` at `apps/zero-api/.dev.vars`, for as long as
  the dev server runs.
- Production: `ENVIRONMENT=production` lives in ZeroVault `zero-api/production`
  and reaches the Worker through `bin/sync-secrets-to-cloudflare`. It is declared
  with `bindings.secret()` in `apps/zero-api/cloudflare.config.ts`, so a deploy
  without it fails instead of silently going quiet.

## When a report does not land

In `zero-api`, a rejected capture logs `error_report_failed` with the status in
Workers Logs. A reporter never reports its own failure, since that is how a loop
starts, and its returned promise never rejects, so it cannot disturb the path it
was called from.
