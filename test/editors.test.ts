import { describe, expect, it, vi } from "vitest";
import { createDefaultRegistry } from "../src/editors/adapter.js";
import { type SpawnDetachedFn, ZedAdapter } from "../src/editors/zed.js";

describe("ZedAdapter", () => {
  it("builds open arguments with the workspace path and no extra window flags", () => {
    const adapter = new ZedAdapter();
    expect(adapter.buildOpenArgs({ workspacePath: "/repo" })).toEqual(["/repo"]);
  });

  it("throws if workspacePath is empty", () => {
    const adapter = new ZedAdapter();
    expect(() => adapter.buildOpenArgs({ workspacePath: "   " })).toThrow(
      /workspace path/i,
    );
  });

  it("resolves ZED_BIN override before falling back to zed then zeditor", async () => {
    const which = vi.fn(async (cmd: string) =>
      cmd === "zeditor" ? "/usr/bin/zeditor" : null,
    );
    const adapter = new ZedAdapter({ which });

    await expect(
      adapter.resolveBinary({ ZED_BIN: "/custom/zed" }),
    ).resolves.toBe("/custom/zed");
    expect(which).not.toHaveBeenCalled();

    await expect(adapter.resolveBinary({})).resolves.toBe("/usr/bin/zeditor");
    expect(which).toHaveBeenCalledWith("zed", {});
    expect(which).toHaveBeenCalledWith("zeditor", {});
  });

  it("spawns the resolved binary with workspacePath and returns LaunchResult", async () => {
    const spawnDetached = vi.fn<SpawnDetachedFn>(async () => {});
    const which = vi.fn(async (cmd: string) =>
      cmd === "zed" ? "/home/user/.local/bin/zed" : null,
    );
    const adapter = new ZedAdapter({ which, spawnDetached });

    const result = await adapter.openWorkspace({ workspacePath: "/repo" });

    expect(spawnDetached).toHaveBeenCalledWith(
      "/home/user/.local/bin/zed",
      ["/repo"],
      "/repo",
    );
    expect(result).toEqual({
      editorId: "zed",
      editorDisplayName: "Zed",
      binary: "/home/user/.local/bin/zed",
      args: ["/repo"],
      workspacePath: "/repo",
    });
  });

  it("throws a clear error when Zed CLI is not installed", async () => {
    const which = vi.fn(async () => null);
    const adapter = new ZedAdapter({ which });

    await expect(
      adapter.openWorkspace({ workspacePath: "/repo" }),
    ).rejects.toThrow(/zed.*not found/i);
  });
});

describe("EditorRegistry", () => {
  it("defaults to zed and rejects unknown editors with available list", () => {
    const registry = createDefaultRegistry();
    expect(registry.getEditor().id).toBe("zed");
    expect(registry.getEditor("zed").displayName).toBe("Zed");
    expect(registry.listEditors()).toEqual([{ id: "zed", displayName: "Zed" }]);
    expect(() => registry.getEditor("emacs")).toThrow(/unknown editor "emacs".*zed/i);
  });
});
