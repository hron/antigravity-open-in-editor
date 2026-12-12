# Antigravity Open in Editor

Instantly opens the active Antigravity workspace directory in **Zed** (`zed <workspace>`) with **zero LLM calls**, **zero Git scanning**, and **zero side-pane panels**.

## Usage

Run `/open-in-editor` in Antigravity chat:

- Intercepted by a `PreInvocation` hook (`dist/hook.mjs`) *before* the model is called.
- Immediately spawns `zed <workspace>` and terminates the turn (`terminationBehavior: "terminate"`).
- Also accepts an optional path: `/open-in-editor ~/src/my-project`.

## Installation

### Download from GitHub Releases (Recommended)

> **Prerequisites:** Node.js 20+ and the Zed CLI (`zed` or `zeditor`) on your `PATH` (or set `ZED_BIN`).

1. Download the latest `open-in-editor-vX.Y.Z.zip` from [GitHub Releases](https://github.com/hron/antigravity-open-in-editor/releases/latest).
2. Extract it directly into your Antigravity plugins directory:

```bash
unzip open-in-editor-vX.Y.Z.zip -d ~/.gemini/config/plugins
```

Or install via the Antigravity CLI:

```bash
unzip open-in-editor-vX.Y.Z.zip
agy plugin install ./open-in-editor
```

The plugin loads automatically and `/open-in-editor` is available immediately.

### Install from Source

```bash
git clone https://github.com/hron/antigravity-open-in-editor.git ~/src/antigravity-open-in-editor
cd ~/src/antigravity-open-in-editor
pnpm install
pnpm build
ln -s ~/src/antigravity-open-in-editor ~/.gemini/config/plugins/open-in-editor
```

## Configuration

- `ZED_BIN` — explicit path to the Zed CLI binary (defaults to auto-detecting `zed` then `zeditor` on `PATH` and `~/.local/bin`).
- `OPEN_IN_EDITOR_BACKEND` — default editor backend ID (defaults to `zed`).

## Development

```bash
pnpm typecheck  # Strict TypeScript check (src, test, scripts)
pnpm test       # Run Vitest unit + end-to-end packaged bundle tests
pnpm build      # Bundle zero-dependency dist/hook.mjs
pnpm check      # Run typecheck, build, and test
pnpm package    # Build and create release/open-in-editor-v<version>.zip + .sha256
```

Validate the packaged zip locally with the Antigravity CLI:

```bash
agy plugin validate --strict release/open-in-editor-v*.zip
```

### Adding Another Editor

Implement `EditorAdapter` in `src/editors/` and register it inside `createDefaultRegistry()` in `src/editors/adapter.ts`.

## Releasing

1. Update `"version"` in both `package.json` and `plugin.json` to the new semantic version (for example, `0.3.0`).
2. Run `pnpm check && pnpm package` to verify locally.
3. Commit the version bump, create a matching git tag, and push:

```bash
git tag v0.3.0
git push origin main --tags
```

GitHub Actions (`.github/workflows/release.yml`) automatically verifies the tag matches the manifests, runs all checks and tests, builds the zero-dependency zip + SHA-256 checksum, and publishes a GitHub Release with downloadable assets.
