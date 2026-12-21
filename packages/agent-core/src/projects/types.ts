export type { Project, ProjectState } from "../taskdo/types";

export type ProjectDisplayStatus =
  | "active"
  | "waiting"
  | "no-next-step"
  | "backlog"
  | "done";
