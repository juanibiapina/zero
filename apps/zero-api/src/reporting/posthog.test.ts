import { afterEach, describe, expect, it, vi } from "vitest";
import { reportError } from "./posthog";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const PROD = {
  POSTHOG_HOST: "https://eu.i.posthog.com",
  POSTHOG_PROJECT_TOKEN: "phc_test",
  ENVIRONMENT: "production",
};

const mockFetch = (status = 200) => {
  const fn = vi.fn(
    async (_url: string, _init?: RequestInit) => new Response(null, { status }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
};

interface Captured {
  token: string;
  event: string;
  properties: Record<string, unknown> & {
    distinct_id: string;
    $exception_level: string;
    $exception_list: {
      type: string;
      value: string;
      stacktrace?: { type: string; frames: { function: string; lineno: number }[] };
    }[];
  };
}

const bodyOf = (init?: RequestInit) => JSON.parse(init?.body as string) as Captured;

describe("reportError", () => {
  it("captures an $exception event in the PostHog project", async () => {
    const fetchFn = mockFetch();

    await reportError(PROD, new TypeError("boom"), { site: "transcription" });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe("https://eu.i.posthog.com/i/v0/e/");
    expect(init?.method).toBe("POST");

    const body = bodyOf(init);
    expect(body.token).toBe("phc_test");
    expect(body.event).toBe("$exception");
    expect(body.properties.distinct_id).toBe("zero-api");
    expect(body.properties.site).toBe("transcription");
    expect(body.properties.$exception_level).toBe("error");
    const [exception] = body.properties.$exception_list;
    expect(exception.type).toBe("TypeError");
    expect(exception.value).toBe("boom");
    expect(exception.stacktrace?.frames.length).toBeGreaterThan(0);
  });

  it("puts the throwing frame last", async () => {
    const fetchFn = mockFetch();
    const err = new Error("boom");
    err.stack = "Error: boom\n    at inner (app.js:10:5)\n    at outer (app.js:20:3)";

    await reportError(PROD, err);

    const frames = bodyOf(fetchFn.mock.calls[0][1]).properties.$exception_list[0].stacktrace?.frames;
    expect(frames?.map((f) => [f.function, f.lineno])).toEqual([
      ["outer", 20],
      ["inner", 10],
    ]);
  });

  it("folds API-error detail (status, headers) into the event properties", async () => {
    const fetchFn = mockFetch();
    const apiErr = Object.assign(new Error("rate limited"), {
      status: 429,
      headers: new Headers({ "retry-after": "30", "cf-ray": "abc" }),
    });

    await reportError(PROD, apiErr);

    const props = bodyOf(fetchFn.mock.calls[0][1]).properties as {
      statusCode?: number;
      rateLimitHeaders?: Record<string, string>;
    };
    expect(props.statusCode).toBe(429);
    expect(props.rateLimitHeaders?.["retry-after"]).toBe("30");
  });

  it("sends the requested level", async () => {
    const fetchFn = mockFetch();

    await reportError(PROD, new Error("throttled"), {}, { level: "warning" });

    expect(bodyOf(fetchFn.mock.calls[0][1]).properties.$exception_level).toBe("warning");
  });

  it("names an error that has no message", async () => {
    const fetchFn = mockFetch();

    await reportError(PROD, new Error(""));

    expect(bodyOf(fetchFn.mock.calls[0][1]).properties.$exception_list[0].value).toBe("Unknown error");
  });

  it.each([undefined, "development", "test"])(
    "sends nothing when ENVIRONMENT is %s",
    async (environment) => {
      const fetchFn = mockFetch();
      const { ENVIRONMENT: _, ...rest } = PROD;

      await reportError(
        { ...rest, ...(environment ? { ENVIRONMENT: environment } : {}) },
        new Error("boom"),
      );

      expect(fetchFn).not.toHaveBeenCalled();
    },
  );

  it("sends nothing for a Durable Object reset, which every deploy causes", async () => {
    const fetchFn = mockFetch();

    await reportError(
      PROD,
      new Error("Durable Object reset because its code was updated"),
    );

    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("logs when PostHog rejects the report", async () => {
    const fetchFn = mockFetch(400);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await reportError(PROD, new Error("boom"));

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const logged = errSpy.mock.calls.map((c) => JSON.stringify(c[0])).join("\n");
    expect(logged).toContain("error_report_failed");
    expect(logged).toContain("400");
  });

  it("never rejects when the transport fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );

    await expect(reportError(PROD, new Error("boom"))).resolves.toBeUndefined();
  });
});
