// Builds a PostHog `$exception` capture payload from an error's parts.
// Schema: https://posthog.com/docs/error-tracking/installation/manual

export interface ExceptionEventInput {
  token: string;
  // Names the Worker; also the event's distinct_id, since server errors have
  // no person behind them.
  service: string;
  type: string;
  message: string;
  stack?: string;
  level: string;
  properties: Record<string, unknown>;
}

interface Frame {
  platform: "custom";
  lang: "javascript";
  function: string;
  filename?: string;
  lineno?: number;
  colno?: number;
  in_app: boolean;
}

// V8 frame lines look like `    at fn (file:12:3)` or `    at file:12:3`.
const FRAME = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/;

export function parseStack(stack: string | undefined): Frame[] {
  if (!stack) return [];
  const frames: Frame[] = [];
  for (const line of stack.split("\n")) {
    const match = FRAME.exec(line);
    if (!match) continue;
    const [, fn, filename, lineno, colno] = match;
    frames.push({
      platform: "custom",
      lang: "javascript",
      function: fn ?? "<anonymous>",
      filename,
      lineno: Number(lineno),
      colno: Number(colno),
      in_app: !filename.includes("node_modules"),
    });
  }
  // PostHog expects the outermost call first and the throwing frame last.
  return frames.reverse();
}

export function exceptionEvent(input: ExceptionEventInput) {
  const frames = parseStack(input.stack);
  return {
    token: input.token,
    event: "$exception",
    properties: {
      ...input.properties,
      distinct_id: input.service,
      $process_person_profile: false,
      service: input.service,
      $exception_level: input.level,
      $exception_list: [
        {
          type: input.type,
          value: input.message,
          mechanism: { handled: true, synthetic: false },
          ...(frames.length > 0 ? { stacktrace: { type: "raw", frames } } : {}),
        },
      ],
    },
  };
}
