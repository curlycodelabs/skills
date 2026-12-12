import { CLI_COMMAND, fail } from './api.js';
import { readWorkspace, requireDir } from './workspace.js';

interface ProjectOptions {
  project: string | undefined;
  dir: string | undefined;
}

export async function resolveProjectId({ project, dir }: ProjectOptions): Promise<string> {
  if (project) {
    return project.trim().toUpperCase();
  }

  if (!dir) {
    fail(
      `Missing --project, the id of the project to change. It is the last part of its studio link (/studio/<id>), and "${CLI_COMMAND} status --dir <folder>" prints it for a run.`,
    );
  }

  return (await readWorkspace(requireDir(dir))).projectId;
}

interface BranchOptions {
  locale: string | undefined;
  branch: string | undefined;
}

export function resolveBranch({ locale, branch }: BranchOptions): { locale?: string; branchId?: string } {
  if (locale && branch) {
    fail('Pass either --locale or --branch, not both.');
  }

  if (locale) {
    return { locale: locale.trim().toLowerCase() };
  }

  return branch ? { branchId: branch.trim() } : {};
}
