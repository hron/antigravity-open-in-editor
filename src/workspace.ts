import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const DEFAULT_PLUGIN_DATA_DIR = path.join(
  os.homedir(),
  ".gemini",
  "antigravity",
  "plugin_data",
  "open-in-editor",
);

export interface WorkspaceStateRecord {
  workspacePaths?: string[];
  cwd?: string | null;
  conversationId?: string | null;
  updatedAt?: string;
}

export interface ResolvedWorkspace {
  workspacePath: string | null;
  workspaceName: string | null;
  source: "explicit" | "hook" | "cwd" | "none";
}

export interface ResolveWorkspaceOptions {
  explicitPath?: string;
  dataDir?: string;
  cwd?: string;
}

export function expandHome(inputPath: string): string {
  const trimmed = inputPath.trim();
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/")) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

export function saveWorkspaceState(
  dataDir: string,
  state: { workspacePaths?: string[]; cwd?: string | null; conversationId?: string | null },
): void {
  const workspacePaths = Array.isArray(state.workspacePaths)
    ? state.workspacePaths.filter((p): p is string => typeof p === "string" && p.length > 0)
    : [];
  const cwd = typeof state.cwd === "string" && state.cwd.length > 0 ? state.cwd : null;
  if (workspacePaths.length === 0 && !cwd) return;

  mkdirSync(dataDir, { recursive: true });
  const target = path.join(dataDir, "workspace.json");
  const tmp = path.join(dataDir, `.workspace.${process.pid}.tmp`);
  const record: WorkspaceStateRecord = {
    workspacePaths: workspacePaths.length > 0 ? workspacePaths : [cwd!],
    cwd,
    conversationId: typeof state.conversationId === "string" ? state.conversationId : null,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(tmp, JSON.stringify(record, null, 2), "utf8");
  renameSync(tmp, target);
}

export async function resolveActiveWorkspace(
  options: ResolveWorkspaceOptions = {},
): Promise<ResolvedWorkspace> {
  if (options.explicitPath && options.explicitPath.trim().length > 0) {
    const resolved = path.resolve(expandHome(options.explicitPath));
    return {
      workspacePath: resolved,
      workspaceName: path.basename(resolved),
      source: "explicit",
    };
  }

  if (options.dataDir) {
    const stateFile = path.join(options.dataDir, "workspace.json");
    try {
      const raw = await readFile(stateFile, "utf8");
      const parsed = JSON.parse(raw) as WorkspaceStateRecord;
      const candidates = [
        ...(Array.isArray(parsed.workspacePaths) ? parsed.workspacePaths : []),
        ...(parsed.cwd ? [parsed.cwd] : []),
      ];
      for (const candidate of candidates) {
        if (typeof candidate === "string" && candidate.length > 0 && existsSync(candidate)) {
          const resolved = path.resolve(candidate);
          return {
            workspacePath: resolved,
            workspaceName: path.basename(resolved),
            source: "hook",
          };
        }
      }
    } catch {
      // No saved workspace state yet
    }
  }

  if (options.cwd && options.cwd.trim().length > 0 && existsSync(options.cwd)) {
    const resolved = path.resolve(options.cwd);
    return {
      workspacePath: resolved,
      workspaceName: path.basename(resolved),
      source: "cwd",
    };
  }

  return {
    workspacePath: null,
    workspaceName: null,
    source: "none",
  };
}
