import { projectParent } from "@zero/agent-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter as RouterMemoryRouter, Route, Routes, useLocation } from "react-router";
import {
  type Project,
  type Task,
  type TaskdoReplica,
  type WaitingCondition,
  defaultToastController,
} from "@zero/agent-core";

import { HomePage } from "./HomePage";
import { ProjectDetailPage } from "./ProjectDetailPage";
import { TodoDataContextProvider, type TodoData } from "@/lib/todo-data";
import { createInMemoryTodoData } from "@/testing/in-memory-todo-data";

// Give the real page a fresh in-memory replica through its public data owner.
const h = {
  replica: null as TaskdoReplica | null,
};

function MemoryRouter(props: ComponentProps<typeof RouterMemoryRouter>) {
  const value: TodoData = {
    replica: h.replica,
    ready: true,
    connected: true,
    sync: { phase: "synced", lastSyncedAt: null },
    durable: true,
    error: null,
    durabilityError: null,
    recoveries: [],
  };
  return <TodoDataContextProvider value={value}><RouterMemoryRouter {...props} /></TodoDataContextProvider>;
}

// A loose task with no show-up date (always shown up on Home).
const taskRow = (id: string, text: string, over: Partial<Task> = {}): Task => ({
  id,
  text,
  showUpDate: over.showUpDate === undefined ? null : over.showUpDate,
  recurrence: over.recurrence ?? null,
  recurrenceDate: over.recurrenceDate ?? null,
  createdAt: over.createdAt ?? `2023-01-0${id}T00:00:00.000Z`,
  completedAt: over.completedAt ?? null,
  parent: over.parent ?? null,
  recordingId: over.recordingId ?? null,
  sortKey: over.sortKey ?? null,
});

// Records reschedule calls so tests can assert the scheduler wiring.
const rescheduled: { id: string; showUpDate: string | null }[] = [];

// Records move-to-project calls so tests can assert the project-picker wiring.
const moved: { id: string; projectId: string | null }[] = [];

const projectRow = (id: string, over: Partial<Project> = {}): Project => ({
  id,
  title: over.title ?? id,
  icon: over.icon ?? "📁",
  description: over.description ?? null,
  state: over.state ?? "in-play",
  createdAt: over.createdAt ?? "2023-01-01T00:00:00.000Z",
});

function setApi(
  tasks: Task[] = [],
  projects: Project[] = [],
  waits: WaitingCondition[] = [],
) {
  rescheduled.length = 0;
  moved.length = 0;
  const { data } = createInMemoryTodoData({ tasks, projects, waits });
  const replica = data.replica!;
  h.replica = replica;
  const reschedule = replica.tasks.reschedule;
  replica.tasks.reschedule = (id, showUpDate) => {
    rescheduled.push({ id, showUpDate });
    return reschedule(id, showUpDate);
  };
  const moveToProject = replica.tasks.moveToProject;
  replica.tasks.moveToProject = (id, projectId) => {
    moved.push({ id, projectId });
    return moveToProject(id, projectId);
  };
}

