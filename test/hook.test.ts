import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorRegistry } from "../src/editors/adapter.js";
import { type SpawnDetachedFn, ZedAdapter } from "../src/editors/zed.js";
import { handleHookPayload, parseOpenInEditorCommand } from "../src/hook.js";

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

describe("parseOpenInEditorCommand", () => {
  it("matches bare /open-in-editor with optional whitespace", () => {
    expect(parseOpenInEditorCommand("/open-in-editor")).toEqual({ matched: true, explicitPath: undefined });
    expect(parseOpenInEditorCommand("  /open-in-editor   ")).toEqual({ matched: true, explicitPath: undefined });
  });

  it("matches /open-in-editor with an explicit path argument", () => {
    expect(parseOpenInEditorCommand("/open-in-editor /tmp/my-repo")).toEqual({
      matched: true,
      explicitPath: "/tmp/my-repo",
    });
  });

  it("does not match normal user prompts or unrelated slash commands", () => {
    expect(parseOpenInEditorCommand("fix the bug")).toEqual({ matched: false });
    expect(parseOpenInEditorCommand("/open-in-editor-extra")).toEqual({ matched: false });
    expect(parseOpenInEditorCommand("please run /open-in-editor later")).toEqual({ matched: false });
  });
});

describe("handleHookPayload", () => {
  it("records workspacePaths on SessionStart and returns {} without launching Zed", async () => {
    const dataDir = makeTempDir("oie-data-");
    const repoDir = makeTempDir("oie-repo-");
    const spawnDetached = vi.fn<SpawnDetachedFn>(async () => {});
    const which = vi.fn(async (cmd: string) => (cmd === "zed" ? "/usr/local/bin/zed" : null));
    const registry = new EditorRegistry([new ZedAdapter({ which, spawnDetached })], "zed");

    const output = await handleHookPayload(
      {
        hookEventName: "SessionStart",
        conversationId: "conv-1",
        workspacePaths: [repoDir],
        cwd: repoDir,
      },
      { dataDir, registry },
    );

    expect(output).toEqual({});
    expect(spawnDetached).not.toHaveBeenCalled();

    const saved = JSON.parse(readFileSync(path.join(dataDir, "workspace.json"), "utf8"));
    expect(saved.workspacePaths).toEqual([repoDir]);
  });

  it("passes normal PreInvocation prompts through while updating workspace state", async () => {
    const dataDir = makeTempDir("oie-data-");
    const repoDir = makeTempDir("oie-repo-");
    const spawnDetached = vi.fn<SpawnDetachedFn>(async () => {});
    const which = vi.fn(async (cmd: string) => (cmd === "zed" ? "/usr/local/bin/zed" : null));
    const registry = new EditorRegistry([new ZedAdapter({ which, spawnDetached })], "zed");

    const output = await handleHookPayload(
      {
        hookEventName: "PreInvocation",
        conversationId: "conv-1",
        workspacePaths: [repoDir],
        cwd: repoDir,
        lastUserInput: "explain this function",
      },
      { dataDir, registry },
    );

    expect(output).toEqual({});
    expect(spawnDetached).not.toHaveBeenCalled();
  });

  it("intercepts /open-in-editor on PreInvocation (invocationNum 0), launches Zed immediately, and terminates with a valid systemMessage step", async () => {
    const dataDir = makeTempDir("oie-data-");
    const repoDir = makeTempDir("oie-repo-");
    const spawnDetached = vi.fn<SpawnDetachedFn>(async () => {});
    const which = vi.fn(async (cmd: string) => (cmd === "zed" ? "/usr/local/bin/zed" : null));
    const registry = new EditorRegistry([new ZedAdapter({ which, spawnDetached })], "zed");

    const output = await handleHookPayload(
      {
        hookEventName: "PreInvocation",
        conversationId: "conv-2",
        workspacePaths: [repoDir],
        cwd: repoDir,
        invocationNum: 0,
        lastUserInput: "/open-in-editor ",
      },
      { dataDir, registry },
    );

    expect(spawnDetached).toHaveBeenCalledTimes(1);
    expect(spawnDetached).toHaveBeenCalledWith("/usr/local/bin/zed", [repoDir], repoDir);
    expect(output).toEqual({
      injectSteps: [
        {
          systemMessage: {
            systemMessage: `Opened \`${path.basename(repoDir)}\` in Zed.`,
          },
        },
      ],
      terminationBehavior: "terminate",
    });
  });

  it("does not re-launch Zed on subsequent invocations (invocationNum > 0) of the same turn", async () => {
    const dataDir = makeTempDir("oie-data-");
    const repoDir = makeTempDir("oie-repo-");
    const spawnDetached = vi.fn<SpawnDetachedFn>(async () => {});
    const which = vi.fn(async (cmd: string) => (cmd === "zed" ? "/usr/local/bin/zed" : null));
    const registry = new EditorRegistry([new ZedAdapter({ which, spawnDetached })], "zed");

    const output = await handleHookPayload(
      {
        hookEventName: "PreInvocation",
        conversationId: "conv-2",
        workspacePaths: [repoDir],
        cwd: repoDir,
        invocationNum: 1,
        lastUserInput: "/open-in-editor ",
      },
      { dataDir, registry },
    );

    expect(spawnDetached).not.toHaveBeenCalled();
    expect(output).toEqual({});
  });

  it("falls back to saved workspace.json when PreInvocation has no workspacePaths", async () => {
    const dataDir = makeTempDir("oie-data-");
    const repoDir = makeTempDir("oie-repo-");
    const spawnDetached = vi.fn<SpawnDetachedFn>(async () => {});
    const which = vi.fn(async (cmd: string) => (cmd === "zed" ? "/usr/local/bin/zed" : null));
    const registry = new EditorRegistry([new ZedAdapter({ which, spawnDetached })], "zed");

    // First session records workspace
    await handleHookPayload(
      { hookEventName: "SessionStart", workspacePaths: [repoDir] },
      { dataDir, registry },
    );

    // Next invocation without workspacePaths still opens saved workspace
    const output = await handleHookPayload(
      {
        hookEventName: "PreInvocation",
        workspacePaths: [],
        invocationNum: 0,
        lastUserInput: "/open-in-editor",
      },
      { dataDir, registry },
    );

    expect(spawnDetached).toHaveBeenCalledWith("/usr/local/bin/zed", [repoDir], repoDir);
    expect(output.terminationBehavior).toBe("terminate");
  });

  it("terminates with errorMessage without calling the model when no workspace is known", async () => {
    const dataDir = makeTempDir("oie-empty-");
    const spawnDetached = vi.fn<SpawnDetachedFn>(async () => {});
    const which = vi.fn(async (cmd: string) => (cmd === "zed" ? "/usr/local/bin/zed" : null));
    const registry = new EditorRegistry([new ZedAdapter({ which, spawnDetached })], "zed");

    const output = await handleHookPayload(
      {
        hookEventName: "PreInvocation",
        workspacePaths: [],
        invocationNum: 0,
        lastUserInput: "/open-in-editor",
      },
      { dataDir, registry },
    );

    expect(spawnDetached).not.toHaveBeenCalled();
    expect(output).toEqual({
      injectSteps: [
        {
          errorMessage: {
            userMessage:
              "No active workspace detected. Open a project or run `/open-in-editor /path/to/project`.",
          },
        },
      ],
      terminationBehavior: "terminate",
    });
  });

  it("terminates with errorMessage when launching the editor fails", async () => {
    const dataDir = makeTempDir("oie-err-");
    const repoDir = makeTempDir("oie-repo-");
    const spawnDetached = vi.fn<SpawnDetachedFn>(async () => {});
    const which = vi.fn(async () => null);
    const registry = new EditorRegistry([new ZedAdapter({ which, spawnDetached })], "zed");

    const output = await handleHookPayload(
      {
        hookEventName: "PreInvocation",
        workspacePaths: [repoDir],
        invocationNum: 0,
        lastUserInput: "/open-in-editor",
      },
      { dataDir, registry },
    );

    expect(spawnDetached).not.toHaveBeenCalled();
    expect(output.terminationBehavior).toBe("terminate");
    expect(output.injectSteps?.[0]?.errorMessage?.userMessage).toMatch(/failed to open editor/i);
  });
});
