import { projectAttention, type BlockerSource } from "../tasks/blockers";
import type { Project, ProjectDisplayStatus } from "./types";

export function projectDisplayStatus(project: Project, source: BlockerSource): ProjectDisplayStatus {
  return projectAttention(project, source).status;
}
