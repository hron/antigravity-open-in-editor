import { spawn } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import { access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { EditorAdapter, LaunchResult, OpenWorkspaceRequest } from "./adapter.js";

export type WhichFn = (command: string, env?: NodeJS.ProcessEnv) => Promise<string | null>;
export type SpawnDetachedFn = (binary: string, args: string[], cwd: string) => Promise<void>;

export interface ZedAdapterOptions {
  which?: WhichFn;
  spawnDetached?: SpawnDetachedFn;
  env?: NodeJS.ProcessEnv;
}

async function isExecutable(filePath: string): Promise<boolean> {
  try {
    await access(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function defaultWhich(
  command: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  const pathDirs = (env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const fallbackDirs = [
    path.join(os.homedir(), ".local", "bin"),
    "/usr/local/bin",
    "/usr/bin",
    "/opt/homebrew/bin",
  ];
  const searchDirs = [...new Set([...pathDirs, ...fallbackDirs])];

  for (const dir of searchDirs) {
    const candidate = path.join(dir, command);
    if (await isExecutable(candidate)) {
      return candidate;
    }
  }
  return null;
}

export async function defaultSpawnDetached(
  binary: string,
  args: string[],
  cwd: string,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(binary, args, {
      cwd,
      detached: true,
      stdio: "ignore",
    });

    child.once("error", (err) => reject(err));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

export class ZedAdapter implements EditorAdapter {
  readonly id = "zed";
  readonly displayName = "Zed";

  private readonly which: WhichFn;
  private readonly spawnDetached: SpawnDetachedFn;
  private readonly defaultEnv?: NodeJS.ProcessEnv;

  constructor(options: ZedAdapterOptions = {}) {
    this.which = options.which ?? defaultWhich;
    this.spawnDetached = options.spawnDetached ?? defaultSpawnDetached;
    this.defaultEnv = options.env;
  }

  async resolveBinary(env: NodeJS.ProcessEnv = this.defaultEnv ?? process.env): Promise<string | null> {
    if (env.ZED_BIN && env.ZED_BIN.trim().length > 0) {
      return env.ZED_BIN.trim();
    }
    for (const candidate of ["zed", "zeditor"]) {
      const resolved = await this.which(candidate, env);
      if (resolved) return resolved;
    }
    return null;
  }

  buildOpenArgs(request: OpenWorkspaceRequest): string[] {
    const target = request.workspacePath.trim();
    if (target.length === 0) {
      throw new Error("Workspace path must not be empty.");
    }
    return [target];
  }

  async openWorkspace(request: OpenWorkspaceRequest): Promise<LaunchResult> {
    const args = this.buildOpenArgs(request);
    const binary = await this.resolveBinary();
    if (!binary) {
      throw new Error(
        'Zed CLI ("zed" or "zeditor") was not found on PATH. Install the Zed CLI or set ZED_BIN.',
      );
    }

    const target = args[0];
    await this.spawnDetached(binary, args, target);
    return {
      editorId: this.id,
      editorDisplayName: this.displayName,
      binary,
      args,
      workspacePath: target,
    };
  }
}
