// Error reporting to PostHog error tracking.
//
// Sends one `$exception` event per report through PostHog's capture API, with
// no SDK: a plain fetch keeps the bundle and the per-request CPU small. The
// returned promise never rejects, so it can be awaited in a Durable Object or
// handed to `executionCtx.waitUntil` from an HTTP handler without disturbing
// the caller's error path.

import { fmtErr, logError } from "../log";
import { isDurableObjectReset } from "../do/retry";
import { exceptionEvent } from "./exception-event";

export type ReportLevel = "error" | "warning" | "info";

export interface ReportOptions {
  level?: ReportLevel;
}

export interface ReportEnv {
  POSTHOG_HOST: string;
  POSTHOG_PROJECT_TOKEN: string;
  // Only "production" reports, so local dev and tests never write into the
  // production issue list. `.dev.vars` sets "development"; the deployed Worker
  // gets "production" from its secret.
  ENVIRONMENT?: string;
}

export async function reportError(
  env: ReportEnv,
  err: unknown,
  context: Record<string, unknown> = {},
  options: ReportOptions = {},
): Promise<void> {
  // A Durable Object isolate reset is deploy noise, not a defect: every deploy
  // tears down in-flight DOs. Filtered here rather than at each call site.
  if (isDurableObjectReset(err)) {
    logError("error_report_skipped", { reason: "durable_object_reset" });
    return;
  }
  if (env.ENVIRONMENT !== "production") {
    logError("error_report_skipped", { reason: "not_production" });
    return;
  }

  // fmtErr pulls out message/stack plus any API detail (status code,
  // rate-limit headers, response body); the detail becomes event properties.
  const { message, stack, ...detail } = fmtErr(err);
  const type = err instanceof Error ? err.name : "Error";

  try {
    const res = await fetch(`${env.POSTHOG_HOST}/i/v0/e/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        exceptionEvent({
          token: env.POSTHOG_PROJECT_TOKEN,
          service: "zero-api",
          type,
          message: message || "Unknown error",
          stack,
          level: options.level ?? "error",
          properties: { ...context, ...detail },
        }),
      ),
    });
    if (!res.ok) {
      // Never report the reporter's own failure: that is how a loop starts.
      logError("error_report_failed", { status: res.status });
    }
  } catch {
    // Reporting must never disturb the caller. Swallow transport failures.
  }
}
