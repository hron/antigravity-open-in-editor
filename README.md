# Antigravity Open in Editor

Instantly opens the active Antigravity workspace directory in **Zed** (`zed <workspace>`) with **zero LLM calls**, **zero Git scanning**, and **zero side-pane panels**.

## Two Ways to Trigger

1. **`/open-in-editor` in Antigravity chat (instant, zero LLM)**
   - Intercepted by a `PreInvocation` hook (`dist/hook.mjs`) *before* the model is called.
   - Immediately spawns `zed <workspace>` and terminates the turn (`terminationBehavior: "terminate"`).
   - Also accepts an optional path: `/open-in-editor ~/src/my-project`.

2. **Single-keystroke keyboard shortcut (OS / WM hotkey)**
   - The hook automatically keeps the active workspace path in `~/.gemini/antigravity/plugin_data/open-in-editor/workspace.json`.
   - Bind any desktop/WM shortcut (Hyprland, Sway, GNOME, KDE, i3, etc.) to:
     ```bash
     /home/algus/src/antigravity-open-in-editor/bin/open-in-editor
     ```
   - Pressing your shortcut opens/focuses Zed directly in the current Antigravity workspace in ~20ms.

## Installation

```bash
pnpm install
pnpm build
ln -s ~/src/antigravity-open-in-editor ~/.gemini/config/plugins/open-in-editor
```

## Configuration

- `ZED_BIN` — explicit path to the Zed CLI binary (defaults to auto-detecting `zed` then `zeditor` on `PATH` and `~/.local/bin`).
- `OPEN_IN_EDITOR_BACKEND` — default editor backend ID (defaults to `zed`).

## Development

```bash
pnpm test       # Run Vitest unit tests
pnpm typecheck  # Strict TypeScript check
pnpm build      # Bundle zero-dependency dist/hook.mjs and dist/cli.mjs
```

### Adding Another Editor

Implement `EditorAdapter` in `src/editors/` and register it inside `createDefaultRegistry()` in `src/editors/adapter.ts`.