describe("HomePage", () => {
  afterEach(() => {
    h.replica = null;
    defaultToastController.dismiss();
  });

  it("titles the screen Home", async () => {
    setApi();
    render(<HomePage />, { wrapper: MemoryRouter });
    expect(
      await screen.findByRole("heading", { name: "Home", level: 1 }),
    ).toBeInTheDocument();
  });

  it("shows only All done when Home has no tasks, whatever Projects exist", async () => {
    setApi([], [projectRow("p", { title: "First project" })]);
    render(<HomePage />, { wrapper: MemoryRouter });
    expect(await screen.findByRole("heading", { name: "All done" })).toBeInTheDocument();
    expect(screen.queryByText("First project")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps the add flow when Home has no tasks", async () => {
    setApi();
    render(<HomePage />, { wrapper: MemoryRouter });
    expect(await screen.findByRole("heading", { name: "All done" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Project" })).toBeInTheDocument();
  });

  it("renders a loose task and no CTA", async () => {
    setApi([taskRow("1", "buy milk")], [projectRow("p")]);
    render(<HomePage />, { wrapper: MemoryRouter });

    expect(
      await screen.findByRole("button", { name: 'Edit "buy milk"' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Plan your day" })).toBeNull();
  });

  it("badges a project task with its project icon", async () => {
    setApi(
      [
        taskRow("1", "mail the letter", {
          parent: projectParent("p"),
          showUpDate: "2023-01-01",
        }),
      ],
      [projectRow("p", { icon: "🎓" })],
    );
    render(<HomePage />, { wrapper: MemoryRouter });

    await screen.findByRole("button", { name: 'Complete "mail the letter"' });
    expect(screen.getByText("🎓")).toBeInTheDocument();
  });

  it("shows arrived Project Tasks despite an unresolved After relationship", async () => {
    setApi(
      [
        taskRow("1", "pack boxes", {
          parent: projectParent("p"),
          showUpDate: "2023-01-01",
        }),
      ],
      [projectRow("p", { title: "Move house" })],
      [
        {
          id: "dependency",
          projectId: "p",
          kind: "project-status",
          text: null,
          refId: "missing-prerequisite",
          targetStatus: "done",
          resolvedAt: null,
          createdAt: "2023-01-01T00:00:00.000Z",
        },
      ],
    );
    render(<HomePage />, { wrapper: MemoryRouter });

    expect(await screen.findByText("pack boxes")).toBeInTheDocument();
    expect(screen.queryByText("Nothing needs attention right now")).toBeNull();
  });

  it("adds a loose task from the default Task quick-add", async () => {
    setApi();
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.change(
      await screen.findByRole("textbox", { name: "Add a task" }),
      { target: { value: "call the dentist" } },
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: 'Edit "call the dentist"' }),
      ).toBeInTheDocument(),
    );
  });

  it("creates a recurring task from natural-language quick add", async () => {
    setApi();
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.change(
      await screen.findByRole("textbox", { name: "Add a task" }),
      { target: { value: "stand up every day" } },
    );
    expect(screen.getByTestId("schedule-highlight")).toHaveTextContent(
      "every day",
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: 'Edit "stand up", Every day' }),
      ).toBeInTheDocument(),
    );
  });

  it("highlights only a one-time date and leaves time words in the draft", async () => {
    setApi();
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.change(
      await screen.findByRole("textbox", { name: "Add a task" }),
      { target: { value: "Call Ana tomorrow at 3pm" } },
    );

    expect(screen.getByTestId("schedule-highlight")).toHaveTextContent(
      "tomorrow",
    );
    expect(screen.getByTestId("schedule-highlight-mirror")).toHaveTextContent(
      "Call Ana tomorrow at 3pm",
    );
  });

  it("falls back to the previous date when the active highlight is dismissed", async () => {
    setApi();
    render(<HomePage />, { wrapper: MemoryRouter });

    const input = await screen.findByRole<HTMLInputElement>("textbox", {
      name: "Add a task",
    });
    fireEvent.change(input, { target: { value: "Work today tomorrow" } });
    expect(screen.getByTestId("schedule-highlight")).toHaveTextContent(
      "tomorrow",
    );

    input.setSelectionRange(14, 14);
    fireEvent.pointerUp(input);
    expect(screen.getByTestId("schedule-highlight")).toHaveTextContent("today");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: 'Edit "Work tomorrow"' }),
      ).toBeInTheDocument(),
    );
  });

  it("files a dateless task to an Active project from the composer onto Home, with no toast", async () => {
    setApi([], [projectRow("p", { title: "Diploma", icon: "🎓" })]);
    render(<HomePage />, { wrapper: MemoryRouter });

    // Pick the project in the quick-add composer's project chip.
    fireEvent.click(await screen.findByRole("button", { name: "Add to a project" }));
    fireEvent.click(await screen.findByRole("button", { name: "Diploma" }));

    fireEvent.change(screen.getByRole("textbox", { name: "Add a task" }), {
      target: { value: "write thesis" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });

    expect(
      await screen.findByRole("button", { name: 'Edit "write thesis"' }),
    ).toBeInTheDocument();
    expect(defaultToastController.getSnapshot()).toHaveLength(0);
  });

  it("files a dateless task to a Waiting project off Home, with a toast", async () => {
    setApi([], [projectRow("p", { title: "Diploma", icon: "🎓" })], [{
      id: "w", projectId: "p", kind: "free-text", text: "Grades", refId: null,
      targetStatus: null, createdAt: "2026-01-01T00:00:00.000Z", resolvedAt: null,
    }]);
    render(<HomePage />, { wrapper: MemoryRouter });
    fireEvent.click(await screen.findByRole("button", { name: "Add to a project" }));
    fireEvent.click(await screen.findByRole("button", { name: "Diploma" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Add a task" }), {
      target: { value: "write thesis" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    await waitFor(() => expect(defaultToastController.getSnapshot()[0]?.message).toBe("Filed to project"));
    expect(screen.queryByRole("button", { name: 'Edit "write thesis"' })).toBeNull();
  });

  it("searches both Task-assignment Project menus", async () => {
    setApi([taskRow('1', 'Loose task')], [
      ...Array.from({ length: 6 }, (_, i) => projectRow(`b${i}`, { title: `Backlog ${i}`, state: 'backlog' })),
    ]);
    render(<HomePage />, { wrapper: MemoryRouter });
    fireEvent.click(await screen.findByRole('button', { name: 'Add to a project' }));
    expect(screen.getByRole('button', { name: 'Backlog, 6' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.change(screen.getByRole('textbox', { name: 'Filter projects' }),
      { target: { value: 'backlog 5' } });
    expect(screen.getByRole('button', { name: 'Backlog 5' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add to a project' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit "Loose task"' }));
    fireEvent.click(screen.getByRole('button', { name: 'Project' }));
    expect(screen.getByRole('textbox', { name: 'Filter projects' })).toHaveValue('');
    fireEvent.change(screen.getByRole('textbox', { name: 'Filter projects' }),
      { target: { value: 'backlog 5' } });
    expect(screen.getByRole('button', { name: 'Backlog 5' })).toBeInTheDocument();
  });

  it("groups both Project selectors by status", async () => {
    setApi([taskRow('1', 'Loose task')], [
      projectRow('p', { title: 'Future project' }),
      projectRow('b', { title: 'Someday project', state: 'backlog' }),
    ]);
    render(<HomePage />, { wrapper: MemoryRouter });
    fireEvent.click(await screen.findByRole('button', { name: 'Add to a project' }));
    expect(screen.getByRole('button', { name: 'Active, 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Backlog, 1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add to a project' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit "Loose task"' }));
    fireEvent.click(screen.getByRole('button', { name: 'Project' }));
    expect(screen.getByRole('button', { name: 'Active, 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Future project' })).toBeInTheDocument();
  });

  it("adds a shopping item from Home, keeps it off Home, and toasts a link to the list", async () => {
    setApi();
    function Probe() {
      return <output aria-label="Current path">{useLocation().pathname}</output>;
    }
    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomePage />
        <Probe />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("radio", { name: "Shopping" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Add to shopping list" }), { target: { value: "Milk tomorrow" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });

    await waitFor(() => expect(defaultToastController.getSnapshot()).toHaveLength(1));
    const [t] = defaultToastController.getSnapshot();
    expect(t.message).toBe("Added to shopping list");
    expect(t.description).toBe("Milk tomorrow");
    expect(h.replica!.snapshot().shopping.map((item) => item.text)).toEqual(["Milk tomorrow"]);
    expect(h.replica!.snapshot().tasks).toEqual([]);
    expect(screen.queryByRole("button", { name: 'Edit "Milk tomorrow"' })).toBeNull();

    await act(async () => {
      t.action?.onPress();
    });
    await waitFor(() => expect(screen.getByRole("status", { name: "Current path" })).toHaveTextContent("/shopping"));
  });

  it("creates a project from the Project mode, stays on Home, and toasts a link to it", async () => {
    setApi();
    function Probe() {
      return <output aria-label="Current path">{useLocation().pathname}</output>;
    }
    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomePage />
        <Probe />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("radio", { name: "Project" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: "Name an outcome" }),
      { target: { value: "ship the app" } },
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });

    await waitFor(() =>
      expect(defaultToastController.getSnapshot()).toHaveLength(1),
    );
    expect(screen.getByRole("status", { name: "Current path" })).toHaveTextContent("/");
    const [t] = defaultToastController.getSnapshot();
    expect(t.message).toBe("Project created");
    expect(t.description).toBe("ship the app");
    expect(t.action?.label).toBe("View");

    await act(async () => {
      t.action?.onPress();
    });
    await waitFor(() => expect(screen.getByRole("status", { name: "Current path" }))
      .toHaveTextContent(/^\/projects\/.+/));
  });

  it("completes a task, leaves it at once, and offers Undo that reopens it", async () => {
    setApi([taskRow("1", "mail the letter")]);
    render(<HomePage />, { wrapper: MemoryRouter });

    const complete = await screen.findByRole("button", {
      name: 'Complete "mail the letter"',
    });
    await act(async () => {
      fireEvent.click(complete);
    });

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: 'Complete "mail the letter"' }),
      ).toBeNull(),
    );

    const snap = defaultToastController.getSnapshot();
    expect(snap).toHaveLength(1);
    expect(snap[0].message).toBe("Completed");
    expect(snap[0].action?.label).toBe("Undo");
    await act(async () => {
      snap[0].action?.onPress();
    });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: 'Complete "mail the letter"' }),
      ).toBeInTheDocument(),
    );
  });

  it("edits a task from its detail sheet", async () => {
    setApi([taskRow("1", "buy milk")]);
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.click(
      await screen.findByRole("button", { name: 'Edit "buy milk"' }),
    );
    const input = screen.getByRole("textbox", { name: "Task text" });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "buy oat milk" } });
    await act(async () => {
      fireEvent.submit(input.closest("form")!);
    });

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: 'Edit "buy oat milk"' }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("preserves the stored text when the sheet draft is empty", async () => {
    setApi([taskRow("1", "buy milk")]);
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.click(
      await screen.findByRole("button", { name: 'Edit "buy milk"' }),
    );
    const input = screen.getByRole("textbox", { name: "Task text" });
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.submit(input.closest("form")!);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: 'Edit "buy milk"' }),
    ).toBeInTheDocument();
  });

  it("completes a task from its detail sheet via the circle", async () => {
    setApi([taskRow("1", "buy milk")]);
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.click(
      await screen.findByRole("button", { name: 'Edit "buy milk"' }),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Complete task" }));
    });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: 'Edit "buy milk"' }),
      ).toBeNull(),
    );
  });

  it("schedules a task to tomorrow and keeps the detail sheet open", async () => {
    setApi([taskRow("1", "buy milk")]);
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.click(
      await screen.findByRole("button", { name: 'Edit "buy milk"' }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: /Tomorrow/ }));
    });

    await waitFor(() => expect(rescheduled.length).toBe(1));
    expect(rescheduled[0].id).toBe("1");
    expect(rescheduled[0].showUpDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(screen.getByRole("textbox", { name: "Task text" })).toHaveValue("buy milk");
  });

  it("postpones a task to tomorrow from the row button", async () => {
    setApi([taskRow("1", "buy milk")]);
    render(<HomePage />, { wrapper: MemoryRouter });

    const btn = await screen.findByRole("button", {
      name: 'Postpone "buy milk" to tomorrow',
    });
    await act(async () => {
      fireEvent.click(btn);
    });

    await waitFor(() => expect(rescheduled.length).toBe(1));
    expect(rescheduled[0].id).toBe("1");
  });

  it("groups eligible After targets in both Project detail selectors", async () => {
    setApi([], [projectRow('source'), projectRow('target'),
      ...Array.from({ length: 6 }, (_, i) => projectRow(`backlog ${i}`, { state: 'backlog' }))], [
      { id: 'link', projectId: 'source', kind: 'project-status', text: null,
        refId: 'target', targetStatus: 'done', createdAt: '2023-01-01', resolvedAt: null },
    ]);
    render(<MemoryRouter initialEntries={['/projects/source']}>
      <Routes><Route path="/projects/:id" element={<ProjectDetailPage />} /></Routes>
    </MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Add to source' }));
    fireEvent.click(screen.getByRole('button', { name: 'After project' }));
    expect(await screen.findByRole('button', { name: 'Backlog, 6' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.change(screen.getByRole('textbox', { name: 'Filter After projects' }),
      { target: { value: 'backlog 5' } });
    expect(screen.getByRole('button', { name: 'backlog 5' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'target' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add After project' }));
    expect(screen.getByRole('button', { name: 'Backlog, 6' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.change(screen.getByRole('textbox', { name: 'Filter After projects' }),
      { target: { value: 'backlog 5' } });
    expect(screen.getByRole('button', { name: 'backlog 5' })).toBeInTheDocument();
  });

  it("moves a loose task into a project and keeps the detail sheet open", async () => {
    setApi(
      [taskRow("1", "buy milk")],
      [projectRow("p", { title: "Groceries" })],
    );
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.click(
      await screen.findByRole("button", { name: 'Edit "buy milk"' }),
    );
    // The project row reads "Project" when the task is loose; open the picker.
    fireEvent.click(screen.getByRole("button", { name: "Project" }));
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Groceries" }));
    });

    await waitFor(() => expect(moved.length).toBe(1));
    expect(moved[0]).toEqual({ id: "1", projectId: "p" });
    expect(await screen.findByRole("button", { name: "Open project Groceries" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Task text" })).toHaveValue("buy milk");
    expect(defaultToastController.getSnapshot()).toHaveLength(0);
  });
});

describe("HomePage project suggestions", () => {
  const fetchMock = vi.fn();
  const suggestionCalls = () => fetchMock.mock.calls.filter(([url]) => String(url) === "/api/tasks/project-suggestion");

  afterEach(() => {
    h.replica = null;
    defaultToastController.dismiss();
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("suggests a Project while typing and files the Task there", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ projectId: "p" }) });
    setApi([taskRow("1", "choose tiles", { parent: projectParent("p") })], [projectRow("p", { title: "Bathroom renovation", icon: "🛁" })]);
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.change(await screen.findByRole("textbox", { name: "Add a task" }), { target: { value: "buy grout tomorrow" } });
    expect(screen.getByRole("status", { name: "Suggesting a project" })).toBeInTheDocument();

    expect(await screen.findByRole("button", { name: "Project: Bathroom renovation" })).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Suggesting a project" })).toBeNull();
    const [, init] = suggestionCalls().at(-1) as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      title: "buy grout",
      projects: [{ id: "p", title: "Bathroom renovation", icon: "🛁", description: null, tasks: ["choose tiles"] }],
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    await waitFor(() => expect(defaultToastController.getSnapshot()[0]?.message).toBe("Filed to project"));
  });

  it("clears a suggested Project and files the Task with no Project", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ projectId: "p" }) });
    setApi([], [projectRow("p", { title: "Bathroom renovation" })]);
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.change(await screen.findByRole("textbox", { name: "Add a task" }), { target: { value: "buy grout" } });
    await screen.findByRole("button", { name: "Project: Bathroom renovation" });
    fireEvent.click(screen.getByRole("button", { name: "Clear project" }));

    expect(screen.getByRole("button", { name: "Add to a project" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear project" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    await waitFor(() => expect([...h.replica!.tasks.collection.values()].find((row) => row.text === "buy grout")).toMatchObject({ parent: null }));
  });

  it("keeps a Project chosen by hand and stops asking", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ projectId: "p" }) });
    setApi([], [projectRow("p", { title: "Bathroom renovation" }), projectRow("q", { title: "Lisbon trip" })]);
    render(<HomePage />, { wrapper: MemoryRouter });

    fireEvent.click(await screen.findByRole("button", { name: "Add to a project" }));
    fireEvent.click(await screen.findByRole("button", { name: "Lisbon trip" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Add a task" }), { target: { value: "buy grout" } });
    await new Promise((resolve) => setTimeout(resolve, 600));

    expect(suggestionCalls()).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Project: Lisbon trip" })).toBeInTheDocument();
  });
});
