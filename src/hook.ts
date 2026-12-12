import { existsSync } from "node:fs";
import path from "node:path";
import { createDefaultRegistry, type EditorRegistry } from "./editors/adapter.js";
import {
  DEFAULT_PLUGIN_DATA_DIR,
  resolveActiveWorkspace,
  saveWorkspaceState,
} from "./workspace.js";

export interface HookPayload {
  hookEventName?: string;
  conversationId?: string;
  workspacePaths?: string[];
  cwd?: string;
  lastUserInput?: string;
  invocationNum?: number;
  initialNumSteps?: number;
}

export interface HookOutput {
  injectSteps?: Array<{
    systemMessage?: {
      systemMessage: string;
    };
    errorMessage?: {
      userMessage: string;
    };
  }>;
  terminationBehavior?: "" | "terminate" | "force_continue";
}

export interface ParsedCommand {
  matched: boolean;
  explicitPath?: string;
}

export interface HandleHookOptions {
  dataDir?: string;
  registry?: EditorRegistry;
  editorId?: string;
}

const COMMAND_PATTERN = /^\/open-in-editor(?:\s+(.+))?$/;

export function parseOpenInEditorCommand(input?: string): ParsedCommand {
  if (!input) return { matched: false };
  const trimmed = input.trim();
  const match = COMMAND_PATTERN.exec(trimmed);
  if (!match) return { matched: false };
  const explicitPath = match[1]?.trim() || undefined;
  return { matched: true, explicitPath };
}

function terminateWithSystemMessage(message: string): HookOutput {
  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: message,
        },
      },
    ],
    terminationBehavior: "terminate",
  };
}

function terminateWithErrorMessage(message: string): HookOutput {
  return {
    injectSteps: [
      {
        errorMessage: {
          userMessage: message,
        },
      },
    ],
    terminationBehavior: "terminate",
  };
}

export async function handleHookPayload(
  payload: HookPayload,
  options: HandleHookOptions = {},
): Promise<HookOutput> {
  const dataDir = options.dataDir ?? process.env.PLUGIN_DATA ?? DEFAULT_PLUGIN_DATA_DIR;

  try {
    saveWorkspaceState(dataDir, {
      workspacePaths: payload.workspacePaths,
      cwd: payload.cwd,
      conversationId: payload.conversationId,
    });
  } catch {
    // Tracking state is best-effort and must never break turns.
  }

  if (payload.hookEventName !== "PreInvocation") {
    return {};
  }

  if (typeof payload.invocationNum === "number" && payload.invocationNum > 0) {
    return {};
  }

  const parsed = parseOpenInEditorCommand(payload.lastUserInput);
  if (!parsed.matched) {
    return {};
  }

  const payloadWorkspace = Array.isArray(payload.workspacePaths)
    ? payload.workspacePaths.find((p) => typeof p === "string" && p.length > 0 && existsSync(p))
    : undefined;

  const resolved = await resolveActiveWorkspace({
    explicitPath: parsed.explicitPath ?? payloadWorkspace,
    cwd: payload.cwd,
    dataDir,
  });

  if (!resolved.workspacePath) {
    return terminateWithErrorMessage(
      "No active workspace detected. Open a project or run `/open-in-editor /path/to/project`.",
    );
  }

  try {
    const registry = options.registry ?? createDefaultRegistry();
    const adapter = registry.getEditor(options.editorId);
    const launched = await adapter.openWorkspace({ workspacePath: resolved.workspacePath });
    return terminateWithSystemMessage(
      `Opened \`${path.basename(launched.workspacePath)}\` in ${launched.editorDisplayName}.`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return terminateWithErrorMessage(`Failed to open editor: ${message}`);
  }
}
