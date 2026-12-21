import { useMemo, useState } from "react";
import { useLiveQuery } from "@tanstack/react-db";
import { isNull } from "@tanstack/db";
import { blockerIndex, conditionHolds, resolveWithUndo, taskIcon, type BlockerData, type TaskdoReplica } from "@zero/agent-core";
import { WAITING_GLYPH } from "@/components/blocker-sheet";
import { ErrorText } from "@/components/ConnectionStatus";
import { useTaskEditor } from "@/components/task-editor";
import { Button } from "@/components/ui/button";
import { useLocalDay } from "@/lib/local-day";
import { useTodoData } from "@/lib/todo-data";

// Every open Waiting condition with the Tasks it holds, in any Project.
// Resolving one here releases them all.
export function WaitingPage() {
  const { replica } = useTodoData();
  return <div className="min-h-screen bg-background"><main className="container mx-auto px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Waiting</h1>
        <p className="text-sm text-muted-foreground">What your Tasks wait for. Resolve one when it happens.</p>
      </div>
      {replica ? <Waiting replica={replica} /> : <div className="min-h-24" />}
    </div>
  </main></div>;
}

function Waiting({ replica }: { replica: TaskdoReplica }) {
  const { data: tasks = [] } = useLiveQuery((q) => q.from({ t: replica.tasks.collection }).where(({ t }) => isNull(t.completedAt)));
  const { data: projects = [] } = useLiveQuery((q) => q.from({ p: replica.projects.collection }));
  const { data: conditions = [], isLoading } = useLiveQuery((q) =>
    q.from({ w: replica.waits.collection }).orderBy(({ w }) => w.createdAt, "asc"));
  const data = useMemo<BlockerData>(() => ({ tasks, projects, conditions }), [tasks, projects, conditions]);
  const [error, setError] = useState<string | null>(null);
  const today = useLocalDay();
  const detail = useTaskEditor({ replica, projects, tasks, conditions, onError: setError });
  const index = blockerIndex(data);

  return <div className="flex flex-col gap-3">
    {error ? <ErrorText>{error}</ErrorText> : null}
    {!isLoading && conditions.length === 0 ? <p className="text-sm text-muted-foreground">Nothing to wait for.</p> : null}
    {conditions.map((condition) => {
      const held = conditionHolds(condition.id, index);
      return <section key={condition.id} aria-label={condition.text} className="rounded-xl border bg-card p-3">
        <div className="flex items-start gap-3">
          <span aria-hidden className="pt-1">{WAITING_GLYPH}</span>
          <h2 className="min-w-0 flex-1 pt-1 font-medium">{condition.text}</h2>
          <Button variant="ghost" size="sm" aria-label={`Resolve ${condition.text}`}
            onClick={() => void resolveWithUndo({ replica, today, onError: setError, conditionId: condition.id })}>Resolve</Button>
        </div>
        {held.length ? <ul className="mt-1 flex flex-col">
          {held.map((task) => <li key={task.id}>
            <button type="button" aria-label={`Edit "${task.text}"`} onClick={() => detail.open(task)}
              className="flex min-h-10 w-full items-center gap-2 rounded-md pl-8 text-left text-sm text-muted-foreground hover:bg-muted/60">
              <span aria-hidden>{taskIcon(task, projects) ?? ""}</span>{task.text}
            </button>
          </li>)}
        </ul> : <p className="pl-8 text-sm text-muted-foreground">Holds nothing</p>}
      </section>;
    })}
    {detail.editor}
  </div>;
}
