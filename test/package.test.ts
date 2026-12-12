import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { packagePlugin, validateManifests } from "../scripts/package.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tempDirs: string[] = [];

beforeAll(async () => {
  await build({
    entryPoints: [path.join(REPO_ROOT, "src/hook-entry.ts")],
    bundle: true,
    platform: "node",
    target: "node20",
    format: "esm",
    outfile: path.join(REPO_ROOT, "dist/hook.mjs"),
  });
});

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

describe("validateManifests", () => {
  it("validates the repository manifests and ensures package.json and plugin.json versions match", () => {
    const meta = validateManifests(REPO_ROOT);
    const pkg = JSON.parse(readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
    const plugin = JSON.parse(readFileSync(path.join(REPO_ROOT, "plugin.json"), "utf8"));

    expect(meta.name).toBe("open-in-editor");
    expect(meta.version).toBe(pkg.version);
    expect(meta.version).toBe(plugin.version);
  });

  it("throws when package.json and plugin.json versions differ", () => {
    const dir = makeTempDir("oie-mismatch-");
    writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "x", version: "1.0.0" }));
    writeFileSync(
      path.join(dir, "plugin.json"),
      JSON.stringify({ name: "open-in-editor", version: "2.0.0", description: "test" }),
    );
    writeFileSync(path.join(dir, "hooks.json"), JSON.stringify({}));

    expect(() => validateManifests(dir)).toThrow(/version mismatch/i);
  });

  it("throws when expectedVersion does not match the manifest version", () => {
    expect(() => validateManifests(REPO_ROOT, { expectedVersion: "9.9.9" })).toThrow(
      /expected version/i,
    );
  });
});

describe("packagePlugin", () => {
  it("creates a self-contained nested zip archive and matching sha256 checksum", () => {
    const outDir = makeTempDir("oie-release-");
    const result = packagePlugin({ rootDir: REPO_ROOT, outDir });

    expect(existsSync(result.zipPath)).toBe(true);
    expect(existsSync(result.sha256Path)).toBe(true);
    expect(path.basename(result.zipPath)).toBe(`open-in-editor-v${result.version}.zip`);

    // Verify SHA-256 matches actual zip bytes
    const actualSha = createHash("sha256").update(readFileSync(result.zipPath)).digest("hex");
    expect(result.sha256).toBe(actualSha);
    expect(readFileSync(result.sha256Path, "utf8")).toBe(
      `${actualSha}  open-in-editor-v${result.version}.zip\n`,
    );

    // Verify expected entries are nested under open-in-editor/ with no dev files leaked
    expect(result.entries).toEqual(
      expect.arrayContaining([
        "open-in-editor/plugin.json",
        "open-in-editor/hooks.json",
        "open-in-editor/dist/hook.mjs",
        "open-in-editor/skills/open-in-editor/SKILL.md",
        "open-in-editor/assets/logo.svg",
        "open-in-editor/README.md",
      ]),
    );
    for (const entry of result.entries) {
      expect(entry.startsWith("open-in-editor/")).toBe(true);
      expect(entry).not.toMatch(/node_modules|\/src\/|\/test\/|tsconfig|pnpm-lock/);
    }
  });

  it("extracts cleanly and executes dist/hook.mjs end-to-end with zero dependencies", async () => {
    const outDir = makeTempDir("oie-release-");
    const extractDir = makeTempDir("oie-extract-");
    const dataDir = makeTempDir("oie-data-");
    const repoDir = makeTempDir("oie-workspace-");
    const binDir = makeTempDir("oie-bin-");

    const { zipPath } = packagePlugin({ rootDir: REPO_ROOT, outDir });

    // Extract using standard unzip (or python zipfile fallback) and verify integrity
    execFileSync("unzip", ["-q", zipPath, "-d", extractDir]);

    const installedPluginDir = path.join(extractDir, "open-in-editor");
    expect(existsSync(path.join(installedPluginDir, "plugin.json"))).toBe(true);
    expect(existsSync(path.join(installedPluginDir, "dist/hook.mjs"))).toBe(true);

    // Create a stub zed script that records the arguments it was invoked with
    const stubLog = path.join(binDir, "zed-invoked.txt");
    const fakeZed = path.join(binDir, "zed");
    writeFileSync(fakeZed, `#!/usr/bin/env sh\nprintf '%s' "$1" > "${stubLog}"\n`);
    chmodSync(fakeZed, 0o755);

    // 1) SessionStart should persist workspace state and return {}
    const sessionOut = execFileSync(process.execPath, ["./dist/hook.mjs"], {
      cwd: installedPluginDir,
      env: { ...process.env, PLUGIN_DATA: dataDir, ZED_BIN: fakeZed },
      input: JSON.stringify({
        hookEventName: "SessionStart",
        conversationId: "e2e-1",
        workspacePaths: [repoDir],
        cwd: repoDir,
      }),
      encoding: "utf8",
    });
    expect(JSON.parse(sessionOut)).toEqual({});

    // 2) PreInvocation for /open-in-editor should launch fakeZed and terminate the turn
    const invokeOut = execFileSync(process.execPath, ["./dist/hook.mjs"], {
      cwd: installedPluginDir,
      env: { ...process.env, PLUGIN_DATA: dataDir, ZED_BIN: fakeZed },
      input: JSON.stringify({
        hookEventName: "PreInvocation",
        conversationId: "e2e-1",
        workspacePaths: [repoDir],
        cwd: repoDir,
        invocationNum: 0,
        lastUserInput: "/open-in-editor",
      }),
      encoding: "utf8",
    });

    const parsed = JSON.parse(invokeOut);
    expect(parsed.terminationBehavior).toBe("terminate");
    expect(parsed.injectSteps?.[0]?.systemMessage?.systemMessage).toBe(
      `Opened \`${path.basename(repoDir)}\` in Zed.`,
    );

    // Wait briefly for the detached fakeZed process to flush its log
    const deadline = Date.now() + 1000;
    while (!existsSync(stubLog) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(existsSync(stubLog)).toBe(true);
    expect(readFileSync(stubLog, "utf8")).toBe(repoDir);
  });
});
