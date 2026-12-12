import { createDefaultRegistry } from "./editors/adapter.js";
import { DEFAULT_PLUGIN_DATA_DIR, resolveActiveWorkspace } from "./workspace.js";

const explicitPath = process.argv[2];
const dataDir = process.env.PLUGIN_DATA || DEFAULT_PLUGIN_DATA_DIR;

const resolved = await resolveActiveWorkspace({
  explicitPath,
  dataDir,
});

if (!resolved.workspacePath) {
  process.stderr.write(
    "No active Antigravity workspace found. Pass a path or open a project in Antigravity first.\n",
  );
  process.exit(1);
}

const adapter = createDefaultRegistry().getEditor();
await adapter.openWorkspace({ workspacePath: resolved.workspacePath });
