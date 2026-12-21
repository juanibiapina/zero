import { describe, expect, it, vi } from "vitest";
import { reportError } from "./posthog";

const ENV = { POSTHOG_HOST: "https://eu.i.posthog.com", POSTHOG_PROJECT_TOKEN: "phc_test" };

const okFetch = () =>
  vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));

interface Captured {
  token: string;
  event: string;
  properties: Record<string, unknown> & {
    distinct_id: string;
    $exception_list: { type: string; value: string }[];
  };
}

const bodyOf = (fetchFn: ReturnType<typeof okFetch>) =>
  JSON.parse(fetchFn.mock.calls[0][1]?.body as string) as Captured;

describe("reportError", () => {
  it("captures an $exception event in the PostHog project", async () => {
    const fetchFn = okFetch();

    await reportError(ENV, new Error("boom"), { site: "http", path: "/vault/v1/projects" }, fetchFn);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][0]).toBe("https://eu.i.posthog.com/i/v0/e/");
    const body = bodyOf(fetchFn);
    expect(body.token).toBe("phc_test");
    expect(body.event).toBe("$exception");
    expect(body.properties.distinct_id).toBe("zeroapps-api");
    expect(body.properties.path).toBe("/vault/v1/projects");
    expect(body.properties.$exception_list[0]).toMatchObject({ type: "Error", value: "boom" });
  });

  it("uses String(err) for non-Error values", async () => {
    const fetchFn = okFetch();

    await reportError(ENV, "plain failure", {}, fetchFn);

    expect(bodyOf(fetchFn).properties.$exception_list[0].value).toBe("plain failure");
  });

  it("never rejects when the transport throws", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new Error("network down");
    });

    await expect(reportError(ENV, new Error("boom"), {}, fetchFn)).resolves.toBeUndefined();
  });
});
