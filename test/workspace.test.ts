import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveActiveWorkspace, saveWorkspaceState } from "../src/workspace.js";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("workspace state persistence and resolver", () => {
  it("saves and resolves workspacePaths from dataDir/workspace.json", async () => {
    const dataDir = makeTempDir("oie-data-");
    const repoDir = makeTempDir("oie-repo-");

    saveWorkspaceState(dataDir, {
      workspacePaths: [repoDir],
      cwd: repoDir,
      conversationId: "conv-123",
    });

    const resolved = await resolveActiveWorkspace({ dataDir });
    expect(resolved).toEqual({
      workspacePath: repoDir,
      workspaceName: path.basename(repoDir),
      source: "hook",
    });
  });

  it("prefers explicitPath over hook state and expands ~", async () => {
    const dataDir = makeTempDir("oie-data-");
    const explicitDir = makeTempDir("oie-explicit-");

    const resolved = await resolveActiveWorkspace({
      explicitPath: explicitDir,
      dataDir,
    });
    expect(resolved).toEqual({
      workspacePath: explicitDir,
      workspaceName: path.basename(explicitDir),
      source: "explicit",
    });

    const tildeResolved = await resolveActiveWorkspace({ explicitPath: "~" });
    expect(tildeResolved.workspacePath).toBe(os.homedir());
  });

  it("returns source=none when neither explicitPath nor hook state exists", async () => {
    const dataDir = makeTempDir("oie-empty-data-");
    const resolved = await resolveActiveWorkspace({ dataDir });
    expect(resolved).toEqual({
      workspacePath: null,
      workspaceName: null,
      source: "none",
    });
  });
});
