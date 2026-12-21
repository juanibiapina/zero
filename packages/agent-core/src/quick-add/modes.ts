// Home quick-add creates either a Task or an independent Project.
export type AddMode = "task" | "project" | "step" | "shopping";

export const ALL_ADD_MODES: AddMode[] = ["task", "project"];

export const ADD_MODE_LABEL: Record<AddMode, string> = {
  task: "Task",
  project: "Project",
  step: "Step",
  shopping: "Shopping",
};

export const ADD_MODE_PLACEHOLDER: Record<AddMode, string> = {
  task: "Add a task",
  project: "Name an outcome",
  step: "Add a step",
  shopping: "Add to shopping list",
};

const ADD_MODE_A11Y_LABEL: Record<AddMode, string> = {
  task: "Add a task",
  project: "Add a project",
  step: "Add a night routine step",
  shopping: "Add a shopping list item",
};

export function addModeA11yLabel(mode: AddMode): string {
  return ADD_MODE_A11Y_LABEL[mode];
}
