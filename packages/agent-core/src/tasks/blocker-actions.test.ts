import { afterEach, describe, expect, it } from "vitest";

import { createInMemoryTaskdoReplica } from "../taskdo/in-memory";
import type { Task } from "../taskdo/types";
import { defaultToastController } from "../toast/controller";
import { resolveWithUndo, waitForWithUndo } from "./blocker-actions";
import { homeTasks } from "./home";
import { releaseFlashStart } from "./release-flash";

const TODAY = "2026-12-21";
const task = (id: string, text: string, blockers: Task["blockers"] = []): Task => ({
  id, text, showUpDate: null, recurrence: null, recurrenceDate: null, createdAt: "2026-01-01T00:00:00.000Z",
  completedAt: null, parent: null, recordingId: null, sortKey: null, blockers,
});
const onHome = (replica: ReturnType<typeof createInMemoryTaskdoReplica>) =>
  homeTasks(replica.snapshot(), TODAY).map((t) => t.id);
const errors: string[] = [];

afterEach(() => {
  defaultToastController.dismiss();
  errors.length = 0;
});

describe("blocker feedback", () => {
  it("resolves a condition, says where the Tasks went, and Undo blocks them again", async () => {
    const replica = createInMemoryTaskdoReplica({
      conditions: [{ id: "w", text: "Court sends the papers", resolvedAt: null, createdAt: "2026-01-01T00:00:00.000Z" }],
      tasks: [task("t", "Post the certificate", [{ kind: "waiting", conditionId: "w" }])],
    });
    await resolveWithUndo({ replica, today: TODAY, onError: (m) => errors.push(m), conditionId: "w" });

    expect(onHome(replica)).toEqual(["t"]);
    expect(releaseFlashStart("t")).not.toBeNull();
    const [shown] = defaultToastController.getSnapshot();
    expect(shown).toMatchObject({
      message: "Resolved: Court sends the papers",
      description: "“Post the certificate” is now on Home",
    });
    shown.action?.onPress();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onHome(replica)).toEqual([]);
    expect(errors).toEqual([]);
    await replica.close();
  });

  it("makes Tasks wait for a new condition and counts them, and Undo removes it", async () => {
    const replica = createInMemoryTaskdoReplica({ tasks: [task("a", "A"), task("b", "B")] });
    await waitForWithUndo({ replica, onError: (m) => errors.push(m), target: { text: "Courier delivers" }, taskIds: ["a", "b"] });

    expect(onHome(replica)).toEqual([]);
    const [shown] = defaultToastController.getSnapshot();
    expect(shown).toMatchObject({ message: "Waiting: Courier delivers", description: "2 tasks off Home until it resolves" });
    shown.action?.onPress();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onHome(replica)).toEqual(["a", "b"]);
    expect(replica.snapshot().conditions).toEqual([]);
    await replica.close();
  });
});
