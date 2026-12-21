// Error reporting to PostHog error tracking.
//
// Sends one `$exception` event per report through PostHog's capture API, with
// no SDK. The returned promise never rejects, so it can be handed to
// `executionCtx.waitUntil` without disturbing the caller's error path.

import { exceptionEvent } from "./exception-event";

export interface ReportEnv {
  POSTHOG_HOST: string;
  POSTHOG_PROJECT_TOKEN: string;
}

export async function reportError(
  env: ReportEnv,
  err: unknown,
  context: Record<string, unknown> = {},
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const error = err instanceof Error ? err : undefined;
  try {
    await fetchImpl(`${env.POSTHOG_HOST}/i/v0/e/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        exceptionEvent({
          token: env.POSTHOG_PROJECT_TOKEN,
          service: "zeroapps-api",
          type: error?.name ?? "Error",
          message: (error ? error.message : String(err)) || "Unknown error",
          stack: error?.stack,
          level: "error",
          properties: context,
        }),
      ),
    });
  } catch {
    // Reporting must never disturb the caller. Swallow transport failures.
  }
}
